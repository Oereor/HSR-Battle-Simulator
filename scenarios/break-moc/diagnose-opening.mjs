import { recordedOpening } from '../../scripts/recorded-opening.mjs';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { BattleRuntime, compareObservations, createScenarioDefinition, projectSimulationPoints } from '../../dist/headless/index.js';
import operations from './operations.json' with { type: 'json' };
import observations from './observations.json' with { type: 'json' };

const definition = createScenarioDefinition(operations.scenario, { opening: recordedOpening(operations) });
const battle = new BattleRuntime(definition, { mode: 'observed' });
let state = battle.advance();
function submit(choices) {
  for (const choice of choices) {
    const { window } = state;
    for (const [key, value] of Object.entries(choice.window)) assert.equal(window[key], value, choice.id);
    if (choice.kind === 'ultimate') battle.queueUltimate(choice.actor, choice.skill, window.id);
    else battle.submit(window.id, choice.selected);
    state = battle.advance();
  }
}
submit(operations.choices);
const primary = projectSimulationPoints(battle);
for (const [index, group] of operations.candidateRandomChoices.entries()) {
  const { label, actor, occurrence } = group;
  assert.equal(state.window.label, label);
  assert.equal(state.window.context.actor, actor);
  assert.equal(battle.history().filter(e => e.kind === 'window' && e.label === label && e.context.actor === actor).length, occurrence);
  for (const selected of group.selections) {
    assert.equal(state.window.kind, 'decision');
    battle.submit(state.window.id, selected);
    state = battle.advance();
  }
  submit(index ? group.afterChoices : operations.afterRandomChoices);
}
assert.ok(!state.diagnostic, state.diagnostic);
const replay = battle.exportReplay();
const restored = BattleRuntime.replay(definition, JSON.parse(JSON.stringify(replay)));
assert.deepEqual(restored.history(), battle.history());
assert.deepEqual(restored.snapshot(), state);
const throughPts = operations.throughPts;
assert.equal(throughPts, Math.max(...observations.map(o => o.evidence.pts)));
const points = projectSimulationPoints(restored);
const report = compareObservations(observations, primary, [points], { primaryIsPrefix: true });
const history = battle.history();
const contacts = history.filter(e => e.label === 'attackEnded' &&
  e.detail.actor === 'firefly' && e.detail.category === 'technique');
assert.equal(contacts.length, 2);
assert.ok(contacts[0].detail.targets.includes('black-griffin'));
assert.ok(contacts[1].detail.targets.includes('sam'));
for (const contact of contacts) {
  for (const target of contact.detail.targets) {
    const hit = history.find(e => e.kind === 'damage' && e.detail.kind === 'regular' &&
      e.detail.attack === contact.detail.attack && e.detail.target === target);
    assert.equal(hit.detail.toughness.base, 60);
    assert.ok(hit.detail.toughness.implants.length);
  }
}
const death = history.find(e => e.label === 'entityDied' && e.detail.target === 'black-griffin');
assert.equal(death.detail.actor, 'dahlia');
const reward = history.find(e => e.sequence > death.sequence && e.label === 'energyChanged');
assert.equal(reward.detail.target, 'dahlia');
assert.equal(reward.detail.amount, 10);
const hits = history.filter(e => e.kind === 'damage').map(e => e.detail);
const lethal = hits.find(h => h.target === 'black-griffin' && h.hpAfter === 0);
assert.equal(lethal?.conversion, 'fugue-talent');
assert.equal(lethal.actor, 'dahlia');
assert.equal(lethal.provider, 'fugue');
for (const hit of hits.filter(h => h.kind === 'super-break')) {
  assert.ok(hit.records.every(record => record.source === hit.actor));
}
assert.equal(Math.trunc(lethal.result.damage), 31964);
assert.equal(state.status, 'victory');
assert.equal(state.cycle, 2);
const paired = hits.find(h => h.actor === 'firefly' && h.conversion === 'backup-dancer' &&
  h.target === 'sam' && h.result.conversionMultiplier === 1.4);
assert.ok(paired);
assert.deepEqual(hits.filter(h => h.attack === paired.attack && h.kind === 'super-break').map(h => h.provider),
  ['fugue', 'fugue', 'fugue', 'dahlia', 'dahlia', 'dahlia', 'harmony-trailblazer', 'harmony-trailblazer', 'firefly']);
const depletedHits = hits.filter(hit => hit.hpBefore === 0);
assert.equal(depletedHits.length, 1);
assert.ok(depletedHits[0].actor.startsWith('sting/') && depletedHits[0].target.startsWith('sting/'));
assert.equal(Math.trunc(depletedHits[0].result.damage), 104118);
const direct = compareObservations(observations, points);
const strictReadings = structuredClone(observations);
for (const item of strictReadings) for (const metric of item.observations) delete metric.comparison.integerTolerance;
const strict = compareObservations(strictReadings, points);
const differences = strict.results.filter(r => r.outcome === 'mismatched').map(r => ({
  id: r.id, expected: r.comparison.value, actual: r.actual,
}));
assert.deepEqual(report.witnesses, [1], JSON.stringify(differences));
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(replay, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({
  ruleVersion: definition.version, throughPts, inputs: replay.inputs.length, deterministic: true,
  status: state.status, wave: state.wave, cycle: state.cycle, av: state.av, differences,
  lethal: lethal.conversion, joint: report.joint, counts: report.counts, replayCounts: direct.counts, strictCounts: strict.counts,
}, null, 2));
