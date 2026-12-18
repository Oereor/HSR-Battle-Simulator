import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { BattleRuntime, createScenarioDefinition } from '../dist/headless/index.js';
import { recordedOpening } from './recorded-opening.mjs';
import { digest, read, saveCheckpoint } from './search-checkpoint.mjs';

// Boundary discovery only. Searching cumulative values does not establish video alignment.
const dir = new URL('../docs/investigations/scenario-e/video-verification/', import.meta.url);
const load = name => read(new URL(name + '.json', dir));
const parent = await load('search-accepted-prefix');
const observations = await load('continuation-observations');
const opening = await load('opening');
const definition = createScenarioDefinition('elation-moc', { opening: recordedOpening(opening) });
const results = [];
for (const first of ['1', '2', '3']) for (const second of ['1', '2', '3']) {
  const battle = BattleRuntime.replay(definition, parent.replay);
  const before = battle.history().length;
  battle.submit(battle.advance().window.id, 'enhancedBasic');
  let boxes = 0;
  const selections = [];
  for (let n = 0; n < 100; n++) {
    const window = battle.advance().window;
    if (window?.kind !== 'decision') break;
    // Fixed legal candidate allocation, independently recorded as a hypothesis.
    const id = window.label === '头号补给盲盒' ? [first, second][boxes++] : window.options[0].id;
    assert(id);
    selections.push(id);
    battle.submit(window.id, id);
  }
  assert.equal(boxes, 2);
  const history = battle.history();
  const hits = history.slice(before).filter(e => e.kind === 'damage' && e.context.skill === 'enhancedBasic');
  let total = 0;
  const totals = hits.map((e, i) => ({ hit: i + 1, label: e.label, target: e.detail.target,
    value: Math.trunc(total += e.detail.result.damage) }));
  const readings = observations.filter(row => row.screen === '右上总伤害').map(row => ({ frame: row.frame, observed: row.value,
    candidateBoundaries: totals.filter(point => point.value === row.value) }));
  const replay = battle.exportReplay();
  assert.equal(digest(BattleRuntime.replay(definition, replay).history()), digest(history));
  results.push({ boxes: [first, second], allocation: 'first legal target at every shot', selections, totals, readings,
    trace: digest(history), completeWitness: false });
}
const result = { key: digest([parent.key, observations, await readFile(import.meta.filename, 'utf8')]), parent: parent.key,
  status: 'boundaryDiscoveryOnly', completeWitness: false, acceptedThrough: parent.through,
  pending: 'Calibrate shot allocation, weakness breaks and stable video boundaries. Value coincidences do not advance acceptance.', results };
const path = fileURLToPath(new URL('search-resumed-diagnostic.json', dir));
if (process.argv.includes('--write')) await saveCheckpoint(path, result);
else assert.equal(digest(await read(path)), digest(result));
console.log(results.map(row => ({ boxes: row.boxes, readings: row.readings.map(r => [r.frame, r.candidateBoundaries.map(b => b.hit)]) })));
