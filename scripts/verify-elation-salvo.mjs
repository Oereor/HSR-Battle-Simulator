import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { BattleRuntime, compareObservations, createScenarioDefinition, projectSimulationPoints } from '../dist/headless/index.js';
import { recordedOpening } from './recorded-opening.mjs';
import { digest, read, saveCheckpoint } from './search-checkpoint.mjs';

const dir = new URL('../docs/investigations/scenario-e/video-verification/', import.meta.url);
const load = name => read(new URL(name + '.json', dir));
const { values: args } = parseArgs({ options: {
  parent: { type: 'string', default: 'search-968-continuation' },
  output: { type: 'string', default: 'search-continuation' }, write: { type: 'boolean' },
} });
const parent = await load(args.parent);
const opening = await load('opening');
const def = createScenarioDefinition('elation-moc', { opening: recordedOpening(opening) });
const battle = BattleRuntime.replay(def, parent.replay);
const wolf = opening.party[0];
const rows = (await load('observations')).filter(r => r.frame > 968 && r.frame <= 1624);
const frames = await load('frame-index');
const video = await load('video-metadata');
const boxes = (await load('random'))[2];
const targetFile = fileURLToPath(new URL(args.output + '.json', dir));
const supreme = (await load('human-review')).find(r => r.id === 'Q-E005');
for (const [frame, pts] of supreme.samples) assert.equal(frames[frame + 4], pts);
const key = digest([parent.key, supreme, rows, boxes, video.sha256, await readFile(import.meta.filename, 'utf8')]);
const pending = [];
let cursor = parent.replay.inputs.length;
function choose(id) {
  const w = battle.advance().window;
  if (w.kind === 'decision') {
    for (const o of w.options) if (o.id !== id) pending.push({ before: cursor, select: o.id });
  }
  battle.submit(w.id, id);
  cursor++;
}
function ultimate(actor) {
  battle.queueUltimate(actor, 'ultimate', battle.advance().window.id);
  cursor++;
  choose('continue');
}
ultimate(wolf);
choose(wolf);
ultimate('aeon-aha');
for (let i = 0; i < 5; i++) choose(i === 0 ? 'celestial' : 'reveler');
ultimate('pearl');
choose(wolf);
choose('enhancedBasic');
let shots = 0;
let opened = 0;
let prefix;
let prefixFrontier;
while (battle.advance().window.kind === 'decision') {
  const w = battle.snapshot().window;
  if (w.label.startsWith('狼尊时刻 ')) {
    shots++;
    choose(shots <= 52 || shots === 68 ? 'celestial' : 'reveler');
  } else if (w.label === '头号补给盲盒') {
    // Runtime resolves single-target draws without an input window.
    const fired = battle.history().filter(e => e.kind === 'damage' && e.context.skill === 'enhancedBasic'
      && e.label === '奖励关：「狼尊时刻」').length;
    assert.equal(fired, [34, 68, 100][opened]);
    choose(['2', '1', '2'][opened++]);
  } else {
    assert(w.options.some(o => o.id === 'yes'), w.label);
    choose('yes');
  }
  if (opened === 2 && !prefix) {
    battle.advance();
    prefix = battle.exportReplay();
    prefixFrontier = pending.length;
  }
}
assert.equal(shots, 68);
assert.equal(opened, 3);
const rightHp = battle.snapshot().entities.find(e => e.definition.id === 'reveler').hp;
assert(rightHp > 0);
choose('enhancedBasic');
let second = 0;
while (battle.advance().window.label !== '头号补给盲盒') {
  const w = battle.snapshot().window;
  assert(w.kind === 'decision' && second < 34);
  if (!w.label.startsWith('狼尊时刻 ')) choose('yes');
  else {
    second++;
    choose([1, 2, 5].includes(second) ? 'reveler' : 'celestial/0');
  }
}
assert.equal(second, 34);
const replay = battle.exportReplay();
const restored = BattleRuntime.replay(def, replay);
assert.equal(digest(restored.history()), digest(battle.history()));
const points = projectSimulationPoints(restored);
const action = (actor, skill) => ({ boundary: 'actionCompleted', actor, skill });
const shot = { actor: wolf, skill: 'enhancedBasic' };
const hit = occurrence => ({ boundary: 'hit', ...shot, occurrence });
const anchors = new Map([[1060, action(wolf, 'ultimate')], [1260, action('aeon-aha', 'ultimate')],
  [1388, { ...shot, boundary: 'inputOpened', label: '狼尊时刻 1', occurrence: 1 }],
  [1416, hit(34)], [1432, hit(36)], [1448, hit(70)], [1464, hit(72)], [1480, hit(104)],
  [1496, hit(106)], [1544, action(wolf, 'enhancedBasic')], [1556, hit(108)],
  [1588, { boundary: 'inputOpened', actor: wolf, windowKind: 'skill', occurrence: 2 }],
  ...[4, 19, 24, 28, 34].map((n, i) => [[1600, 1612, 1616, 1620, 1624][i], hit(108 + n)])]);
const damage = restored.history().filter(e => e.kind === 'damage' && e.context.skill === shot.skill);
const deaths = damage.flatMap(({detail: t}, i) => t.hpBefore > 0 && t.hpAfter === 0 ? [[i+1,t.target]] : []);
// Test the inferred victim order separately from the observed Supreme windows.
assert.deepEqual(deaths.map(d => d[1]), ['celestial', 'reveler']);
assert(deaths[0][0] > 36 && deaths[0][0] <= 70 && deaths[1][0] > 108 && deaths[1][0] <= 142);
assert(damage.slice(deaths[0][0],108).every(e => e.detail.target === 'reveler'));
assert.deepEqual(damage.slice(0,108).filter(e => e.label === '头号补给盲盒').map(e => e.detail.target),
  ['celestial', 'reveler', 'reveler', 'reveler']);
const direct = damage[105];
assert.equal(direct.detail.kind, 'break');
assert.equal(direct.detail.result.element, 'imaginary');
const checks = rows.map(({ frame, pts, screen, value }) => {
  assert.equal(pts, frames[frame + 4]);
  const score = screen === '银狼隐藏分';
  const broken = screen === '虚数击破伤害' || screen === '暴击跳字';
  const metric = score ? 'counter:hidden-score' : broken ? 'hitDamage'
    : frame === 1260 || frame === 1544 ? 'actionDamage' : 'actionDamageToDate';
  const anchor = anchors.get(frame);
  assert(anchor);
  return { id: frame + '/' + metric, anchor: { wave: 1, ...anchor }, evidence: { video: video.video, pts },
    observations: [{ metric, entity: score ? wolf : broken ? 'reveler' : undefined,
      comparison: score ? { kind: 'exact', value } : { kind: 'display', value, format: 'integerTruncated' } }] };
});
const report = compareObservations(checks, points);
const verified = compareObservations(checks.filter(c => c.evidence.pts <= frames[1468]),
  projectSimulationPoints(BattleRuntime.replay(def, prefix)));
assert.deepEqual(verified.results.filter(r => r.outcome !== 'matched'), []);
const results = report.results.map(r => [r.id, r.comparison.value, r.actual, r.outcome]);
const result = { key, parent: parent.key, completeWitness: false, exhaustive: false, through: 1464,
  verified: verified.counts, prefix, prefixFrontier, pending, diagnosticSuffix: replay.inputs.slice(prefix.inputs.length).map(x => x.selected),
  deaths, rightHp, breakTarget: direct.detail.target, results };
if (args.write) await saveCheckpoint(targetFile, result);
else assert.equal(digest(await read(targetFile)), digest(result));
console.log({ key, pending: pending.length, inputs: prefix.inputs.length, results });
