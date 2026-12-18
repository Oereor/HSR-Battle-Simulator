import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { BattleRuntime, compareObservations, createScenarioDefinition, projectSimulationPoints } from '../dist/headless/index.js';
import { recordedOpening } from './recorded-opening.mjs';
import { digest, read, saveCheckpoint } from './search-checkpoint.mjs';

const dir = new URL('../docs/investigations/scenario-e/video-verification/', import.meta.url);
const load = name => read(new URL(name + '.json', dir));
const parent = await load('search-accepted-prefix');
const opening = await load('opening');
const observations = await load('continuation-observations');
const metadata = await load('video-metadata');
const definition = createScenarioDefinition('elation-moc', { opening: recordedOpening(opening) });
const battle = BattleRuntime.replay(definition, parent.replay);
const previousHits = battle.history().filter(e => e.kind === 'damage' && e.context.skill === 'enhancedBasic').length;
const before = battle.history().length;
battle.submit(battle.advance().window.id, 'enhancedBasic');
let boxes = 0;
let shots = 0;
for (let n = 0; n < 100; n++) {
  const window = battle.advance().window;
  if (window?.kind !== 'decision') break;
  const box = window.label === '头号补给盲盒';
  const id = box ? ['1', '3'][boxes++] : window.options[0].id;
  if (!box) shots++;
  assert(id);
  battle.submit(window.id, id);
}
assert.equal(shots, 66);
assert.equal(boxes, 2);
const hits = battle.history().slice(before).filter(e => e.kind === 'damage' && e.context.skill === 'enhancedBasic');
assert.equal(hits.length, 79);
const shot = { wave: 1, actor: opening.party[0], skill: 'enhancedBasic' };
const checks = [[1920, 9], [1940, 33], [1984, 71], [2016, 75], [2048, 79]].map(([frame, hit]) => {
  const row = observations.find(row => row.frame === frame && row.screen === '右上总伤害');
  return { id: String(frame), evidence: { video: metadata.video, pts: row.pts },
    anchor: { ...shot, boundary: 'hit', occurrence: previousHits + hit },
    observations: [{ metric: 'actionDamageToDate', comparison: { kind: 'display', value: row.value, format: 'integerTruncated' } }] };
});
const report = compareObservations(checks, projectSimulationPoints(battle));
assert.deepEqual(report.results.filter(row => row.outcome !== 'matched'), []);
const state = battle.snapshot();
const wolf = state.entities.find(e => e.definition.id === opening.party[0]);
assert.equal(wolf.counters['salvo-fired'], 100);
assert.equal(wolf.counters['salvo-resume'], 0);
const replay = battle.exportReplay();
assert.equal(digest(BattleRuntime.replay(definition, replay).history()), digest(battle.history()));
const result = { key: digest([parent.key, observations, await readFile(import.meta.filename, 'utf8')]), parent: parent.key,
  completeWitness: false, status: 'maintainerAcceptedPrefix', through: 2048, pts: 7613550,
  acceptedTolerance: parent.acceptedTolerance, zeroToleranceThrough: parent.zeroToleranceThrough,
  earlierMatched: parent.earlierMatched + parent.counts.matched, counts: report.counts,
  allocation: 'first legal target at every remaining shot, candidate only', boxes: ['1', '3'],
  unalignedReadings: [1952], // An animation frame inside a multi-target box, not a stable boundary.
  results: report.results.map(row => [row.id, row.actual, row.outcome]), replay };
const path = fileURLToPath(new URL('search-resumed-prefix.json', dir));
if (process.argv.includes('--write')) await saveCheckpoint(path, result);
else assert.equal(digest(await read(path)), digest(result));
console.log({ through: result.through, inputs: replay.inputs.length, counts: result.counts, completeWitness: false });
