import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { BattleRuntime, compareObservations, createScenarioDefinition, projectSimulationPoints } from '../dist/headless/index.js';
import { recordedOpening } from './recorded-opening.mjs';
import { digest, read, saveCheckpoint } from './search-checkpoint.mjs';

const dir = new URL('../docs/investigations/scenario-e/video-verification/', import.meta.url);
const load = name => read(new URL(name + '.json', dir));
const parent = await load('search-accepted-prefix');
const acceptance = (await load('human-review')).find(row => row.id === 'Q-E011');
assert.equal(acceptance.acceptance.perShotTargetsRequired, false);
const opening = await load('opening');
const observations = await load('continuation-observations');
const metadata = await load('video-metadata');
const definition = createScenarioDefinition('elation-moc', { opening: recordedOpening(opening) });
const battle = BattleRuntime.replay(definition, parent.replay);
const previousHits = battle.history().filter(e => e.kind === 'damage' && e.context.skill === 'enhancedBasic').length;
battle.submit(battle.advance().window.id, 'enhancedBasic');
let shots = 0;
let boxes = 0;
for (let n = 0; n < 100; n++) {
  const window = battle.advance().window;
  if (window?.kind !== 'decision') break;
  let id;
  if (window.label.startsWith('狼尊时刻 ')) id = window.options[shots++ % window.options.length].id;
  else if (window.label === '头号补给盲盒') id = ['1', '3'][boxes++];
  else id = window.options[0].id;
  assert(id);
  battle.submit(window.id, id);
}
assert.equal(shots, 66);
assert.equal(boxes, 2);
const children = ['celestial/0/0', 'celestial/0/1', 'celestial/1/0', 'celestial/1/1'];
const distribution = children.map(id => {
  const e = battle.snapshot().entities.find(e => e.definition.id === id);
  assert(e && e.hp > 0 && e.toughness > 0);
  return { id, hp: e.hp, maxHp: e.maxHp, hpRatio: e.hp / e.maxHp,
    toughness: e.toughness, maxToughness: e.definition.toughness, toughnessRatio: e.toughness / e.definition.toughness };
});
const row = observations.find(row => row.frame === 2048);
const report = compareObservations([{ id: '2048', evidence: { video: metadata.video, pts: row.pts },
  anchor: { wave: 1, boundary: 'hit', actor: opening.party[0], skill: 'enhancedBasic', occurrence: previousHits + 79 },
  observations: [{ metric: 'actionDamageToDate', comparison: { kind: 'display', value: row.value, format: 'integerTruncated' } }] }],
projectSimulationPoints(battle));
assert.equal(report.counts.matched, 1);
const salvoReplay = battle.exportReplay();
const window = battle.advance().window;
assert.equal(window.actor, 'pearl');
battle.submit(window.id, 'enhancedBasic');
let cleared;
for (let n = 0; n < 250; n++) {
  const state = battle.advance();
  const action = battle.actionHistory().find(action => action.context.actor === 'sparxie' && action.context.skill === 'elation'
    && action.firstTrace > salvoReplay.endTrace);
  if (action && battle.history().some(e => e.kind === 'event' && e.label === 'actionCompleted' && e.detail.action === action.context.action)) {
    cleared = action;
    break;
  }
  const next = state.window;
  assert(next && ['decision', 'avTie', 'postAction'].includes(next.kind), 'Unexpected window, extend only with legal observed or candidate choices');
  const selected = next.kind === 'postAction' ? 'continue' : next.options.some(o => o.id === 'yes') ? 'yes' : next.options[0].id;
  battle.submit(next.id, selected);
}
assert(cleared && cleared.context.compound);
const deaths = battle.history().filter(e => e.kind === 'event' && e.label === 'entityDied' && children.includes(e.detail.target));
assert.equal(deaths.length, 4);
assert(deaths.every(e => e.context.action === cleared.context.action && e.context.actor === 'sparxie'));
const replay = battle.exportReplay();
assert.equal(digest(BattleRuntime.replay(definition, replay).history()), digest(battle.history()));
const pearl = battle.actionHistory().find(a => a.context.actor === 'pearl' && a.context.skill === 'enhancedBasic');
const waveReadings = await load('wave-end-observations');
const result = { key: digest([parent.key, acceptance, observations, waveReadings, await readFile(import.meta.filename, 'utf8')]), parent: parent.key,
  status: 'waveOneAggregateAcceptance', completeWitness: false, acceptance: acceptance.acceptance,
  exactSalvoDamage: report.results[0].actual, displayedSalvoDamage: row.value, distribution,
  distributionAssessment: 'Qualitative visual similarity only. Four living, unbroken envoys with comparable partial HP and toughness bars at frame2060. No calibrated pixel-to-stat inference.',
  allocation: 'Round-robin among legal targets, candidate only. Remaining boxes 1/3. Sword target uses first legal option.',
  downstreamChoices: 'Pearl enhanced basic. Crit windows yes, AV ties first legal option, post-action continue. These are legal hypotheses, not observed per-hit inputs.',
  cleared: { actor: cleared.context.actor, skill: cleared.context.skill, action: cleared.context.action, compound: cleared.context.compound,
    damage: cleared.damage, victims: deaths.map(e => e.detail.target) },
  unmatchedReadings: [{ frame: 2120, observed: 791561, actual: pearl.damage, reason: 'Not exact under this aggregate candidate' },
    { frame: 2392, observed: 4174867, actualActionDamage: cleared.damage, reason: 'Video cumulative scope unaligned. Do not equate with the single profile action total.' }],
  salvoReplay, replay };
const path = fileURLToPath(new URL('search-wave-one-aggregate.json', dir));
if (process.argv.includes('--write')) await saveCheckpoint(path, result);
else assert.equal(digest(await read(path)), digest(result));
console.log({ status: result.status, displayedDamage: row.value, distribution, cleared: result.cleared, inputs: replay.inputs.length, completeWitness: false });
