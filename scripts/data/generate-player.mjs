// Node 24, local locked repositories only. No account snapshots.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { archiveDatabase, parseTable, revision, sha256 } from '../player-source.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const database = resolve(root, '../HSR-Database');
const upstream = resolve(root, '../TurnBasedGameData');
const json = async path => JSON.parse(await readFile(path, 'utf8'));
const pin = await json(resolve(root, 'scripts/scenario.lock.json'));
const source = await archiveDatabase(database, root, pin);
const dbLock = await json(resolve(source, 'upstream.lock.json'));
assert.equal(revision(upstream), pin.upstreamCommit);
assert.equal(dbLock.turnBasedGameData.commit, pin.upstreamCommit);
const generated = resolve(database, 'src/lib/generated');
const manifest = await json(resolve(generated, 'manifest.json'));
const bytes = await readFile(resolve(generated, 'runtime/player.json'));
assert.equal(sha256(bytes), pin.playerRuntimeSha256);
assert.equal(sha256(bytes), manifest.artifacts['runtime/player.json'].sha256);
assert.equal(manifest.gameVersionFull, pin.gameVersion);
const runtime = JSON.parse(bytes);
const db = path => import(pathToFileURL(resolve(source, path)).href);
const { assertPlayerRuntimeData } = await db('src/lib/player/runtime-data.ts');
assertPlayerRuntimeData(runtime);
const stats = await db('src/lib/player/stat-synthesis.ts');
const sources = {};
function locked(path) {
  const content = execFileSync('git', ['-C', upstream, 'show', pin.upstreamCommit + ':' + path],
    { maxBuffer: 512 * 1024 * 1024 });
  sources[path] = sha256(content);
  return content;
}
const table = name => parseTable(locked('ExcelOutput/' + name + '.json'));
const outputs = {};
async function emit(file, data) {
  const content = JSON.stringify(data) + '\n';
  const path = resolve(root, file);
  if (process.argv.includes('--check')) assert.equal(sha256(await readFile(path)), sha256(content), file);
  else await writeFile(path, content);
  outputs[file] = sha256(content);
  console.log(file, outputs[file]);
}
const dir = 'src/battle/data/player-';
const only = process.argv[2];
if (only !== 'properties') {
  const { generateSkills } = await import('../player-skills.mjs');
  await emit(dir + 'skills.json', await generateSkills({
    table, textMap: JSON.parse(locked('TextMap/TextMapCHS.json')),
  }));
}
if (only !== 'skills') {
  const { generateProperties } = await import('../player-properties.mjs');
  const { data, reference } = await generateProperties({ table, runtime, ...stats });
  await emit(dir + 'properties.json', data);
  await emit('tests/unit/property-reference.json', reference);
  const coneIds = new Set([21015, 21018, 21021, 21044, 21046, 21056, 21064, 22000, 22006, 23004, 23025,
    23040, 23042, 23046, 23049, 23053, 23054, 23057, 24001, 24003, 24005]);
  const equipment = table('EquipmentConfig').filter(row => coneIds.has(row.EquipmentID));
  const skillRows = table('EquipmentSkillConfig');
  await emit('tests/unit/cone-reference.json', equipment.map(row => ({
    id: row.EquipmentID, path: row.AvatarBaseType, skillId: row.SkillID,
    ranks: skillRows.flatMap((skill, index) => skill.SkillID === row.SkillID ? [{
      index, rank: skill.Level, params: skill.ParamList.map(p => Number(p.Value)),
      properties: skill.AbilityProperty.map(p => ({ propertyType: p.PropertyType, value: Number(p.Value.Value) })),
    }] : []),
  })));
}
if (!['skills', 'properties'].includes(only)) {
  await emit(dir + 'manifest.json', {
    generator: 1, mapping: 1, game: pin.gameVersion, upstream: pin.upstreamCommit,
    database: pin.databaseCommit, runtime: pin.playerRuntimeSha256, sources, outputs,
  });
}
