import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { BattleRuntime, compareObservations, createScenarioDefinition, projectSimulationPoints } from '../dist/headless/index.js';
import { recordedOpening } from './recorded-opening.mjs';
import { digest, read, saveCheckpoint } from './search-checkpoint.mjs';

// Q-E009 authorizes only the two previously reported one-point cumulative differences.
const dir = new URL('../docs/investigations/scenario-e/video-verification/', import.meta.url);
const load = name => read(new URL(name + '.json', dir));
const parent = await load('search-second-continuation');
const first = await load('search-continuation');
const early = await load('search-968-continuation');
const review = await load('human-review');
const acceptance = review.find(row => row.id === 'Q-E009');
const order = review.find(row => row.id === 'Q-E010');
assert.deepEqual(acceptance.acceptance.frames, [1480, 1544]);
assert.equal(acceptance.acceptance.integerTolerance, 1);
const opening = await load('opening');
const original = await load('observations');
const followup = await load('followup-observations');
const video = await load('video-metadata');
const frames = await load('frame-index');
const definition = createScenarioDefinition('elation-moc', { opening: recordedOpening(opening) });
const battle = BattleRuntime.replay(definition, parent.replay);
assert.equal(digest(parent.replay.inputs.slice(0, early.replay.inputs.length)), digest(early.replay.inputs));
assert.equal(early.counts.matched, 57);
const secondState = battle.snapshot();
const toughness = ['celestial/0', 'celestial/1'].map(id => {
  const e = secondState.entities.find(e => e.definition.id === id);
  assert(e && e.hp > 0 && e.toughness > 0);
  return { id, hp: e.hp, toughness: e.toughness, maxToughness: e.definition.toughness };
});
battle.submit(battle.advance().window.id, 'enhancedBasic');
const thirdStart = battle.exportReplay().inputs.length;
// One legal allocation. The two same-status targets need not have unique projectile assignments.
for (let n = 1; n <= 34; n++) battle.submit(battle.advance().window.id, n <= 15 ? 'celestial/0' : 'celestial/1');
assert.equal(battle.advance().window.label, '头号补给盲盒');
battle.submit(battle.snapshot().window.id, '2');
const state = battle.advance();
assert.equal(state.window.kind, 'skill');
const wolf = state.entities.find(e => e.definition.id === opening.party[0]);
assert.equal(wolf.counters['salvo-fired'], 34);
assert.equal(wolf.counters['salvo-boxes-left'], 2);
assert.equal(wolf.counters['salvo-resume'], 1);
assert(['celestial/0', 'celestial/1'].every(id => state.entities.find(e => e.definition.id === id).hp === 0));
const history = battle.history();
const damages = history.filter(e => e.kind === 'damage' && e.context.skill === 'enhancedBasic');
const third = damages.at(-1).context.action;
const thirdHits = damages.filter(e => e.context.action === third);
assert.equal(thirdHits.length, 36);
assert(thirdHits.slice(-2).every(e => e.label === '头号补给盲盒' && e.detail.hpAfter === 0));
const completed = history.find(e => e.kind === 'event' && e.label === 'actionCompleted' && e.detail.action === third);
const spawned = history.find(e => e.kind === 'event' && e.label === 'entitySpawned' && e.sequence > thirdHits.at(-1).sequence);
assert(completed.sequence < spawned.sequence);
const resource = (key, value) => history.find(e => e.kind === 'event' && e.label === 'resourceChanged'
  && e.sequence > completed.sequence && e.detail.resource?.key === key && e.detail.resource.after === value);
const firstSplit = resource('moc/30149/punchline', 91);
const score206 = resource('hidden-score', 206);
const secondSplit = resource('moc/30149/punchline', 96);
assert(firstSplit && score206 && secondSplit && firstSplit.sequence < score206.sequence && score206.sequence < secondSplit.sequence);
assert.equal(state.points, 7);
const replay = battle.exportReplay();
assert.equal(digest(BattleRuntime.replay(definition, replay).history()), digest(history));
const action = (actor, skill) => ({ boundary: 'actionCompleted', actor, skill });
const shot = { actor: opening.party[0], skill: 'enhancedBasic' };
const hit = occurrence => ({ boundary: 'hit', ...shot, occurrence });
const anchors = new Map([[1060, action(shot.actor, 'ultimate')], [1260, action('aeon-aha', 'ultimate')],
  [1388, { ...shot, boundary: 'inputOpened', label: '狼尊时刻 1', occurrence: 1 }],
  [1416, hit(34)], [1432, hit(36)], [1448, hit(70)], [1464, hit(72)], [1480, hit(104)],
  [1496, hit(106)], [1544, { ...action(shot.actor, 'enhancedBasic'), occurrence: 1 }], [1556, hit(108)],
  [1588, { boundary: 'inputOpened', actor: shot.actor, windowKind: 'skill', occurrence: 2 }],
  ...[4, 19, 24, 28, 34].map((n, i) => [[1600, 1612, 1616, 1620, 1624][i], hit(108 + n)])]);
const checks = original.filter(row => anchors.has(row.frame)).map(row => {
  assert.equal(row.pts, frames[row.frame + 4]);
  const score = row.screen === '银狼隐藏分';
  const single = ['虚数击破伤害', '暴击跳字'].includes(row.screen);
  const metric = score ? 'counter:hidden-score' : single ? 'hitDamage'
    : [1260, 1544].includes(row.frame) ? 'actionDamage' : 'actionDamageToDate';
  const tolerance = acceptance.acceptance.frames.includes(row.frame) && row.screen === '右上总伤害';
  return { id: String(row.frame) + '/' + metric, evidence: { video: video.video, pts: row.pts }, anchor: { wave: 1, ...anchors.get(row.frame) },
    observations: [{ metric, entity: score ? shot.actor : single ? 'reveler' : undefined,
      comparison: score ? { kind: 'exact', value: row.value } : { kind: 'display', value: row.value, format: 'integerTruncated',
        ...(tolerance ? { integerTolerance: 1 } : {}) } }] };
});
for (const result of parent.results) {
  const row = followup.find(row => String(row.frame) === result[0] && ['右上总伤害', '真伤跳字'].includes(row.screen));
  const completed = row.frame === 1760;
  const counts = { 1644: 37, 1647: 38, 1648: 37, 1660: 71, 1676: 73, 1696: 105, 1712: 108 };
  checks.push({ id: String(row.frame), evidence: { video: video.video, pts: row.pts },
    anchor: { wave: 1, ...shot, boundary: completed ? 'actionCompleted' : 'hit', occurrence: completed ? 2 : 108 + counts[row.frame] },
    observations: [{ metric: completed ? 'actionDamage' : row.screen === '真伤跳字' ? 'hitDamage' : 'actionDamageToDate',
      entity: row.screen === '真伤跳字' ? 'celestial/1' : undefined,
      comparison: { kind: 'display', value: row.value, format: 'integerTruncated' } }] });
}
const secondHitCount = damages.filter(e => e.context.action === damages[108].context.action).length;
for (const [frame, count] of [[1808, 34], [1820, 36]]) {
  const row = followup.find(row => row.frame === frame && row.screen === '右上总伤害');
  checks.push({ id: String(frame), evidence: { video: video.video, pts: row.pts },
    anchor: { wave: 1, ...hit(108 + secondHitCount + count) },
    observations: [{ metric: 'actionDamageToDate', comparison: { kind: 'display', value: row.value, format: 'integerTruncated' } }] });
}
const report = compareObservations(checks, projectSimulationPoints(battle));
assert.deepEqual(report.results.filter(r => r.outcome !== 'matched'), []);
const result = { key: digest([parent.key, first.key, acceptance, order, original, followup, await readFile(import.meta.filename, 'utf8')]),
  parent: parent.key, completeWitness: false, status: 'maintainerAcceptedPrefix', through: 1820, pts: frames[1824],
  zeroToleranceThrough: 1464, zeroToleranceDifferences: first.results.filter(r => r[3] === 'mismatched'),
  acceptedTolerance: acceptance.acceptance, earlierMatched: early.counts.matched, counts: report.counts,
  results: report.results.map(r => [r.id, r.comparison, r.actual, r.outcome]), toughness,
  resource1864CandidateBoundary: { firstSplit: firstSplit.sequence, score206: score206.sequence, secondSplit: secondSplit.sequence,
    note: '91/206/7 occurs between the two deathrattles. It is not the final post-split state.' },
  thirdCandidate: { before: thirdStart, first15: 'celestial/0', remaining19: 'celestial/1', box: '2' }, replay };
const path = fileURLToPath(new URL('search-accepted-prefix.json', dir));
if (process.argv.includes('--write')) await saveCheckpoint(path, result);
else assert.equal(digest(await read(path)), digest(result));
console.log({ key: result.key, through: result.through, inputs: replay.inputs.length, comparisons: report.counts,
  earlierMatched: result.earlierMatched, completeWitness: false });
