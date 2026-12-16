import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { actionDamageEntry, BattleRuntime, createScenarioDefinition } from '../dist/headless/index.js';
import { recordedOpening } from './recorded-opening.mjs';

const read = async file => JSON.parse(await readFile(file, 'utf8'));
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const sorted = values => values.toSorted((a, b) => a - b);
const matches = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Attack groups grow monotonically. Compare each observed slice exactly once, when its last hit arrives.
function damageTracker(checks, observations, random) {
  const attacks = new Map();
  const occurrences = new Map();
  return events => {
    const completed = [];
    for (const event of events) {
      const hit = actionDamageEntry(event);
      const key = event.context?.attack;
      if (!hit || !key) continue;
      if (!attacks.has(key)) {
        const occurrence = (occurrences.get(event.label) ?? 0) + 1;
        occurrences.set(event.label, occurrence);
        attacks.set(key, { hits: [], checks: checks.filter(([label, n]) => label === event.label && n === occurrence) });
      }
      const group = attacks.get(key);
      group.hits.push({ ...hit, critical: event.detail.result?.critical?.rule?.didCrit, kind: event.kind === 'event' ? event.label : event.kind });
      for (const [, , frame, start, end] of group.checks) {
        if (group.hits.length !== end) continue;
        const failure = compareDamage(group.hits.slice(start, end), frame, observations, random.find(r => r.frame === frame));
        if (failure) return { completed, failure };
        completed.push(frame);
      }
    }
    return { completed };
  };
}

function compareDamage(slice, frame, observations, random) {
  const observation = observations.find(o => o.frame === frame && (o.totalDamage !== undefined || o.hit || o.hitGroup || o.visibleHit));
  assert(observation, '缺少观测帧 ' + frame);
  for (const [target, amount] of Object.entries(observation.visibleHit ?? {})) {
    if (!slice.some(h => h.target === target && Math.trunc(h.amount) === amount && h.critical === false))
      return { frame, reason: 'missing-visible-noncrit' };
  }
  for (const [target, expected] of Object.entries(random?.crit ?? random?.criticalCount ?? {})) {
    const flags = slice.filter(h => h.target === target).map(h => h.critical);
    if (random.criticalCount ? flags.filter(Boolean).length !== expected :
      [expected].flat().some((flag, i) => flag !== null && flags[i] !== flag))
      return { frame, target, flags, expected };
  }
  if (observation.linkedDisplay !== undefined && !slice.some(h => h.kind === 'fixedDamage' && Math.trunc(h.amount) === observation.linkedDisplay))
    return { frame, reason: 'missing-linked-display' };
  const total = Math.trunc(slice.reduce((sum, hit) => sum + hit.amount, 0));
  const expected = observation.hitGroup ?? observation.hit ?? {};
  const actual = Object.fromEntries(Object.keys(expected).map(target => [target,
    sorted(slice.filter(h => h.target === target).map(h => Math.trunc(h.amount)))]));
  if (observation.totalDamage !== undefined && observation.totalDamage !== total ||
    Object.entries(expected).some(([id, values]) => !matches(actual[id], sorted([values].flat())))) {
    return { frame, actual, total, expected, expectedTotal: observation.totalDamage };
  }
}

function stateCheck(state, observation, party, beforeRefund, initialCycles) {
  const unit = id => state.entities.find(e => e.definition.id === id);
  const dream = unit('acheron').counters;
  const stacks = (key, holder) => state.modifiers.find(m => m.key === key && m.holder === holder)?.stacks ?? 0;
  const actual = {
    wave: state.wave, phase: state.phase, hourglass: initialCycles - state.cycle,
    end: state.status === 'victory' ? '结束战斗' : state.status,
    bossPercent: unit('hearse') ? Math.max(Number(unit('hearse').hp > 0), Math.floor(100 * unit('hearse').hp / unit('hearse').maxHp)) : undefined,
    hp: party.map(id => Math.trunc(unit(id).hp)), points: state.points,
    thunderCore: stacks('thunder-core', 'acheron'),
    enemyCount: state.entities.filter(e => e.definition.team === 'enemy' && e.hp > 0).length,
    armor: stacks('MMonster_Heaven_StoneShield', 'claymore'),
    crimson: Object.fromEntries(Object.keys(observation.crimson ?? {}).map(id => [id, stacks('crimson-knot', id)])),
    dream: beforeRefund ?? dream['slashed-dream'] ?? 0, spare: dream['quadrivalent-ascendance'] ?? 0,
    charge: unit('mortenax-blade').counters['wrath-charge'] ?? 0,
    fuyuan: state.entities.find(e => e.definition.profile === 'fuyuan' && e.hp > 0)?.counters['fuyuan-actions'] ?? 0,
  };
  const unknown = Object.keys(observation).filter(k => !(k in actual) &&
    !['frame', 'pts', 'order', 'note', 'hit', 'hitGroup', 'visibleHit', 'totalDamage', 'linkedDisplay'].includes(k));
  assert(!unknown.length, '未映射状态字段 ' + unknown.join(','));
  const differences = Object.entries(actual).filter(([key, value]) =>
    observation[key] !== undefined && !matches(observation[key], value));
  if (differences.length) return { frame: observation.frame, differences, observation };
}

function checkInputs(actions, operations) {
  const casts = operations.choices.filter(op => ['skill', 'ultimate'].includes(op.kind));
  const players = actions.filter(a => a.kind === 'player');
  const expected = players.map(a => [a.actor, a.action]);
  assert.deepEqual([...operations.techniques.map(t => [t.actor, 'technique']),
    ...casts.map(op => [op.actor, op.id])], expected);
  for (const [i, action] of players.slice(operations.techniques.length).entries()) {
    if (action.target) assert.equal(operations.choices[operations.choices.indexOf(casts[i]) + 1].id, action.target);
  }
  const firstUltimate = operations.choices.indexOf(casts.find(c => c.actor === 'acheron' && c.kind === 'ultimate'));
  assert.deepEqual(operations.choices.slice(firstUltimate).filter(o => o.kind === 'target').slice(0, 3).map(o => o.id),
    actions.filter(a => a.kind === 'playerTarget').map(a => a.target));
}

// Match the observed subsequence in trace order. An animation can span more than one sampled frame.
function checkActions(actions, history, state) {
  let cursor = 0;
  for (const row of actions) {
    const { actor, action, kind } = row;
    if (kind === 'playerTarget' || action === 'technique') continue;
    if (action === 'victory') {
      if (state.status !== 'victory') return row;
      continue;
    }
    const matchesRow = e => {
      const checkpoint = e.kind === 'checkpoint' && e.label === 'action';
      if (kind === 'player' && actor === 'acheron' && action === 'ultimate')
        return e.kind === 'damage' && e.label === '啼泽雨斩' && e.context.hit === 1;
      if (kind === 'player') return checkpoint && e.context.actor === actor && e.context.skill === action;
      if (action === 'wave2' || action === 'phase2')
        return e.kind === 'checkpoint' && e.label === (action === 'wave2' ? 'wave' : 'phase');
      if (action === 'final') return e.kind === 'damage' && e.label === '黄泉返渡';
      if (action === 'techniqueRepeat') return e.kind === 'damage' && e.label === '四相断我';
      if (action === 'exRank') return e.kind === 'damage' && e.label === '黄泉·奇缘星魂' && e.context.hit === 1;
      if (action === 'followUp') return checkpoint && e.context.actor?.startsWith('fuyuan:');
      if (action === 'extraSkill') return checkpoint && e.context.actor === actor && e.context.skill === action;
      const id = actor === 'herald' ? 'nikadory' : actor;
      if (e.context?.actor !== id) return false;
      if (action === 'summon') return checkpoint && ['401301005', '401402001'].includes(e.context.skill);
      if (action === 'charge') return checkpoint && e.context.skill === '401401209';
      if (action === 'secondHit') return e.kind === 'damage' && e.context.hit === 2;
      if (action === 'attack') return actor === 'herald' ? e.kind === 'damage' && e.context.hit === 1 : checkpoint;
      return false;
    };
    while (cursor < history.length && !matchesRow(history[cursor])) cursor++;
    if (cursor++ >= history.length) return row;
  }
}

export async function search(scenario, values) {
  const file = name => new URL('../scenarios/' + scenario + '/' + name + '.json', import.meta.url);
  const operations = await read(file('operations'));
  const anchors = await read(file('checks'));
  const observations = await read(new URL('../docs/investigations/scenario-d/video-verification/observations.json', import.meta.url));
  const random = await read(new URL('../docs/investigations/scenario-d/video-verification/random.json', import.meta.url));
  const actions = await read(new URL('../docs/investigations/scenario-d/video-verification/actions.json', import.meta.url));
  checkInputs(actions, operations);
  // Schema 3 action identities survive the energy correction. Old windows and choices
  // are evidence anchors and search hints only, never accepted as current inputs.
  const historical = await read(new URL('../docs/investigations/scenario-d/video-verification/witness.json', import.meta.url));
  const manual = historical.inputs.filter(i => !['decision', 'avTie'].includes(i.window.kind));
  const hints = new Map();
  for (const i of historical.inputs) {
    if (!['decision', 'avTie'].includes(i.window.kind)) continue;
    const action = i.context.action;
    if (!hints.has(action)) hints.set(action, []);
    hints.get(action).push(i.selected);
  }
  assert.equal(manual.length, operations.choices.length);
  const initialCycles = observations.find(row => row.hourglass !== undefined).hourglass;
  const checks = [...anchors.damage.map(([label, n, frame, length]) => [label, n, frame, 0, length]), ...anchors.groups];
  const definition = createScenarioDefinition(scenario, { opening: recordedOpening(operations) });
  assert.deepEqual(definition.entities.filter(e => e.team === 'ally').map(e => e.id), operations.party);
  const budget = Number(values.branches ?? 128);
  const resume = values.resume;
  const key = digest([new BattleRuntime(definition).exportReplay().version, historical, operations, anchors, observations, random, actions,
    await readFile(new URL(import.meta.url), 'utf8')]);
  assert(Number.isSafeInteger(budget) && budget > 0, '分支预算须为正整数');
  let input = values.replay === undefined ? undefined : await read(values.replay);
  if (values.replay !== undefined) assert(input && typeof input === 'object' && !Array.isArray(input), '无效回放');
  if (input) {
    assert.equal(input.mode, 'observed');
    BattleRuntime.replay(definition, input);
    assert(!resume);
  }
  const data = resume && existsSync(resume) ? await read(resume) :
    { key, frontier: [[]], explored: 0, pruned: {}, best: 0 };
  assert.equal(data.key, key, '场景、搜索算法或观测已变更，请使用新的搜索文件');
  const restoring = data.solution;
  if (restoring) {
    input = restoring.replay;
    BattleRuntime.replay(definition, input);
    delete data.solution;
  }
  const save = async () => {
    if (!resume) return;
    await writeFile(resume + '.tmp', JSON.stringify(data));
    await rename(resume + '.tmp', resume);
  };
  for (let trial = 0; trial < budget && (input ? trial === 0 : data.frontier.length) && !data.solution; trial++) {
    const path = input ? [] : data.frontier.pop();
    const selected = [];
    const offsets = new Map();
    let submitted = 0;
    let omitted = 0;
    const battle = new BattleRuntime(definition, { mode: 'observed' });
    let cursor = 0;
    const history = [];
    const verified = new Set();
    const evaluate = damageTracker(checks, observations, random);
    let damageCount = 0;
    let failure;
    for (;;) {
      const live = battle.advance();
      const w = live.window;
      const events = battle.history(history.length);
      history.push(...events);
      const result = evaluate(events);
      damageCount += result.completed.length;
      for (const f of result.completed) verified.add(f);
      failure = result.failure;
      if (failure) break;
      if (live.status === 'blocked') throw new Error(live.diagnostic);
      // A postAction Continue is a simulator acknowledgement. If no ultimate is
      // available the same action still has a checkpoint, but no input window.
      const prior = manual[cursor];
      const boundary = prior?.kind === 'continue' && operations.choices[cursor]?.kind === 'postAction' &&
        (w?.kind !== 'postAction' || w.context.action !== prior.context.action)
        ? history.findLast(e => e.kind === 'checkpoint' && e.label === 'action' &&
          e.context.action === prior.context.action && e.context.actor === prior.context.actor &&
          e.context.skill === prior.context.skill) : undefined;
      const state = boundary ? battle.checkpoint(boundary.cause).snapshot : live;
      for (const anchor of anchors.states.filter(o => o.before === cursor && (o.terminal ? !w && !boundary : boundary ? !o.decision : w &&
        (o.decision ? w.kind === 'decision' && w.label.startsWith(o.decision) : !['decision','avTie'].includes(w.kind))))) {
        const key = 'state/' + anchor.frame;
        if (verified.has(key)) continue;
        let snapshot = state;
        let beforeRefund;
        if (anchor.hit) {
          const { actor, skill, index } = anchor.hit;
          const last = history.findLast(e => e.kind === 'damage' && e.context.actor === actor && e.context.skill === skill);
          const hit = history.find(e => e.kind === 'damage' && e.context.attack === last?.context.attack && e.context.hit === index);
          if (!hit) { failure = { frame: anchor.frame, reason: 'missing-hit' }; break; }
          snapshot = { ...state, entities: state.entities.map(e => e.definition.id === hit.detail.target ?
            { ...e, hp: hit.detail.hpAfter } : e) };
        }
        if (anchor.after) {
          const { actor, skill, occurrence, boundary = 'action' } = anchor.after;
          const checkpoint = history.filter(e => e.kind === 'checkpoint' && e.label === boundary &&
            (!actor || e.context?.actor === actor) && (!skill || e.context.skill === skill)).at(occurrence === 'last' ? -1 : occurrence - 1);
          assert(checkpoint, '缺少行动检查点 ' + anchor.frame);
          snapshot = battle.checkpoint(checkpoint.cause).snapshot;
          if (anchor.beforeRefund) {
            // The HUD shows the last hit before displaying the stored stacks returned by this ultimate.
            const end = history.indexOf(checkpoint);
            const start = history.slice(0, end).findLastIndex(e => e.kind === 'checkpoint' && e.label === 'action');
            const changes = history.slice(start + 1, end).filter(e => e.kind === 'event' &&
              e.label === 'resourceChanged' && e.detail.target === actor).map(e => e.detail.resource);
            const refund = changes.find(r => r?.key === 'quadrivalent-ascendance' && r.after < r.before);
            const gain = changes.find(r => r?.key === 'slashed-dream' && r.after > r.before);
            if (!refund || !gain || gain.after - gain.before !== refund.before - refund.after) {
              failure = { frame: anchor.frame, reason: 'missing-refund' };
              break;
            }
            beforeRefund = gain.before;
          }
        }
        failure = stateCheck(snapshot, observations.find(o => o.frame === anchor.frame), operations.party, beforeRefund, initialCycles);
        if (failure) break;
        verified.add(key);
      }
      if (failure) break;
      if (boundary) {
        cursor++;
        omitted++;
        continue;
      }
      if (cursor === operations.choices.length && damageCount === checks.length &&
        verified.size === checks.length + anchors.states.length) {
        const missed = checkActions(actions, history, state);
        if (missed) { failure = { reason: 'action-order', ...missed }; break; }
        const replay = battle.exportReplay();
        if (input) assert.deepEqual(JSON.parse(JSON.stringify(replay)), input);
        const restored = BattleRuntime.replay(definition, replay);
        assert.equal(digest(battle.history()), digest(restored.history()));
        assert.equal(digest(state), digest(restored.snapshot()));
        const decisions = history.filter(e => e.kind === 'decision');
        let logProbability = 0;
        for (const { detail } of decisions) {
          const probability = detail.distribution.find(o => o.id === detail.selected)?.probability;
          assert(probability > 0 && probability <= 1);
          logProbability += Math.log(probability);
        }
        data.solution = { replay, omitted, logProbability, frames: [...new Set([...verified].map(f => Number(String(f).split('/').at(-1))))].sort((a,b) => a-b),
          decisions: decisions.length, critical: decisions.filter(e => e.label.endsWith('暴击')).length,
          trace: digest(history), finalState: digest(state), status: state.status, cycles: state.cycle, av: state.av };
        break;
      }
      if (!w) { failure = { reason: state.status }; break; }
      if (cursor === operations.choices.length && damageCount === checks.length &&
          !['avTie', 'decision'].includes(w.kind)) {
        failure = { reason: 'missing-state', frames: anchors.states.filter(a => !verified.has('state/' + a.frame)).map(a => a.frame) };
        break;
      }
      if (w.kind === 'decision' || w.kind === 'avTie') {
        const ids = w.options.map(o => o.id);
        const action = w.context.action;
        const offset = offsets.get(action) ?? 0;
        offsets.set(action, offset + 1);
        const hint = omitted ? hints.get(action)?.[offset] : undefined;
        const next = input ? input.inputs[selected.length + submitted]?.selected : path[selected.length];
        if (next === undefined && !input) {
          // Explore balanced bounces first. Keep every alternative, including unlikely critical outcomes.
          if (w.label.includes('弹射') && ids.length > 1) {
            const offset = (Number(w.label.match(/\d+$/)?.[0] ?? 1) - 1) % ids.length;
            ids.push(...ids.splice(0, offset));
          }
          // Hints only reorder the frontier. No unobserved choice is forced.
          const order = anchors.order?.find(([i, label]) => i === cursor && w.label.startsWith(label))?.[2];
          if (order) {
            const index = Number(w.label.match(/\d+$/)?.[0] ?? 1) - 1;
            const at = ids.indexOf(order[index % order.length]);
            if (at > 0) ids.unshift(...ids.splice(at, 1));
          }
          // Spawn revisions may change. Prefer the same slot only if it exists.
          const preferred = ids.findIndex(id => id === hint ||
            (id.startsWith('conquest/') && hint?.startsWith('conquest/') && id.split('/')[2] === hint.split('/')[2]));
          if (preferred > 0) ids.unshift(...ids.splice(preferred, 1));
          for (const id of ids.slice(1).reverse()) data.frontier.push([...selected, id]);
        }
        if (input) assert(next !== undefined, '回放没有覆盖随机窗口');
        const id = next ?? ids[0];
        assert(ids.includes(id), '随机候选已失效');
        selected.push(id);
        battle.submit(w.id, id);
        continue;
      }
      const op = operations.choices[cursor];
      if (op?.kind === 'ultimate' && battle.ultimateOptions().some(u => u.actor === op.actor && u.skill === op.id))
        battle.queueUltimate(op.actor, op.id, w.id);
      else if (w.kind === op?.kind && (!op.actor || op.actor === w.actor) && w.options.some(o => o.id === op.id))
        battle.submit(w.id, op.id);
      else { failure = { reason: 'operation-' + cursor, op, window: w.label }; break; }
      cursor++;
      submitted++;
    }
    if (input) {
      assert(data.solution, JSON.stringify(failure));
      if (restoring) assert.deepEqual(JSON.parse(JSON.stringify(data.solution)), restoring);
      break;
    }
    data.explored++;
    if (failure) {
      const reason = failure.frame ?? failure.reason;
      data.pruned[reason] = (data.pruned[reason] ?? 0) + 1;
      if (!data.failure || verified.size > data.best) {
        data.best = verified.size;
        data.failure = failure;
      }
    }
    if (trial % 10 === 0) await save();
  }
  await save();
  const { replay, ...proof } = data.solution ?? {};
  if (replay && values['out-replay']) await writeFile(values['out-replay'], JSON.stringify(replay), { flag: 'wx' });
  const combat = observations.filter(o => !o.historicalBest);
  const damageFields = ['hit', 'hitGroup', 'visibleHit', 'totalDamage', 'linkedDisplay'];
  const covered = combat.every(o => {
    const fields = Object.keys(o).filter(k => !['frame', 'pts', 'order', 'note'].includes(k));
    return proof.frames?.includes(o.frame) && fields.every(k => damageFields.includes(k)
      ? checks.some(c => c[2] === o.frame) : anchors.states.some(a => a.frame === o.frame));
  });
  const completeWitness = !!replay && operations.coverage === 'two-wave' &&
    anchors.states.some(a => a.terminal && observations.some(o => o.frame === a.frame && o.end)) &&
    proof.status === 'victory' && covered &&
    random.every(r => checks.some(c => c[2] === r.frame && c[0] === r.attack));
  if (completeWitness && values['out-witness']) await writeFile(values['out-witness'], JSON.stringify(replay) + '\n', { flag: 'wx' });
  return { scenario, key, coverage: operations.coverage, prefixMatched: !!replay, completeWitness,
    combatFrames: combat.length, actionSamples: actions.length, randomSamples: random.length,
    recordedChoices: operations.choices.length, observations: observations.length, constraints: checks.length + anchors.states.length,
    explored: data.explored, pending: data.frontier.length, exhaustive: !data.frontier.length,
    pruned: data.pruned, inputs: replay?.inputs.length, ...proof, ...(!replay ? { best: data.best, failure: data.failure } : {}) };
}
