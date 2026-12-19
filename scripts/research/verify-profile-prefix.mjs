// Manual audit of preserved evidence. Run with the rules pinned in the corresponding audit handoff.
// Re-submit decisions through live windows. Old Replay identities remain immutable.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { BattleRuntime, createScenarioDefinition } from '../../dist/headless/index.js';

const digest = value => createHash('sha256').update(value).digest('hex');
const local = new URL('../../.video-evidence/psa/', import.meta.url);
const manual = process.argv.includes('--manual-f');
const raw = await readFile(manual ? new URL('F-original.json', local) :
  new URL('../../docs/investigations/scenario-e/video-verification/search-wave-one-aggregate.json', import.meta.url));
if (manual) assert.equal(digest(raw), '86b69a82879eb40ef4f79e42cb9da1504fc7e166006713ed41005370146b8740');
const source = JSON.parse(raw);
const old = manual ? source.battle : source.replay;
if (!manual) assert.equal(source.key, 'd301edc04d0f481b10c5389acf3d0eb2dd302c80ba52a7ba7ac027b0d0f5060a');
const definition = createScenarioDefinition(old.scenarioKey, { opening: old.opening });
assert.throws(() => BattleRuntime.replay(definition, old), /版本/);
const battle = new BattleRuntime(definition, { mode: old.mode, seed: old.seed, budget: old.budget });
for (const input of old.inputs) {
  const { window } = battle.advance();
  assert.equal(window?.kind, input.window.kind);
  assert.deepEqual(window.options.map(o => o.id), input.window.options);
  const context = battle.exportReplay().endPosition.context;
  for (const key of ['actor', 'skill', 'actionKind', 'naturalActor']) assert.equal(context[key], input.context[key]);
  if (input.kind === 'ultimate') battle.queueUltimate(input.actor, input.skill, window.id);
  else battle.submit(window.id, input.selected);
}
const state = battle.advance();
const replay = battle.exportReplay();
assert.equal(replay.inputs.length, manual ? 38 : 449);
assert.equal(replay.endStatus, old.endStatus);
assert.deepEqual(replay.endPosition.window.options, old.endPosition.window.options);
const history = battle.history();
assert.deepEqual(BattleRuntime.replay(definition, replay).history(), history);
if (manual) {
  assert.equal(state.window.actor, 'hyacine');
  const facts = history.filter(e => e.kind === 'event' && e.context.skill === '502302002' &&
    e.detail.target === 'evernight').map(e => e.detail);
  const losses = facts.filter(e => e.kind === 'hpChanged' && e.hp.kind === 'recoveryLimit');
  const gains = facts.filter(e => e.kind === 'resourceChanged' && e.resource.key === 'memoria');
  assert.equal(gains[0].resource.before, 8);
  assert.deepEqual(gains.map(e => e.resource.after), [12, 16, 20, 24, 28]);
  assert.deepEqual(gains.map(e => e.cause), losses.map(e => e.id));
} else {
  // Locked SHA-256 of the full 086b372 aggregate route history.
  assert.equal(digest(JSON.stringify(history)), '5f569228054827947edc1999ff03bd26fbd95efab2be72532e82e15bc5073a80');
}
const output = JSON.stringify({ battle: replay, observations: [] }, null, 2);
if (process.argv.includes('--save')) {
  await mkdir(local, { recursive: true });
  await writeFile(new URL(manual ? 'F-new.json' : 'E-new.json', local), output, { flag: 'wx' });
}
console.log(replay.version, replay.inputs.length, replay.endPosition.window, digest(output));
