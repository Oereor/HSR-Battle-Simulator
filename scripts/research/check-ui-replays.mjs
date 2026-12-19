// Historical UI migration audit. Use Replay inputs and a build matching each stored rules identity.
// Each stored snapshot digest predates the read-only cycle preview.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BattleRuntime, createScenarioDefinition } from '../../dist/headless/index.js';
import memory33 from '../../docs/investigations/profile-semantic-audit/remembrance-33-ui.json' with { type: 'json' };
import baseline from '../../docs/investigations/game-inspired-ui/baseline.json' with { type: 'json' };

function digest(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function normalize(snapshot) {
  assert(Number.isFinite(snapshot.actionOrder.cycleRemainingAV));
  delete snapshot.actionOrder.cycleRemainingAV;
  return snapshot;
}

const dir = resolve(process.argv[2] ?? '.video-evidence/ui-before');
// Keep the migration evidence intact. The profile audit separately compared
// all 118 decisions, 1823 damage records and 277 checkpoint resource projections.
for (const [id, expected] of Object.entries({ ...baseline, 'remembrance-moc': memory33 })) {
  const replay = JSON.parse(readFileSync(resolve(dir, id + '.json'), 'utf8'));
  const battle = BattleRuntime.replay(createScenarioDefinition(id), replay);
  const snapshot = normalize(battle.snapshot());
  const checkpoints = battle.inspectionCheckpoints();
  const hash = createHash('sha256');
  for (const item of checkpoints) {
    const checkpoint = battle.checkpoint(item.id);
    normalize(checkpoint.snapshot);
    hash.update(JSON.stringify(checkpoint)).update('\n');
  }
  const history = battle.history();
  assert.deepEqual({
    status: snapshot.status, inputs: replay.inputs.length, events: history.length,
    replay: digest(battle.exportReplay()), trace: digest(history),
    checkpoints: digest(checkpoints), final: digest(snapshot),
    count: checkpoints.length, fullCheckpoints: hash.digest('hex'),
  }, expected, id);
  console.log(id, replay.version.split(':').at(-1), expected.inputs, expected.events, expected.count, snapshot.status);
}
