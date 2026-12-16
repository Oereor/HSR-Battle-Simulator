// Pass a directory containing the four CLI --auto --out <scenario>.json files.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BattleRuntime, createScenarioDefinition } from '../../dist/headless/index.js';

function hash(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

if (!process.argv[2]) throw new Error('Expected replay directory');
for (const id of ['archer-moc', 'remembrance-moc', 'break-moc', 'acheron-moc']) {
  const replay = JSON.parse(readFileSync(join(process.argv[2], id + '.json'), 'utf8'));
  const battle = BattleRuntime.replay(createScenarioDefinition(id), replay);
  const history = battle.history();
  const snapshot = battle.snapshot();
  console.log(id, snapshot.status, replay.inputs.length, history.length, hash(replay), hash(history),
    hash(battle.inspectionCheckpoints().map(c => battle.checkpoint(c.id))), hash(snapshot));
}
