import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assemble, exportPortableReplay, formatOperationAxis, parsePortableReplay, restorePortableReplay } from '../../dist/headless/index.js';
import { windowControl } from '../../dist/headless/battle/input-control.js';

const args = process.argv.slice(2);
const delayHyacineUltimate = args.includes('--delay-hyacine-ultimate');
const targetNikadory = args.includes('--target-nikadory');
const [oldBuild, oldFile, output, independentFile] = args.filter(arg => !arg.startsWith('--'));
if (!oldBuild || !oldFile || !output) {
  throw new Error('Usage: node scripts/verification/compare-phase-five-rules.mjs <old-headless> <old-replay.json> <output-directory> [new-solver-replay.json] [--delay-hyacine-ultimate] [--target-nikadory]');
}
const legacy = await import(pathToFileURL(resolve(oldBuild, 'index.js')).href);
const oldPack = legacy.parsePortableReplay(await readFile(oldFile, 'utf8'));
const previous = legacy.restorePortableReplay(oldPack);
const built = assemble(oldPack.configuration);
if (!built.ok) throw new Error(JSON.stringify(built.diagnostics));
const current = built.value;

function identities(units) {
  return new Map(units.map(unit => [unit.id, unit.enemyOccurrence
    ? [unit.enemyOccurrence, unit.slot, unit.summonGeneration]
    : unit.summoner ? [unit.summoner, unit.profile, unit.slot, unit.summonGeneration, unit.id] : unit.id]));
}

function timing(wave, context, window, actors) {
  const label = window?.origin === 'chainTarget' && window.label === '燎尽黯泽的焰息·继续或结束'
    ? '死龙 · 选择后续技能' : window?.label;
  return { wave, kind: window?.kind ?? 'no-window', origin: window?.origin, label,
    actor: actors.get(window?.actor ?? context.actor) ?? context.actor, skill: context.skill,
    naturalActor: actors.get(context.naturalActor) ?? context.naturalActor,
    actionKind: context.actionKind, hit: context.hit, ...(!window ? { position: context.position } : {}) };
}

const oldHistory = previous.runtime.history();
const oldWindows = new Map(oldHistory.filter(entry => entry.kind === 'window').map(entry => [entry.cause, entry.detail]));
const waveEntries = oldHistory.filter(entry => entry.kind === 'event' && entry.label === 'waveStarted');
const oldActors = identities(previous.runtime.searchProgress().units);
const automaticMoves = [];
const moves = oldPack.inputs.flatMap((input, sourceIndex) => {
  if (input.kind === 'continue') return [];
  const window = oldWindows.get(input.window?.id);
  const legacyBreath = window?.origin === 'chainTarget' && window.label === '燎尽黯泽的焰息·继续或结束';
  if (legacyBreath && input.kind === 'choice' && input.selected === 'continue' && window.options.length === 1) {
    automaticMoves.push({ sourceIndex, actor: window.actor, from: 'continue', to: 'automatic' });
    return [];
  }
  const claw = legacyBreath && input.kind === 'choice' && input.selected === 'end';
  const choice = input.kind === 'choice' ? oldActors.get(input.selected) ?? input.selected : undefined;
  const retarget = targetNikadory && window?.origin === 'ordinaryTarget' && Array.isArray(choice) &&
    choice[0] === '30127122/2/Monster0/summon/4012060' &&
    (sourceIndex === 74 && window.actor === 'evernight:evey:6' || sourceIndex === 77 && window.actor === 'cyrene');
  const selection = claw ? 'claw' : retarget ? ['30127122/2/Monster0/summon/4014012', 3, null] : choice;
  return [{ sourceIndex, input, timing: timing(waveEntries.findLast(entry => entry.sequence <= input.trace)?.detail.amount ?? 1,
    input.context, window, oldActors), selection,
  ...(claw || retarget ? { migration: { from: choice, to: selection } } : {}) }];
});

function reapply(session) {
  const { runtime } = session;
  let index = 0;
  let unavailable;
  let delayed;
  let retimed;
  while (true) {
    const expected = moves[index];
    const position = runtime.searchPosition();
    if (position.status !== 'running' && position.status !== 'waiting') {
      return { matched: index, retimed, ...(expected ? { divergence: { expected, position } } : {}) };
    }
    const pending = position.status === 'waiting' ? runtime.searchWindow() : undefined;
    const context = runtime.searchContext();
    const window = pending?.window;
    const options = expected?.input.kind === 'ultimate' ? runtime.ultimateOptions() : [];
    const candidate = window !== undefined || expected?.input.kind === 'ultimate';
    if (candidate) {
      const progress = runtime.searchProgress();
      const actors = identities(progress.units);
      const here = timing(position.wave, context, window, actors);
      const sameTiming = JSON.stringify(expected?.timing) === JSON.stringify(here);
      const delay = delayHyacineUltimate && expected?.sourceIndex === 54 && expected.input.kind === 'ultimate' &&
        expected.input.actor === 'hyacine' && expected.input.skill === 'ultimate';
      if (delay && sameTiming && !delayed) {
        delayed = { trace: position.trace, turn: context.naturalTurn, from: here };
      }
      const icaCompleted = delayed && runtime.history(delayed.trace).find(event => event.kind === 'event' &&
        event.label === 'actionCompleted' && event.context.naturalTurn === delayed.turn &&
        progress.units.some(unit => unit.id === event.detail.actor && unit.profile === 'ica' && unit.summoner === 'hyacine'));
      if ((delay ? icaCompleted : sameTiming) && expected.input.kind === 'ultimate') {
        const { actor, skill } = expected.input;
        if (options.some(entry => entry.actor === actor && entry.skill === skill)) {
          runtime.queueUltimate(actor, skill, window?.id);
          if (icaCompleted) {
            retimed = { sourceIndex: expected.sourceIndex, from: delayed.from, to: here, av: progress.av,
              after: { actor: icaCompleted.detail.actor, trace: icaCompleted.sequence } };
            delayed = undefined;
          }
          index++;
          unavailable = undefined;
          continue;
        }
        unavailable = { expected, here, av: progress.av, options, action: context.action,
          units: progress.units.filter(unit => unit.team === 'ally').map(({ id, hp, energy, counters }) => ({ id, hp, energy, counters })) };
      }
      if (sameTiming && expected.input.kind === 'choice' && window) {
        const matches = window.options.filter(option =>
          JSON.stringify(actors.get(option.id) ?? option.id) === JSON.stringify(expected.selection));
        if (matches.length === 1) {
          runtime.submit(window.id, matches[0].id);
          index++;
          unavailable = undefined;
          continue;
        }
      }
      if (window && windowControl(window, pending.actor) !== 'player' && window.options.length === 1) {
        runtime.submit(window.id, window.options[0].id);
        continue;
      }
      if (window || (unavailable && context.action !== unavailable.action)) {
        const relevant = progress.units.filter(unit => unit.id === window?.actor ||
          unit.team === 'enemy' && unit.hp > 0).map(({ id, hp, maxHp, counters }) => ({ id, hp, maxHp, counters }));
        return { matched: index, retimed, divergence: unavailable ?? { expected, here, av: progress.av,
          options: window?.options ?? options, units: relevant } };
      }
    }
    runtime.stepForSearch();
  }
}

function summarize(session) {
  const { runtime, identity } = session;
  const history = runtime.history();
  const checkpoints = runtime.inspectionCheckpoints();
  const clears = history.filter(event => event.kind === 'event' && event.label === 'waveClearing').map(event => event.av);
  const phases = history.filter(event => event.kind === 'event' && event.label === 'phaseStarted')
    .map(event => ({ av: event.av, target: event.detail.target, phase: event.detail.amount }));
  const shieldRemovals = new Set(history.filter(event => event.kind === 'event' &&
    event.label === 'modifierRemoved' && String(event.detail.modifier).includes('nikadory-shield'))
    .map(event => event.context.action + '/' + event.av));
  const breaks = history.filter(event => event.kind === 'event' &&
    event.label === 'fixedDamage' && event.detail.actor === event.detail.target &&
    event.detail.target?.includes('4014012') && shieldRemovals.has(event.context.action + '/' + event.av))
    .map(event => ({ av: event.av, action: event.context.action, actor: event.context.actor, skill: event.context.skill,
      target: event.detail.target }));
  const timeline = [];
  let last = '[]';
  for (const { id, av, action, boundary } of checkpoints) {
    const { modifiers } = runtime.checkpoint(id).snapshot;
    const states = modifiers.filter(modifier => ['nikadory-brave', 'nikadory-shield', 'nikadory-charge'].includes(modifier.key))
      .map(({ key, holder, stacks, damageTaken }) => ({ key, holder, stacks, reduction: damageTaken?.reductions }));
    const encoded = JSON.stringify(states);
    if (last !== encoded) timeline.push({ av, action, boundary, states });
    last = encoded;
  }
  const { units } = runtime.searchProgress();
  return { identity, result: runtime.nodeResult(), phases, breaks, timeline,
    waveActionValues: clears.map((av, index) => av - (clears[index - 1] ?? 0)),
    remaining: units.filter(unit => unit.team === 'enemy' && !unit.hpOwner && unit.hp > 0)
      .map(({ id, hp, maxHp, phase }) => ({ id, hp, maxHp, phase })) };
}

const reapplied = reapply(current);
const newPack = exportPortableReplay(current);
function randomValues({ random }, runtime) {
  const actors = identities(runtime.searchProgress().units);
  const trace = runtime.history().filter(event => event.kind === 'decision');
  return random.map(({ selected, distribution, roll }, index) => ({
    value: { selected: actors.get(selected) ?? selected,
      distribution: distribution.map(({ id, probability }) => [actors.get(id) ?? id, probability]), roll },
    label: trace[index]?.label, av: trace[index]?.av,
  }));
}

function settlements(runtime) {
  const actors = identities(runtime.searchProgress().units);
  const identified = id => actors.get(id) ?? id;
  const damage = [];
  const boundaries = [];
  const actions = [];
  const attacks = new Map();
  for (const entry of runtime.history()) {
    const { kind, label, detail, context, av } = entry;
    if (kind === 'damage') {
      const hit = { actor: identified(detail.actor), target: identified(detail.target), label,
        hit: detail.hit, damage: detail.creditedDamage ?? detail.result.damage,
        hpBefore: detail.hpBefore, hpAfter: detail.hpAfter };
      damage.push({ ...hit, av });
      attacks.set(detail.attack, (attacks.get(detail.attack) ?? 0) + 1);
    } else if (kind === 'event' && label === 'attackEnded') {
      boundaries.push({ actor: identified(detail.actor), targets: detail.targets?.map(identified),
        hitCount: attacks.get(detail.attack) ?? 0, category: detail.category, av });
    } else if (kind === 'event' && (label === 'actionCompleted' || label === 'phaseStarted' || label === 'waveStarted')) {
      actions.push({ label, actor: identified(detail.actor ?? context.actor), skill: detail.skill ?? context.skill,
        target: identified(detail.target), amount: detail.amount, av });
    }
  }
  return { damage, boundaries, actions };
}

function firstDifference(previous, reapplied) {
  const compared = Math.min(previous.length, reapplied.length);
  const mismatch = previous.slice(0, compared).findIndex((item, index) =>
    JSON.stringify(item) !== JSON.stringify(reapplied[index]));
  const index = mismatch >= 0 ? mismatch : compared;
  return { previous: previous.length, reapplied: reapplied.length,
    ...(mismatch < 0 && previous.length === reapplied.length ? {} : {
      divergence: { index, previous: previous[index], reapplied: reapplied[index] },
    }) };
}

const oldRandom = randomValues(oldPack, previous.runtime);
const newRandom = randomValues(newPack, current.runtime);
const randomDivergence = newRandom.findIndex(({ value }, index) => JSON.stringify(value) !== JSON.stringify(oldRandom[index]?.value));
const oldSettlements = settlements(previous.runtime);
const newSettlements = settlements(current.runtime);
const report = { previous: summarize(previous), reapplied: { ...reapplied, ...summarize(current) },
  migratedMoves: moves.flatMap(({ migration, sourceIndex }, index) => migration ?
    [{ sourceIndex, ...migration, applied: index < reapplied.matched }] : []),
  automaticMoves: automaticMoves.map(move => ({ ...move,
    passed: (moves[reapplied.matched - 1]?.sourceIndex ?? -1) > move.sourceIndex })),
  differences: Object.fromEntries(Object.keys(oldSettlements).map(key =>
    [key, firstDifference(oldSettlements[key], newSettlements[key])])),
  random: { previous: oldRandom.length, reapplied: newRandom.length,
    ...(randomDivergence >= 0 ? { divergence: randomDivergence, previousDecision: oldRandom[randomDivergence],
      reappliedDecision: newRandom[randomDivergence] } : {}) } };
if (independentFile) {
  const independent = restorePortableReplay(parsePortableReplay(await readFile(independentFile, 'utf8')));
  report.independent = summarize(independent);
}
await mkdir(output, { recursive: true });
await writeFile(join(output, 'comparison.json'), JSON.stringify(report, null, 2) + '\n');
await writeFile(join(output, 'reapplied-replay.json'), JSON.stringify(newPack) + '\n');
await writeFile(join(output, 'reapplied-axis.txt'), formatOperationAxis(current));
console.log(JSON.stringify({ previous: report.previous.result, reapplied: report.reapplied.result,
  matched: reapplied.matched, divergence: reapplied.divergence?.here, randomDivergence,
  independent: report.independent?.result, output }, null, 2));
