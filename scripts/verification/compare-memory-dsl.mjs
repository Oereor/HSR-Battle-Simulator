// node scripts/verification/compare-memory-dsl.mjs [--self]
// Run the same state-driven policy independently. Never transfer replay IDs between builds.
import { isDeepStrictEqual, parseArgs } from 'node:util';
import fixture from '../../src/battle/data/remembrance-moc.json' with { type: 'json' };
import { play } from '../../scenarios/remembrance-black-echo-moc/functional.mjs';
import * as baseline from '../../dist/phase73-base/index.js';

const { values: { self } } = parseArgs({ options: { self: { type: 'boolean' } } });
const candidate = self ? baseline : await import('../../dist/headless/index.js');
const relevant = new Set([
  'actionStarted', 'actionSkipped', 'turnStarted', 'skillStarted', 'skillTargetsResolved',
  'entitySpawned', 'entityDied', 'entityDeparted', 'entityTemporarilyDeparted', 'entityReturned',
  'phaseStarted', 'phaseDepleted', 'waveStarted', 'cycleStarted', 'toughnessBroken',
  'hpChanged', 'healed', 'energyChanged', 'resourceChanged', 'pointsSpent', 'pointsGained', 'fixedDamage',
]);

function projectHistory(history) {
  const events = [];
  const hits = [];
  for (const { kind, av, label, detail } of history) {
    if (kind === 'damage') {
      const { actor, target, hit, damageKind, element, result, hpBefore, hpAfter, toughnessBefore, toughnessAfter } = detail;
      hits.push({ av, actor, target, label, hit, damageKind, element, damage: result.damage,
        hpBefore, hpAfter, toughnessBefore, toughnessAfter });
    } else if (kind === 'event' && relevant.has(detail.kind)) {
      const { kind, actor, target, targets, skill, category, amount, hp, resource } = detail;
      events.push({ av, kind, actor, target, targets, skill, category, amount, hp, resource });
    }
  }
  return { events, hits };
}

function observe(state, battle) {
  const { status, av, wave, cycle, points, fieldResources, window, queue } = state;
  const option = id => window?.kind === 'avTie' ? queue.find(q => q.id === id)?.entity ?? id : id;
  return {
    status, av, wave, cycle, points, fieldResources,
    window: window && { kind: window.kind, actor: window.actor, options: window.options.map(o => option(o.id)),
      ultimates: battle.ultimateOptions().map(({ actor, skill }) => ({ actor, skill })) },
    queue: queue.map(({ entity, remainingAV, eligible }) => ({ entity, remainingAV, eligible })),
    entities: state.entities.map(({ definition, hp, maxHp, lifecycle, toughness, energy, counters, phase }) =>
      ({ id: definition.id, summoner: definition.summoner, hp, maxHp, lifecycle, toughness, energy, counters, phase })),
    modifiers: state.modifiers.map(({ key, source, holder, stacks, lifetime, values }) =>
      ({ key, source, holder, stacks, lifetime, values }))
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
  };
}

function run(engine, id) {
  const definition = engine.createScenarioDefinition(id);
  const battle = new engine.BattleRuntime(definition, { seed: 1, checkpoints: false });
  const states = [];
  const final = play(battle, state => states.push(observe(state, battle)));
  const replay = JSON.parse(JSON.stringify(battle.exportReplay()));
  const restored = engine.BattleRuntime.replay(engine.createScenarioDefinition(id), replay, { checkpoints: false });
  const history = battle.history();
  const strictReplay = isDeepStrictEqual(restored.exportReplay(), replay) &&
    isDeepStrictEqual(restored.snapshot(), final) && isDeepStrictEqual(restored.history(), history);
  const { events, hits } = projectHistory(history);
  const { status, wave, av, cycle, diagnostic } = final;
  const summary = { version: replay.version, status, wave, av, cycle, diagnostic, strictReplay,
    inputs: replay.inputs.length, events: events.length, hits: hits.length };
  return { summary, states, events, hits };
}

// The old listener read the coefficient directly from its servant skill.
// Compare that implicit value with the explicit per-instance contract too.
function withImplicitPoemValue(states) {
  const extraHealRatio = fixture.servants.cyrene.skills['1141519'].params[0];
  return states.map(state => ({ ...state, modifiers: state.modifiers.map(modifier =>
    modifier.key === 'cyrene/sky-poem' && modifier.values === undefined
      ? { ...modifier, values: { extraHealRatio } } : modifier) }));
}


function firstDifference(before, after, path = '') {
  if (isDeepStrictEqual(before, after)) return;
  if (before && after && typeof before === 'object' && typeof after === 'object') {
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      const diff = firstDifference(before[key], after[key], path + '/' + key);
      if (diff) return diff;
    }
  }
  return { path, before, after };
}

for (const id of ['remembrance-moc', 'remembrance-black-echo-moc']) {
  try {
    const left = run(baseline, id);
    const right = run(candidate, id);
    const differences = {};
    for (const key of ['states', 'events', 'hits']) {
      const diff = firstDifference(left[key], right[key], key);
      if (diff) differences[key] = diff;
    }
    const equivalent = !Object.keys(differences).length;
    const remaining = self ? differences.states : firstDifference(withImplicitPoemValue(left.states), right.states, 'states');
    const sameFacts = !differences.events && !differences.hits && !remaining;
    console.log(JSON.stringify({ sameFacts, remaining, id, policy: 'functional', seed: 1, self: !!self,
      base: left.summary, candidate: right.summary, equivalent, differences }, null, 2));
    if (!sameFacts || [left, right].some(({ summary }) =>
      !summary.strictReplay || !['victory', 'scenarioCompleted'].includes(summary.status))) process.exitCode = 1;
  } catch (error) {
    console.error(id, error);
    process.exitCode = 1;
  }
}
