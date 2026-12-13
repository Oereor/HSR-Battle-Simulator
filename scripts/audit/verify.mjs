// Run after pnpm build:headless. All observations here are synthetic.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { BattleRuntime, compareObservations, projectSimulationPoints, createScenarioDefinition } from '../../dist/headless/index.js';

const scene = createScenarioDefinition('remembrance-moc');
function opening(target) {
  const battle = new BattleRuntime(scene, { mode: 'observed', seed: 1 });
  for (const selected of ['natural:7', target, 'unicorn']) {
    const { window } = battle.advance();
    battle.submit(window.id, selected);
  }
  return battle;
}
const main = opening('griffin');
const alternative = opening('unicorn');
const replay = main.exportReplay();
assert.deepEqual(BattleRuntime.replay(scene, replay).snapshot(), main.snapshot());
const mutations = {
  schema: r => r.schema++,
  scenario: r => r.scenario += 'other',
  version: r => r.version += 'old',
  mode: r => r.mode = 'unsupported',
  seed: r => r.seed = -1,
  budget: r => r.budget = 0,
  random: r => r.inputs[1].selected = 'missing',
  target: r => r.inputs[2].selected = 'missing',
  duplicate: r => r.inputs.splice(1, 0, r.inputs[0]),
  stale: r => r.inputs[2].window.id = r.inputs[1].window.id,
  actor: r => r.inputs[1].context.actor = 'missing',
  options: r => r.inputs[1].window.options.reverse(),
  terminal: r => r.endTrace++,
};
for (const [key, mutate] of Object.entries(mutations)) {
  const copy = structuredClone(replay);
  mutate(copy);
  assert.throws(() => BattleRuntime.replay(scene, copy), Error, key);
}
console.log('Rejected', Object.keys(mutations));
for (const key of ['mode', 'seed', 'budget']) {
  const copy = structuredClone(replay);
  delete copy[key];
  try {
    console.log('defaulted', key, BattleRuntime.replay(scene, copy).exportReplay()[key]);
  } catch (error) {
    console.log('rejected missing', key, error.message);
  }
}
const changed = { ...scene, points: scene.points - 1 };
const other = BattleRuntime.replay(changed, replay);
console.log('initial SP changed with same version', main.snapshot().points, other.snapshot().points);
const primary = projectSimulationPoints(main);
const secondary = projectSimulationPoints(alternative);
const anchor = { wave: 1, boundary: 'turnEnded', actor: 'evernight:evey:1' };
const hp = (entity, value) => ({ metric: 'hp', entity, comparison: { kind: 'display', format: 'integerTruncated', value } });
const observations = [hp('unicorn', 3584163), hp('griffin', 4038068)];
for (const metrics of [observations, observations.toReversed()]) {
  const fixture = [{ id: 'impossible-pair', evidence: { video: 'synthetic', pts: 1 }, anchor, observations: metrics }];
  const compare = (p, others = []) => compareObservations(fixture, p, others);
  for (const p of [primary, secondary]) assert.equal(compare(p).counts.mismatched, 1);
  console.log('joint comparison', compare(primary, [secondary]).results.map(r => [r.entity, r.outcome, r.actual]));
}
for (const id of ['archer', 'remembrance']) {
  const data = JSON.parse(await readFile(new URL('../../scenarios/' + id + '-moc/observations.json', import.meta.url)));
  const counts = {};
  for (const { id: group, observations: items } of data) {
    for (const { metric, comparison, entity } of items) {
      const key = comparison.format ?? comparison.kind;
      counts[key] = (counts[key] ?? 0) + 1;
      if (process.argv.includes('--detail')) console.log(group, entity ?? '-', metric, JSON.stringify(comparison));
    }
  }
  console.log(id, counts);
}
if (process.argv.includes('--candidate')) {
  const file = new URL('../../.video-evidence/remembrance-v25-candidate.json', import.meta.url);
  const candidate = JSON.parse(await readFile(file));
  const battle = BattleRuntime.replay(createScenarioDefinition('remembrance-moc', { enemySteering: true }), candidate);
  const data = JSON.parse(await readFile(new URL('../../scenarios/remembrance-moc/observations.json', import.meta.url)));
  const report = compareObservations(data, projectSimulationPoints(battle));
  for (const row of report.results.filter(r => r.comparison.kind === 'range')) {
    const { min, max } = row.comparison;
    console.log(row.id, row.metric, min, row.actual, max);
  }
}
