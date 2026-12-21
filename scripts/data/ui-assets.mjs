// Maintenance only. The development server, production build and --check need no sibling checkout.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: {
  check: { type: 'boolean' }, res: { type: 'string' }, enemies: { type: 'string' },
} });
const root = fileURLToPath(new URL('../..', import.meta.url));
const art = join(root, 'public/art');
const indexFile = join(root, 'src/app/art.generated.json');
const digestFile = join(art, 'sources.json');
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const write = (file, data) => writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const fixtures = ['wave-one', 'remembrance-moc', 'break-moc', 'acheron-moc', 'elation-moc'].map(key => read(join(root, 'src/battle/data', key + '.json')));
const players = fixtures.flatMap(f => f.players);
const servants = fixtures.flatMap(f => f.servant ? [f.servant] : Object.values(f.servants ?? {}));
const { forms } = read(join(root, 'src/battle/data/player-skills.json'));
for (const [identity, form] of Object.entries(forms)) {
  const avatarId = Number(identity.split('/')[0]);
  if (!players.some(player => player.avatarId === avatarId)) players.push({ ...form, avatarId });
  if (form.servant && !servants.some(servant => servant.id === form.servant.id)) servants.push(form.servant);
}
const enemies = fixtures.flatMap(f => [f, ...f.waves ?? []].flatMap(w => [
  ...w.enemies ?? [], ...w.summons ?? [], ...w.summon ? [w.summon] : [],
]));

// Official skill emblems used only where StarRailRes lacks a dedicated servant portrait.
const servantEmblems = { netherwing: 1140701, evey: 1141301, ica: 1140901, demiurge: 1141501, mimi: 1800701 };

function generate() {
  const res = resolve(values.res ?? join(root, '../StarRailRes'));
  const enemyDir = resolve(values.enemies ?? join(root, '../HSR-Database/static/generated-enemy-assets'));
  const source = read(join(enemyDir, 'index.json'));
  assert.equal(source.schemaVersion, 5);
  assert.equal(source.source, 'static.nanoka.cc');
  const files = {};
  const index = { avatars: {}, enemies: {}, symbols: {}, skills: {}, elements: {}, paths: {}, properties: {}, statuses: {} };
  function copy(base, path, expected) {
    assert.match(path, /^(?:[\w-]+\/)*[\w.-]+$/);
    if (files[path]) return path;
    const bytes = path === 'LICENSE' ? readFileSync(join(base, path), 'utf8').replaceAll('\r\n', '\n')
      : readFileSync(join(base, path));
    const hash = digest(bytes);
    if (expected) assert.equal(hash, expected.sha256, path);
    mkdirSync(dirname(join(art, path)), { recursive: true });
    writeFileSync(join(art, path), bytes);
    files[path] = hash;
    return path;
  }
  const fromRes = path => copy(res, path);
  const catalog = name => read(join(res, 'index_new/cn', name + '.json'));
  const characters = catalog('characters');
  const skills = catalog('character_skills');
  for (const player of players) {
    index.avatars[player.avatarId] = fromRes(characters[player.avatarId].icon);
  }
  for (const servant of servants) {
    const emblem = servantEmblems[servant.id];
    assert(Object.values(servant.skills).some(skill => skill.id === emblem), servant.id);
    index.symbols[servant.id] = skills[emblem].icon;
  }
  for (const owner of [...players, ...servants]) {
    for (const { id } of Object.values(owner.skills)) {
      const icon = skills[id]?.icon;
      if (icon && existsSync(join(res, icon))) index.skills[id] = fromRes(icon);
    }
  }
  for (const { id, icon } of Object.values(catalog('elements'))) index.elements[id.toLowerCase()] = fromRes(icon);
  for (const { id, icon } of Object.values(catalog('paths'))) index.paths[id] = fromRes(icon);
  for (const { field, icon } of Object.values(catalog('properties'))) {
    if (field && icon) index.properties[field] = fromRes(icon);
  }
  index.symbols.aha = index.paths.Elation;
  index.symbols['moc/30150'] = fromRes('icon/deco/IconDecoEnvBuff.png');
  index.symbols['firefly/countdown'] = fromRes('icon/deco/IconTimerDeco.png');
  index.symbols['mortenax-blade/countdown'] = index.symbols['firefly/countdown'];
  index.symbols.fuyuan = index.skills[122204];
  for (const { id, templateId, monsterId } of enemies) {
    const imageId = source.monsters[templateId]?.imageId;
    const image = (folder, kind) => {
      const expected = source.images[kind][imageId];
      return expected && copy(enemyDir, folder + '/Monster_' + imageId + '.webp', expected);
    };
    index.enemies[id] = { templateId, monsterId, imageId,
      icon: image('icons', 'MonsterMiddleIcon'), figure: image('figures', 'MonsterFigure') };
  }
  const catalogStatuses = read(join(root, 'src/app/catalog.generated.json')).statuses;
  const paths = new Set(readdirSync(join(res, 'icon'), { recursive: true }).map(path => path.replaceAll('\\', '/')));
  for (const { iconPath } of Object.values(catalogStatuses)) {
    const path = iconPath?.replace(/^SpriteOutput\//, '');
    if (path && paths.has(path)) index.statuses[iconPath] = fromRes('icon/' + path);
  }
  fromRes('LICENSE');
  write(indexFile, index);
  write(digestFile, {
    starRailRes: { version: read(join(res, 'info.json')).version,
      commit: execFileSync('git', ['-C', res, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim() },
    nanoka: { source: source.source, version: source.version, generatedAt: source.generatedAt,
      catalogFingerprint: source.catalogFingerprint },
    indexSha256: digest(JSON.stringify(index)), files,
  });
}

if (!values.check) generate();
const index = read(indexFile);
const manifest = read(digestFile);
assert.equal(digest(JSON.stringify(index)), manifest.indexSha256, 'art.generated.json');
for (const [path, hash] of Object.entries(manifest.files)) {
  const bytes = readFileSync(join(art, path));
  assert.equal(digest(path === 'LICENSE' ? bytes.toString().replaceAll('\r\n', '\n') : bytes), hash, path);
}
const has = path => Object.hasOwn(manifest.files, path);
for (const { avatarId, path, element } of players) {
  assert(has(index.avatars[avatarId]) && has(index.paths[path]) && has(index.elements[element]), String(avatarId));
}
for (const owner of [...players, ...servants]) {
  for (const skill of Object.values(owner.skills)) {
    assert(has(index.skills[skill.id]), String(skill.id));
  }
}
for (const { id, templateId, monsterId } of enemies) {
  const entry = index.enemies[id];
  assert.equal(entry.templateId, templateId);
  assert.equal(entry.monsterId, monsterId);
  assert(has(entry.icon) || has(entry.figure), id);
}
for (const map of [index.symbols, index.properties, index.elements, index.paths, index.statuses]) {
  for (const icon of Object.values(map)) assert(has(icon), icon);
}
console.log(Object.fromEntries(Object.entries(index).map(([key, table]) => [key, Object.keys(table).length])));
