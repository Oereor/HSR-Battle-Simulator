// Offline catalog. The battle definitions and their fingerprints are never rewritten.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
export function readLossless(text) {
  return JSON.parse(text, (key, value, context) =>
    key === 'Hash' && typeof value === 'number' ? context.source : value);
}

// Ordered by native ReadParamList index. Unlisted arguments are deliberately
// unavailable. In particular a summed stat cannot supply a per-stack modifier.
const bindings = {
  'crimson-knot': [10013081, 'parameter:baseRatio', 'parameter:stackRatio'],
  'rainblade-resistance': [10013082, 'resistanceReduction'],
  'thunder-core': [10013083, 'parameter:perStack', 'parameter:maxStacks'],
  'MAvatar_Lingsha_BreakDamageUp': [10012222, 'parameter:breakVulnerability'],
  'MAvatar_Lingsha_00_PointB3_CD': [10012223],
  'scorching-fetters': [10015071, 'down:def', 'vulnerability'],
  'boundless-wrath': [10015072, 'crit_rate', 'crit_dmg'],
  'wrath-stats': [10015073, 'reduction', 'heal_taken'],
  'ten-directions': [10015074, 'reduction'],
  'wrath-aura': [10015076, 'all_dmg', 'stored:ultimateBoost'],
  'wrath-aura/ally': [10015078, 'all_dmg'],
  'wrath-aura/self': [10015079, 'all_dmg'],
  taunt: [30020010],
  'black-blood': [240140201, 'hpRecoveryBlockedRatio'],
  'hearse-fear': [240140203, 'vulnerability'],
  'chargingAction/claymore': [240130101],
  MMonster_Heaven_StoneShield: [240130102, 'reduction'],
  'claymore-vulnerable': [240130103, 'vulnerability'],
  MCommon_Unstable: [220020301],
  MCommon_Shake: [220020302],
  MMonster_W5_Eater_00_Skill02_Ate: [250230201, 'loss:atk', 'hpRecoveryBlockedRatio'],
  MMonster_W5_Eater_00_Skill02_Eater: [250230202, 'stored:stolen'],
  'eater-reward': [250230203, 'atk'],
  MCommon_DefenceRatioDown: [30010006, 'down:def'],
  'attack-to-break': [100131012, 'break_dmg'],
  'fire-implant': [10013109],
  'complete-combustion': [10013107, 'parameter:enhancedBreakEfficiency', 'spd', 'effect_res', 'parameter:enhancedBreakVulnerability'],
  'harmony-share-recipient': [10080061, 'break_dmg'],
  'harmony-technique': [10080063, 'break_dmg'],
  'harmony-charge': [10080064, 'sp_rate'],
  'backup-dancer': [10080062, 'break_dmg'],
  'dahlia-inspiration': [10013214, 'break_dmg'],
  'dahlia-zone': [10013211, 'parameter:breakEfficiency'],
  'zone-permission': [10013212],
  'zone-efficiency': [100132111, 'break_efficiency'],
  'dahlia-dancer': [10013218, 'parameter:superBreak'],
  'dahlia-follow-up': [10013213],
  'implant-speed': [10013216, 'ratio:spd'],
  wither: [10013215, 'down:def'],
  'fugue-defense': [10012251, 'down:def'],
  'fugue-prayer': [10012252, 'break_dmg', 'ignoreWeakness'],
  'fugue-scorching': [10012253],
  'fugue-b2': [10012258, 'break_dmg'],
  'fugue-break-effect': [10012259],
  guardian: [10010152, 'crit_dmg'],
  nocturne: [100130612, 'ratio:atk'],
  dreamfish: [10013068, 'crit_dmg'],
  illusion: [100130615],
  'illusion/recipient': [100130611],
  cipher: [10013069],
  'military-merit': [10014121],
  peerage: [10014122],
  advent: [10014123, 'crit_dmg'],
  conqueror: [10014124, 'spd'],
  'sunny-day': [10014099, 'ratio:hp'],
  'after-rain-hp': [10014092, 'ratio:hp', 'hp'],
  'storm-lull': [10014094],
  'dawn-healing': [10014095, 'all_dmg'],
  garden: [10014096, 'ratio:spd'],
  'netherworld-resistance': [10014071, 'resistanceReduction'],
  desolation: [10014072],
  'netherwing-torch-speed': [10014073, 'ratio:spd'],
  'netherwing-breath-damage': [10014074],
  'netherwing-war-cry': [10014077, 'all_dmg'],
  'evernight-hp-crit': [10014134, 'crit_dmg'],
  'evernight-rank-2-crit': [100141315, 'crit_dmg'],
  'evernight-trace-crit': [10014138, 'crit_rate'],
  'evernight-trace-hp-crit': [100141313, 'crit_dmg'],
  'evernight-farewell': [100141312, 'ratio:spd'],
  'evernight-ultimate': [10014133],
  'evernight-ultimate/recipient': [100141311, 'vulnerability'],
  'evernight-shared-crit': [10014132],
  'evey-damage-aura': [10014131, 'all_dmg'],
  'cyrene/field': [100141531, 'stored:trueDamage'],
  'cyrene/future': [100141513],
  'cyrene/ripples': [10014152],
  'cyrene/talent-damage': [10014153, 'all_dmg'],
  'cyrene/triad-damage': [100141529],
  'cyrene/gift': [100141527, 'all_dmg'],
  'cyrene/gift/servant': [100141540, 'all_dmg'],
  'cyrene/castorice-poem': [10014156, 'stored:capRatio'],
  'cyrene/evernight-poem': [100141519, 'stored:servantDamage', 'stored:memoria'],
  'cyrene/sky-poem': [10014155],

  'set/316/2': [5531611, 'break_dmg'],
  'set/118/4': [5511811, 'break_dmg'],
  MEquip_21015_Sub: [40210151, 'down:def'],
  MEquip_23025_Sub: [40230251, 'parameter:breakVulnerability', 'down:spd'],
  MEquip_EquipUnique_BreakExrtaAddedRatio: [40210561, 'break_boost'],
  'cone/24003': [40240031, 'parameter:dotBoost'],
  'ideal-opening': [40230461, 'ratio:atk'],
  'ideal-skill': [40230462],
  'cone-vulnerability': [4023042, 'vulnerability'],
  bloom: [40210461, 'crit_dmg'],
  netherbloom: [40230401],
  nightfall: [40230493, 'all_dmg'],
  'nightfall-servant': [40230493, 'all_dmg'],
  memory: [40240051, 'all_dmg'],
  priest: [5512111],
  poet: [5512411, 'crit_rate'],
  lushaka: [5531711, 'ratio:atk'],
  rainfall: [5512511, 'ratio:spd'],
  'rainfall-crit': [5512512, 'crit_dmg'],
  deliverer: [5512711, 'ratio:hp'],
  'deliverer-hp': [5512711, 'ratio:hp'],
  'deliverer-damage': [5512712, 'all_dmg'],
  'garden-323-spd': [5532311, 'ratio:spd'],

  'enemy-charge/griffin': [240230102],
  'enemy-charge/unicorn': [240230202],
  'eagle-brand': [240230101],
  'oronyx-brand': [240230201],
  'wind-action': [240220102],
  'fallen-shield': [250340102],
  'fallen-sign': [250340101],
  'fallen-corrosion': [250320102],
  'sprout-slow': [250320103, 'down:spd'],
  'fallen-black-blood': [250340104, 'hpRecoveryBlockedRatio'],
  'rally-hp-v2': [240320101],
  'rally-renewed': [240320102, 'all_dmg'],
  'gene-replication': [230240301, 'ratio:spd'],
  'chitin-cracked': [230240302, 'vulnerability'],
  'natural-enemy': [230240304, 'break_dmg'],
  'natural-enemy/servant': [230240305, 'break_dmg'],
  'rapid-evolution': [230240306],
  'sting-wind-shear': [30020003],
  'weakness-break:physical': [30020020],
  'weakness-break:ice': [30020021],
  'weakness-break:fire': [30020022],
  'weakness-break:wind': [30020023],
  'weakness-break:thunder': [30020024],
  'weakness-break:imaginary': [30020025],
  'weakness-break:quantum': [30020026],
};

function build(upstream) {
  const data = ['wave-one', 'remembrance-moc', 'break-moc', 'acheron-moc', 'elation-moc'].map(name =>
    JSON.parse(readFileSync(resolve(root, 'src/battle/data', name + '.json'), 'utf8')));
  const { upstreamCommit, textMapSha256 } = data[2].provenance;
  assert.equal(data[3].provenance.upstreamCommit, upstreamCommit);
  assert.equal(data[3].provenance.textMapSha256, textMapSha256);
  const readTable = path => readFileSync(resolve(upstream, path), 'utf8').replaceAll('\r\n', '\n');
  const raw = readTable('TextMap/TextMapCHS.json');
  assert.equal(createHash('sha256').update(raw).digest('hex'), textMapSha256);
  const texts = JSON.parse(raw);
  const tables = {};
  function table(name) {
    const contents = readTable('ExcelOutput/' + name + '.json');
    tables[name] = createHash('sha256').update(contents).digest('hex');
    return readLossless(contents);
  }
  const configs = ['AvatarStatusConfig', 'AvatarStatusConfigLD', 'MonsterStatusConfig', 'StatusConfig', 'StatusConfigLD'];
  const rows = new Map();
  for (const file of configs) {
    for (const row of table(file)) {
      const found = rows.get(row.StatusID);
      if (found && found.ModifierName !== row.ModifierName) throw new Error('Duplicate StatusID ' + row.StatusID);
      rows.set(row.StatusID, row);
    }
  }
  const statuses = {};
  for (const [key, [id, ...sources]] of Object.entries(bindings)) {
    const row = rows.get(id);
    assert.ok(row, key);
    const name = texts[row.StatusName.Hash];
    const template = texts[row.StatusDesc?.Hash];
    assert.ok(name && template, key);
    const params = row.ReadParamList;
    assert.ok(sources.length <= params.length, key);
    statuses[key] = { id, modifier: row.ModifierName, nameHash: row.StatusName.Hash, descHash: row.StatusDesc.Hash,
      name, template, params, sources, type: row.StatusType, canDispel: row.CanDispel, iconPath: row.StatusIconPath };
  }
  // The scene extraction already resolves CHS names and selects the correct form.
  const profiles = {}, equipment = {};
  const cones = new Map(table('EquipmentConfig').map(r => [r.EquipmentID, texts[r.EquipmentName.Hash]]));
  const sets = new Map(table('RelicSetConfig').map(r => [r.SetID, texts[r.SetName.Hash]]));
  for (const scene of data) {
    const units = [...scene.players, ...Object.values(scene.servants ?? {}), ...(scene.enemies ?? []),
      ...(scene.summon ? [scene.summon] : []), ...scene.waves?.flatMap(w => [...w.enemies ?? [], ...w.summons ?? []]) ?? []];
    for (const unit of units) {
      const skills = {};
      for (const [key, { id, name }] of Object.entries(unit.skills)) {
        if (name) skills[key] = { id, name };
      }
      const entry = { gameId: unit.avatarId ?? unit.servantId ?? unit.monsterId, form: unit.form, name: unit.name, skills };
      if (profiles[unit.id]) assert.deepEqual(entry, profiles[unit.id]);
      profiles[unit.id] = entry;
      if (unit.lightCone) equipment[unit.lightCone.id] = cones.get(unit.lightCone.id);
      for (const { id } of unit.relicSets ?? []) equipment[id] = sets.get(id);
    }
  }
  const { forms } = JSON.parse(readFileSync(resolve(root, 'src/battle/data/player-skills.json'), 'utf8'));
  for (const [identity, form] of Object.entries(forms)) {
    const [avatarId, formId] = identity.split('/').map(Number);
    const key = profiles[form.id] && profiles[form.id].gameId !== avatarId ? identity : form.id;
    const skills = rows => Object.fromEntries(rows.map(s => [s.key, { id: s.id, name: s.levels[0].name }]));
    profiles[key] ??= { gameId: avatarId, form: formId, name: form.name, skills: skills(form.skills) };
    if (form.servant && !profiles[form.servant.id]) {
      const servant = form.servant;
      profiles[servant.id] = { gameId: servant.servantId, name: '迷迷', skills: skills(servant.skills) };
    }
  }
  for (const id of [22006, 23004, 24001]) equipment[id] = cones.get(id);
  return { upstreamCommit, textMapSha256, tables, profiles, equipment, statuses };
}

export function writeCatalog(upstream = resolve(root, '../TurnBasedGameData')) {
  const catalog = build(resolve(upstream));
  const target = resolve(root, 'src/app/catalog.generated.json');
  writeFileSync(target, JSON.stringify(catalog, null, 2) + '\n');
  console.log(Object.keys(catalog.statuses).length, 'status bindings');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  writeCatalog(process.argv[2]);
}
