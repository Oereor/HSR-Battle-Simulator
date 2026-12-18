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
  parent: { type: 'string', default: 'search-box-continuation' },
  output: { type: 'string', default: 'search-968-continuation' }, write: { type: 'boolean' },
} });
const parent = await load(args.parent);
const opening = await load('opening');
const definition = createScenarioDefinition('elation-moc', { opening: recordedOpening(opening) });
const video = await load('video-metadata');
const pts = await load('frame-index');
const observations = (await load('observations')).filter(r => r.frame <= 968);
const [beans, gifts] = await load('random');
const wolf = opening.party[0];
const envoy = (await load('human-review')).find(r => r.id === 'Q-E001');
const candidate = await load('trial-844');
const checks = [];
const pool = 'fieldResource:moc/30149/punchline';
function add(frame, anchor, metric, value, entity, format) {
  const comparison = format ? { kind: 'display', format, value } : { kind: 'exact', value };
  checks.push({ id: [frame, metric, entity, checks.length].join('/'),
    evidence: { video: video.video, pts: pts[frame < 839 ? frame : frame + 4] },
    anchor: { wave: 1, ...anchor }, observations: [{ metric, entity, comparison }] });
}
const action = (actor, skill) => ({ boundary: 'actionCompleted', actor, skill, occurrence: 1 });
const input = actor => ({ boundary: 'inputOpened', actor, windowKind: 'skill', occurrence: 1 });
const trap = occurrence => ({ boundary: 'inputOpened', actor: 'sparxie', skill: 'skill', windowKind: 'target', occurrence });
const entities = { 银狼: wolf, 火花: 'sparxie', 真珠: 'pearl', '星神★阿哈': 'aeon-aha',
  中立阿哈: 'aha', 乐变化天人: 'celestial', 右敌: 'reveler' };
const count = observations.find(r => r.screen === '互动计数').value;
assert.equal(count, gifts.samples.length);
const anchors = new Map([[436, action(wolf, 'technique')], [652, input('sparxie')], [816, trap(count)],
  [844, action('sparxie', 'skill')], [868, input('aeon-aha')], [884, action('aeon-aha', 'skill')],
  [968, action('aeon-aha', 'envoy-attack')]]);
for (const { frame, screen, value, pts: time, confidence } of observations) {
  assert.equal(confidence, 'observed');
  assert.equal(time, pts[frame < 839 ? frame : frame + 4]);
  const anchor = anchors.get(frame);
  assert(anchor);
  const stat = screen.match(/^(.+)(当前生命|行动值)$/u);
  if (stat) {
    const hp = stat[2] === '当前生命';
    assert(entities[stat[1]]);
    add(frame, anchor, hp ? 'hp' : 'remainingAV', value, entities[stat[1]], hp ? 'integerTruncated' : 'integerCeiling');
  } else if (screen === '右上总伤害') add(frame, anchor, 'actionDamage', value, undefined, 'integerTruncated');
  else if (screen === '互动计数') continue; // Checked against the number of target windows below.
  else if (screen === '敌方面板') continue; // UI focus is not a combat target.
  else {
    const [metric, entity] = ({ 共享笑点: [pool], 战技点: ['skillPoints'], 银狼隐藏分: ['counter:hidden-score', wolf],
      '星神★阿哈愿力': ['counter:wish', 'aeon-aha'], 火花爆点: ['counter:sparxie/explosion', 'sparxie'] })[screen];
    add(frame, anchor, metric, value, entity);
  }
}
for (const [index, target] of ['celestial', 'reveler'].entries()) {
  add(beans.frame, { boundary: 'hit', actor: wolf, skill: 'technique', target },
    'hitDamage', beans.criticalDisplays[index], target, 'integerTruncated');
}
for (const [i, [frame, punchline, points]] of gifts.samples.entries()) {
  add(frame, trap(i + 1), pool, punchline);
  add(frame, trap(i + 1), 'skillPoints', points);
}
const branch = parent.matches.find(m => m.choices.every((v, i) => candidate.choices[i] === v));
assert(branch);
const battle = BattleRuntime.replay(definition, branch.replay);
const pending = [];
let draws = 0;
function choose(id) {
  const w = battle.advance().window;
  const gift = w.label === '互动陷阱·红红火火';
  if (gift) assert.equal(id, gifts.grand.includes(draws + 1) ? 'yes' : 'no');
  if (w.kind === 'target' && w.actor === 'sparxie') {
    draws++;
    assert.equal(id, draws < count ? 'continue' : 'celestial');
  }
  if (w.kind === 'decision' && !gift) {
    for (const option of w.options) if (option.id !== id) pending.push({ before: cursor, select: option.id });
  }
  battle.submit(w.id, id);
  cursor++;
}
let cursor = branch.choices.length;
// Explore a saved alternative with more of the preceding fire bounces on the right.
for (const id of candidate.choices.slice(cursor)) {
  const alternate = (cursor >= 6 && cursor <= 16) || (cursor >= 81 && cursor <= 93);
  // Saved non-critical alternatives for the opening fire bounces, not observed inputs.
  const normal = cursor >= 7 && cursor <= 19 && cursor % 2 === 1;
  choose(normal ? 'no' : alternate && id === 'celestial' ? 'reveler' : id);
}
assert.equal(draws, count);
for (const id of ['continue', 'continue', envoy.action, envoy.target, 'continue', 'yes', 'yes']) choose(id);
const end = battle.advance();
assert.equal(end.window.kind, 'postAction');
assert.equal(end.window.actor, envoy.actor);
const replay = battle.exportReplay();
const restored = BattleRuntime.replay(definition, replay);
assert.equal(digest(restored.history()), digest(battle.history()));
const report = compareObservations(checks, projectSimulationPoints(restored));
assert.deepEqual(report.results.filter(r => r.outcome !== 'matched'), []);
assert.deepEqual(report.witnesses, [0]);
const key = digest([parent.key, checks, candidate, envoy, gifts, video.sha256, await readFile(import.meta.filename, 'utf8')]);
const result = { key, parent: parent.key, through: 968, completeWitness: false, exhaustive: false,
  otherRoots: parent.matches.filter(m => m !== branch).map(m => m.choices), pending,
  counts: report.counts, readings: report.results.map(r => [r.id, r.actual]), replay };
const path = fileURLToPath(new URL(args.output + '.json', dir));
if (args.write) await saveCheckpoint(path, result);
else assert.equal(digest(await read(path)), digest(result), 'Changed candidate or evidence');
console.log({ key, draws, inputs: cursor, counts: report.counts, pending: pending.length });
