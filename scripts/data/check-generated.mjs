import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const base = new URL('../../', import.meta.url);
const read = file => readFile(new URL(file, base));
const json = async file => JSON.parse(await read(file));
const sha256 = content => createHash('sha256').update(content).digest('hex');
const data = 'src/battle/data/';
const pin = await json('scripts/scenario.lock.json');
const player = await json(data + 'player-manifest.json');
assert.deepEqual([player.generator, player.mapping], [1, 1], 'Unsupported player manifest version');
assert.deepEqual([player.game, player.upstream, player.database, player.runtime],
  [pin.gameVersion, pin.upstreamCommit, pin.databaseCommit, pin.playerRuntimeSha256], 'Player provenance does not match the lock');

const playerOutputs = [
  data + 'player-properties.json', data + 'player-skills.json',
  'tests/unit/cone-reference.json', 'tests/unit/property-reference.json',
];
assert.deepEqual(Object.keys(player.outputs).sort(), playerOutputs.toSorted(), 'Player manifest output list');
for (const file of playerOutputs) {
  assert.equal(sha256(await read(file)), player.outputs[file], file + ' differs from the player manifest');
}

function byKey(rows, key, label) {
  const indexed = new Map(rows.map(row => [row[key], row]));
  assert.equal(indexed.size, rows.length, 'Duplicate ' + label);
  return indexed;
}

async function verifyStages(filename, lock, checksum) {
  const bytes = await read(data + filename + '.json');
  const digest = (await read('scripts/data/' + filename + '.sha256')).toString('utf8').trim();
  assert.equal(sha256(bytes), digest, filename + ' differs from its generated checksum');
  const stageData = JSON.parse(bytes);
  assert.deepEqual([stageData.schema, stageData.gameVersion, stageData.upstreamCommit, stageData.databaseCommit, stageData[checksum]],
    [1, lock.gameVersion, lock.upstreamCommit, lock.databaseCommit, lock[checksum]], 'Stage provenance does not match the lock');
  if (lock.upstreamCommit === player.upstream) for (const [file, digest] of Object.entries(stageData.sources)) {
    if (Object.hasOwn(player.sources, file)) assert.equal(digest, player.sources[file], 'Upstream source mismatch for ' + file);
  }
  const enemies = byKey(stageData.enemies, 'monsterId', 'enemy');
  const stages = byKey(stageData.stages, 'stageId', 'stage');
  for (const stage of stages.values()) verifyStage(stage, enemies);
  console.log('Generated data verified for ' + lock.gameVersion + ' (' + stages.size + ' stages, ' + enemies.size + ' enemy definitions)');
}

function verifyStage(stage, enemies) {
  const occurrences = byKey(stage.occurrences, 'occurrenceId', 'occurrence in ' + stage.stageId);
  assert.ok(stage.waves.length > 0, 'Missing waves in ' + stage.stageId);
  for (const occurrence of occurrences.values()) {
    const { wave, monsterId, occurrenceId } = occurrence;
    assert.ok(enemies.has(monsterId) && stage.waves[wave - 1]?.length,
      'Missing enemy definition or wave for ' + occurrenceId);
    const links = [occurrence.summonerOccurrenceId, occurrence.markPartnerOccurrenceId,
      occurrence.hpOwnerOccurrenceId, occurrence.actionFollower?.occurrenceId];
    for (const target of links) {
      if (target !== undefined) {
        assert.ok(target !== occurrenceId && occurrences.get(target)?.wave === wave, 'Invalid link for ' + occurrenceId);
      }
    }
  }
  for (const [i, wave] of stage.waves.entries()) {
    const slots = new Set();
    for (const { occurrenceId, monsterId, slot } of wave) {
      const occurrence = occurrences.get(occurrenceId);
      assert.ok(occurrence?.wave === i + 1 && occurrence.monsterId === monsterId && occurrence.slot === slot,
        'Invalid initial occurrence ' + occurrenceId);
      assert.ok(Number.isInteger(slot) && slot > 0 && slot <= stage.capacity && !slots.has(slot),
        'Invalid slot for ' + occurrenceId);
      slots.add(slot);
    }
  }
}

await verifyStages('stage-manifest', pin, 'mocSha256');
await verifyStages('arbitration-manifest', await json('scripts/arbitration.lock.json'), 'aaSha256');
