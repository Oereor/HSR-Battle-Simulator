// Manual Phase 7.5 comparison. See docs/investigations/battle-dsl/phase-7.5/VALIDATION.md.
import * as base from '../../dist/75-baseline/headless/index.js';
import * as current from '../../dist/headless/index.js';
import { play as playBreak } from '../../scenarios/break-moc/functional.mjs';
import { play as playMemory } from '../../scenarios/remembrance-black-echo-moc/functional.mjs';
import inputs from '../../tests/fixtures/functional-inputs.json' with { type: 'json' };
import { isDeepStrictEqual as same } from 'node:util';
import { writeFileSync } from 'node:fs';
function observe(s, battle) {
  const { status, av, wave, phase, cycle, active, points, pointLimit, fieldResources, queue, window: w } = s;
  const option = id => w?.kind === 'avTie' ? queue.find(q => q.id === id)?.entity ?? id : id;
  return { status, av, wave, phase, cycle, active, points, pointLimit, fieldResources,
    window: w && { actor: w.actor, kind: w.kind, options: w.options.map(o => option(o.id)), ai: w.aiOptions?.map(option), ults: battle.ultimateOptions().map(({ actor, skill }) => ({ actor, skill })) },
    queue: queue.map(({ entity, remainingAV, effectiveSpeed, eligible }) => ({ entity, remainingAV, effectiveSpeed, eligible })),
    entities: s.entities.map(({ definition, hp, maxHp, lifecycle, toughness, energy, counters, phase, actionAssociation }) => ({ id: definition.id, summoner: definition.summoner, hp, maxHp, lifecycle, toughness, energy, counters, phase, actionAssociation })),
    modifiers: s.modifiers.map(({ key, source, holder, stacks, lifetime, values, hpShield }) => ({ key, source, holder, stacks, lifetime, values, hpShield })).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))) };
}
function run(e, id) {
  const definition = e.createScenarioDefinition(id), b = new e.BattleRuntime(definition, { seed: 1, checkpoints: false });
  const states = [], choices = [], actions = [], events = [], hits = [], random = [];
  let w;
  const driver = {
    advance() { const s = b.advance(); states.push(observe(s, b)); w = s.window; return s; },
    submit(window, choice) { choices.push([w?.kind, choice]); b.submit(window, choice); },
    ultimateOptions: () => b.ultimateOptions(),
    queueUltimate(actor, skill, window) { choices.push(['ultimate', actor, skill, window === undefined]); b.queueUltimate(actor, skill, window); }
  };
  if (id === 'break-moc')
    playBreak(driver);
  else if (id.startsWith('remembrance-'))
    playMemory(driver);
  else if (id === 'elation-moc') {
    for (let i = 0; i < 800; i++) {
      const s = driver.advance(), w = s.window;
      if (!w)
        break;
      const u = driver.ultimateOptions()[0];
      if (u)
        driver.queueUltimate(u.actor, u.skill, w.id);
      else {
        const ids = w.options.map(o => o.id);
        driver.submit(w.id, (w.kind === 'skill' && ['enhancedSkill', 'enhancedBasic', 'skill', 'basic'].find(k => ids.includes(k))) || ids[0]);
      }
    }
  }
  else {
    for (const value of inputs[id]) {
      if (Array.isArray(value) && value[2] === 'immediate') {
        driver.queueUltimate(value[0], value[1]);
        continue;
      }
      const w = driver.advance().window;
      if (Array.isArray(value))
        driver.queueUltimate(value[0], value[1], w.id);
      else
        driver.submit(w.id, value);
    }
    driver.advance();
  }
  const final = b.snapshot(), end = { status: final.status, wave: final.wave, cycle: final.cycle, av: final.av, points: final.points, pointLimit: final.pointLimit, fieldResources: final.fieldResources, node: b.nodeResult() };
  for (const { kind, context, av, deltaAV, damage, targets, randomCount } of b.actionHistory())
    actions.push({ kind, actor: context.actor, av, deltaAV, damage, targets, randomCount });
  const history = b.history();
  for (const { kind, av, detail: d } of history) {
    if (kind === 'event') {
      const { kind, actor, target, targets, category, skill, amount, nominalAmount, element, resource, hp, skillTargeting, sourceTeam, breakLayer, actionAssociation } = d;
      events.push({ kind, av, actor, target, targets, category, skill, amount, nominalAmount, element, resource, hp, skillTargeting, sourceTeam, breakLayer, actionAssociation });
    }
    else if (kind === 'damage') {
      const { kind, actor, target, hit, damageKind, element, result, hpBefore, hpAfter, toughnessBefore, toughnessAfter } = d;
      hits.push({ kind, av, actor, target, hit, damageKind, element, damage: result.damage, hpBefore, hpAfter, toughnessBefore, toughnessAfter });
    }
    else if (kind === 'decision') {
      const { selected, probability, options, distribution, roll } = d;
      random.push({ av, selected, probability, roll, options: options.map(o => o.id), distribution });
    }
  }
  const replay = JSON.parse(JSON.stringify(b.exportReplay()));
  const restored = e.BattleRuntime.replay(e.createScenarioDefinition(id), replay, { checkpoints: false });
  const strict = same(restored.exportReplay(), replay) && same(restored.history(), history) && same(restored.snapshot(), final);
  return { version: replay.version, strict, states, choices, actions, events, hits, random, end };
}
function diff(a, b, path = '') {
  if (same(a, b))
    return;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const delta = diff(a[k], b[k], path + '/' + k);
      if (delta)
        return delta;
    }
  }
  return { path, a, b };
}
function summary(r) {
  const { version, strict, end, choices, actions, events, hits, random, states } = r;
  return { version, strict, end, choices: choices.length, windows: states.filter(s => s.window).length, actions: actions.length, events: events.length, hits: hits.length, random: random.length, damage: actions.reduce((s, a) => s + a.damage, 0) };
}
if (base.battleScenarios.length !== 6)
  throw Error('expected six scenarios');
if (!same(base.battleScenarios.map(x => x.id), current.battleScenarios.map(x => x.id)))
  throw Error('scenario lists differ');
for (const arg of process.argv.slice(2))
  if (!base.battleScenarios.some(scene => scene.id === arg))
    throw Error('unknown scenario ' + arg);
for (const { id } of base.battleScenarios) {
  if (process.argv.length > 2 && !process.argv.slice(2).includes(id))
    continue;
  try {
    const a = run(base, id), b = run(current, id);
    const differences = {};
    for (const k of ['states', 'choices', 'actions', 'events', 'hits', 'random', 'end']) {
      const d = diff(a[k], b[k], k);
      if (d)
        differences[k] = d;
    }
    const older = new base.BattleRuntime(base.createScenarioDefinition(id), { seed: 1, checkpoints: false }).exportReplay();
    let crossVersionError = null;
    try {
      current.BattleRuntime.replay(current.createScenarioDefinition(id), older, { checkpoints: false });
    }
    catch (error) {
      crossVersionError = error.message;
    }
    const rejected = crossVersionError === '回放场景、版本或执行范围不匹配';
    const result = { id, baseline: summary(a), candidate: summary(b), crossVersionError, rejected, differences };
    writeFileSync('dist/75-' + id + '-diff.json', JSON.stringify(result, null, 2));
    console.log(id, a.end.status, a.end.av, b.end.status, b.end.av, a.strict, b.strict, rejected, JSON.stringify(differences).slice(0, 800));
    if (Object.keys(differences).length || !a.strict || !b.strict || !rejected)
      process.exitCode = 1;
  }
  catch (error) {
    console.error(id, error);
    process.exitCode = 1;
  }
}
