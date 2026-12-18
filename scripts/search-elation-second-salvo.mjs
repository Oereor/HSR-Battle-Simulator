import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { BattleRuntime, compareObservations, createScenarioDefinition, projectSimulationPoints } from '../dist/headless/index.js';
import { recordedOpening } from './recorded-opening.mjs';
import { digest, read, saveCheckpoint } from './search-checkpoint.mjs';

// A bounded neighborhood of the saved diagnostic suffix. This never advances the strict prefix.
const dir = new URL('../docs/investigations/scenario-e/video-verification/', import.meta.url);
const load = name => read(new URL(name + '.json', dir));
const { values: args } = parseArgs({ options: { branches: { type: 'string', default: '0' }, write: { type: 'boolean' },
  parent: { type: 'string', default: 'search-second-continuation' }, output: { type: 'string', default: 'search-second-continuation-targets' } } });
const budget = Number(args.branches);
assert(Number.isSafeInteger(budget) && budget >= 0);
assert(args.write || budget === 0, 'Use --write to persist new search work');
const parent = await load(args.parent);
const opening = await load('opening');
const evidence = await load('followup-observations');
const video = await load('video-metadata');
const confirmation = (await load('human-review')).find(row => row.id === 'Q-E008');
const definition = createScenarioDefinition('elation-moc', { opening: recordedOpening(opening) });
const path = fileURLToPath(new URL(args.output + '.json', dir));
const key = digest([parent.key, evidence, confirmation, await readFile(import.meta.filename, 'utf8')]);
let saved;
try { saved = await read(path); } catch (error) { if (error.code !== 'ENOENT') throw error; }
if (saved) assert.equal(saved.key, key, 'Search fingerprint changed. Preserve the old checkpoint and use a new output name');
const checks = evidence.filter(row => [1644, 1647, 1648, 1660, 1676, 1696, 1712, 1760].includes(row.frame)
  && ['右上总伤害', '真伤跳字'].includes(row.screen)).map(row => {
  const completed = row.frame === 1760;
  const boundary = { 1644: 37, 1647: 38, 1648: 37, 1660: 71, 1676: 73, 1696: 105, 1712: 108 };
  return { id: String(row.frame), evidence: { video: video.video, pts: row.pts }, anchor: { wave: 1, actor: opening.party[0], skill: 'enhancedBasic',
    boundary: completed ? 'actionCompleted' : 'hit', occurrence: completed ? 2 : 108 + boundary[row.frame] },
  observations: [{ metric: completed ? 'actionDamage' : row.screen === '真伤跳字' ? 'hitDamage' : 'actionDamageToDate',
    entity: row.screen === '真伤跳字' ? 'celestial/1' : undefined,
    comparison: { kind: 'display', value: row.value, format: 'integerTruncated' } }] };
});
function evaluate(alternative) {
  const { before, select } = alternative;
  const { kind, selected, ...position } = parent.replay.inputs[before];
  assert.equal(kind, 'choice');
  assert.notEqual(select, selected);
  const prefix = { ...parent.replay, inputs: parent.replay.inputs.slice(0, before),
    end: position.tick, endTrace: position.trace, endPosition: position, endStatus: 'waiting' };
  const battle = BattleRuntime.replay(definition, prefix);
  for (let i = before; i < parent.replay.inputs.length; i++) {
    const window = battle.advance().window;
    const choice = i === before ? select : parent.replay.inputs[i].selected;
    // An illegal continuation is recorded, never replaced with another unobserved choice.
    if (!window?.options.some(option => option.id === choice)) return { ...alternative, outcome: 'illegalContinuation', at: i };
    battle.submit(window.id, choice);
  }
  battle.advance();
  const report = compareObservations(checks, projectSimulationPoints(battle));
  const state = battle.snapshot();
  const survivors = confirmation.survivors.map(id => ({ id, hp: state.entities.find(e => e.definition.id === id)?.hp ?? 0 }));
  const resources = [state.fieldResources['moc/30149/punchline'],
    state.entities.find(e => e.definition.id === opening.party[0]).counters['hidden-score'], state.points];
  const expectedResources = ['共享笑点', '银狼隐藏分', '战技点'].map(screen => evidence.find(e => e.frame === 1776 && e.screen === screen).value);
  const matched = report.results.every(r => r.outcome === 'matched') && survivors.every(e => e.hp > 0)
    && digest(resources) === digest(expectedResources);
  const replay = battle.exportReplay();
  const trace = digest(battle.history());
  assert.equal(digest(BattleRuntime.replay(definition, replay).history()), trace);
  return { ...alternative, outcome: matched ? 'diagnosticMatch' : 'rejected',
    mismatches: report.results.filter(r => r.outcome !== 'matched').map(r => [r.id, r.actual]), survivors, resources, trace };
}
const results = saved?.results ?? [];
// Read-only recovery replays every already explored alternative and checks its trace.
for (let i = 0; i < results.length; i++) assert.deepEqual(evaluate(parent.pending[i]), results[i]);
const end = Math.min(parent.pending.length, results.length + budget);
while (results.length < end) {
  results.push(evaluate(parent.pending[results.length]));
  await saveCheckpoint(path, { key, parent: parent.key, scope: 'single-target-choice changes with the remaining saved suffix fixed',
    completeWitness: false, strictThrough: parent.strictThrough, exhaustive: false,
    examined: results.length, results, pending: parent.pending.slice(results.length) });
}
console.log({ key, examined: results.length, pending: parent.pending.length - results.length,
  diagnosticMatches: results.filter(r => r.outcome === 'diagnosticMatch').length, completeWitness: false });
