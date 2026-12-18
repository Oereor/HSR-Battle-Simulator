import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { BattleRuntime, compareObservations, createScenarioDefinition, projectSimulationPoints } from '../dist/headless/index.js';
import { recordedOpening } from './recorded-opening.mjs';
import { digest, read, saveCheckpoint } from './search-checkpoint.mjs';

const dir = new URL('../docs/investigations/scenario-e/video-verification/', import.meta.url);
const load = name => read(new URL(name + '.json', dir));
const { values: args } = parseArgs({ options: { parent: { type: 'string', default: 'search-continuation' },
  output: { type: 'string', default: 'search-second-continuation' }, write: { type: 'boolean' } } });
const parent = await load(args.parent);
const opening = await load('opening');
const evidence = await load('followup-observations');
const confirmation = (await load('human-review')).find(row => row.id === 'Q-E008');
assert.deepEqual(confirmation.boxes, ['1', '3', '1']);
assert.deepEqual(confirmation.survivors, ['celestial/0', 'celestial/1']);
const video = await load('video-metadata');
const frames = await load('frame-index');
const definition = createScenarioDefinition('elation-moc', { opening: recordedOpening(opening) });
const battle = BattleRuntime.replay(definition, parent.prefix);
for (const selected of parent.diagnosticSuffix) battle.submit(battle.advance().window.id, selected);
const pending = [];
const excludedByBoxEvidence = [];
let boxes = 0;
let shots = 34;
while (battle.advance().window?.kind === 'decision') {
  const window = battle.snapshot().window;
  let selected;
  if (window.label === '头号补给盲盒') selected = confirmation.boxes[boxes++];
  else {
    assert(window.label.startsWith('狼尊时刻 '));
    selected = ++shots <= 68 ? 'celestial/1' : 'celestial/0';
  }
  assert(window.options.some(o => o.id === selected));
  const before = battle.exportReplay().inputs.length;
  for (const option of window.options) if (option.id !== selected) {
    const alternative = { before, select: option.id };
    if (window.label === '头号补给盲盒') excludedByBoxEvidence.push(alternative);
    else pending.push(alternative);
  }
  battle.submit(window.id, selected);
}
assert.equal(shots, 100);
assert.equal(boxes, 3);
const replay = battle.exportReplay();
assert.equal(digest(BattleRuntime.replay(definition, replay).history()), digest(battle.history()));
const wolf = opening.party[0];
// The first 108 hit events belong to the first salvo. These are diagnostic anchors.
const boundaries = new Map([[1644, 37], [1647, 38], [1648, 37], [1660, 71], [1676, 73], [1696, 105], [1712, 108], [1760, null]]);
const checks = evidence.filter(row => boundaries.has(row.frame) && ['右上总伤害', '真伤跳字'].includes(row.screen))
  .map(({ frame, pts, screen, value }) => {
    assert.equal(pts, frames[frame + 4]);
    const last = frame === 1760;
    return { id: String(frame), evidence: { video: video.video, pts },
      anchor: { wave: 1, actor: wolf, skill: 'enhancedBasic',
        boundary: last ? 'actionCompleted' : 'hit', occurrence: last ? 2 : 108 + boundaries.get(frame) },
      observations: [{ metric: last ? 'actionDamage' : screen === '真伤跳字' ? 'hitDamage' : 'actionDamageToDate',
        entity: screen === '真伤跳字' ? 'celestial/1' : undefined,
        comparison: { kind: 'display', value, format: 'integerTruncated' } }] };
  });
const report = compareObservations(checks, projectSimulationPoints(battle));
const state = battle.snapshot();
const resources = evidence.filter(row => row.frame === 1776).map(row => {
  const actual = row.screen === '共享笑点' ? state.fieldResources['moc/30149/punchline']
    : row.screen === '战技点' ? state.points : state.entities.find(e => e.definition.id === wolf).counters['hidden-score'];
  assert.equal(actual, row.value);
  return { ...row, actual };
});
const results = report.results.map(r => [r.id, r.comparison.value, r.actual, r.outcome]);
assert.deepEqual(report.results.filter(r => r.outcome !== 'matched').map(r => r.id), []);
// Q-E008 independently confirms both celestial enemies survive the terminal hit.
const survivors = confirmation.survivors.map(id => {
  const entity = state.entities.find(e => e.definition.id === id);
  assert(entity && entity.hp > 0);
  return { id, hp: entity.hp };
});
const result = {
  key: digest([parent.key, evidence, confirmation, video.sha256, await readFile(import.meta.filename, 'utf8')]),
  parent: parent.key, completeWitness: false, status: 'diagnosticSuffix', exhaustive: false,
  strictThrough: parent.through, diagnosticThrough: 1776, results, resources, survivors,
  // Box kinds are maintainer-confirmed in Q-E008. Projectile targets remain candidate choices.
  boxes: confirmation.boxes, boxEvidence: confirmation.id, excludedByBoxEvidence, pending, replay,
};
const output = new URL(args.output + '.json', dir);
if (args.write) await saveCheckpoint(fileURLToPath(output), result);
else assert.equal(digest(await read(output)), digest(result));
console.log({ key: result.key, inputs: replay.inputs.length, pending: pending.length, results, completeWitness: false });
