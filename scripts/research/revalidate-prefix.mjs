import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { BattleRuntime, createScenarioDefinition } from '../../dist/headless/index.js';

const { values } = parseArgs({ options: {
  input: { type: 'string' },
  output: { type: 'string' },
} });
if (!values.input || !values.output) throw new Error('Usage: node scripts/revalidate-prefix.mjs --input <old-exchange.json> --output <new-exchange.json>');

const inputPath = resolve(values.input);
const outputPath = resolve(values.output);
assert.notEqual(inputPath, outputPath, 'Keep the original replay evidence unchanged');
const source = JSON.parse(await readFile(inputPath, 'utf8'));
const previous = source.battle ?? source.replay ?? source;
assert.equal(previous.schema, 3);
const definition = createScenarioDefinition(previous.scenarioKey, { opening: previous.opening });
assert.throws(() => BattleRuntime.replay(definition, previous), /版本/,
  'The old replay must remain rejected under the new rule identity');

const battle = new BattleRuntime(definition, { mode: previous.mode, seed: previous.seed, budget: previous.budget });
for (const [index, input] of previous.inputs.entries()) {
  const { window } = battle.advance();
  assert.ok(window, `Input ${index + 1} has no current legal window`);
  assert.equal(window.kind, input.window.kind, `Input ${index + 1} window kind changed`);
  assert.deepEqual(window.options.map(option => option.id), input.window.options,
    `Input ${index + 1} legal options changed`);
  const context = battle.exportReplay().endPosition.context;
  for (const key of ['actor', 'skill', 'actionKind', 'naturalActor']) {
    assert.equal(context[key], input.context[key], `Input ${index + 1} ${key} changed`);
  }
  if (input.kind === 'ultimate') battle.queueUltimate(input.actor, input.skill, window.id);
  else battle.submit(window.id, input.selected);
}

const snapshot = battle.advance();
const replay = battle.exportReplay();
assert.equal(replay.inputs.length, previous.inputs.length);
assert.equal(replay.version, BattleRuntime.replay(definition, replay).exportReplay().version);
assert.deepEqual(BattleRuntime.replay(definition, replay).history(), battle.history());
assert.equal(snapshot.status, previous.endStatus);
const output = JSON.stringify({ battle: replay, observations: source.observations ?? [] }, null, 2);
await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, output, { flag: 'wx' });
console.log(JSON.stringify({
  input: inputPath,
  inputSha256: createHash('sha256').update(await readFile(inputPath)).digest('hex'),
  output: outputPath,
  outputSha256: createHash('sha256').update(output).digest('hex'),
  version: replay.version,
  inputs: replay.inputs.length,
  status: replay.endStatus,
  position: replay.endPosition,
  legalPrefixRevalidated: true,
}, null, 2));
