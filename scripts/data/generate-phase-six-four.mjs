import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseTable, sha256 } from '../player-source.mjs';
import { generateSkills } from '../player-skills.mjs';

const base = new URL('../../', import.meta.url);
const lock = JSON.parse(await readFile(new URL('scripts/arbitration.lock.json', base)));
const source = fileURLToPath(new URL('../TurnBasedGameData/', base));
const selection = [
  [1303, 'ruan-mei', '阮·梅'], [1313, 'sunday', '星期日'], [1408, 'phainon', '白厄'],
  [1414, 'dan-heng-permansor-terrae', '丹恒·腾荒'],
];
const labels = {
  basic: '普攻', skill: '战技', ultimate: '终结技', talent: '天赋', normalAttack: '普通攻击开战', technique: '秘技',
  enhancedBasic: '强化普攻', enhancedSkill: '强化战技一', enhancedSkill2: '强化战技二', 140805: '变身天赋',
};
const sources = {};
function locked(file) {
  const content = execFileSync('git', ['-C', source, 'show', `${lock.upstreamCommit}:${file}`], { maxBuffer: 32 * 1024 * 1024 });
  sources[file] = sha256(content);
  return content;
}
const table = name => parseTable(locked(`ExcelOutput/${name}.json`));

const { forms } = await generateSkills({ table, textMap: {}, selection, labels, noOrdinaryEnergy: new Set([1408]) });
const coneIds = new Set([23019, 23034, 23044, 23051]);
const equipment = table('EquipmentConfig').filter(row => coneIds.has(row.EquipmentID));
assert.equal(equipment.length, coneIds.size);
const equipmentSkills = table('EquipmentSkillConfig');
const cones = Object.fromEntries(equipment.map(row => {
  const ranks = equipmentSkills.flatMap((skill, index) => skill.SkillID === row.SkillID ? [{
    index, rank: skill.Level, params: skill.ParamList.map(param => Number(param.Value)),
    properties: skill.AbilityProperty.map(p => ({ propertyType: p.PropertyType, value: Number(p.Value.Value) })),
  }] : []);
  assert.deepEqual(ranks.map(rank => rank.rank), [1, 2, 3, 4, 5]);
  return [row.EquipmentID, { id: row.EquipmentID, path: row.AvatarBaseType, skillId: row.SkillID, ranks }];
}));
const statBaseline = JSON.parse(await readFile(new URL('src/battle/data/player-properties.json', base)));
const selectedAvatars = new Set(selection.map(entry => entry[0]));
const avatarGrowth = table('AvatarPromotionConfig').filter(row => selectedAvatars.has(row.AvatarID));
const coneGrowth = table('EquipmentPromotionConfig').filter(row => coneIds.has(row.EquipmentID));
assert.equal(avatarGrowth.length, selectedAvatars.size * 7);
assert.equal(coneGrowth.length, coneIds.size * 7);
for (const row of avatarGrowth) {
  const { AvatarID: id, Promotion: promotion = 0 } = row;
  const fields = { hpBase: 'HPBase', hpAdd: 'HPAdd', attackBase: 'AttackBase', attackAdd: 'AttackAdd',
    defenceBase: 'DefenceBase', defenceAdd: 'DefenceAdd', speedBase: 'SpeedBase',
    criticalChance: 'CriticalChance', criticalDamage: 'CriticalDamage' };
  const growth = Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, Number(row[field].Value)]));
  assert.deepEqual(growth, statBaseline.avatarPromotions[id][promotion], `Avatar promotion ${id}/${promotion}`);
}
for (const row of coneGrowth) {
  const { EquipmentID: id, Promotion: promotion = 0 } = row;
  const growth = { hpBase: Number(row.BaseHP.Value), hpAdd: Number(row.BaseHPAdd.Value), attackBase: Number(row.BaseAttack.Value),
    attackAdd: Number(row.BaseAttackAdd.Value), defenceBase: Number(row.BaseDefence.Value), defenceAdd: Number(row.BaseDefenceAdd.Value) };
  assert.deepEqual(growth, statBaseline.lightConePromotions[id][promotion], `Light Cone promotion ${id}/${promotion}`);
}
for (const row of table('AvatarSkillTreeConfig').filter(row => selectedAvatars.has(row.AvatarID) && row.PointType === 1)) {
  const bonuses = row.StatusAddList.map(property => ({ propertyType: property.PropertyType, value: Number(property.Value.Value) }));
  assert.deepEqual(bonuses, statBaseline.traces[row.PointID], `Avatar stat trace ${row.PointID}`);
}
const baseline = JSON.parse(await readFile(new URL('src/battle/data/player-skills.json', base)));
const avatars = [...table('AvatarConfig'), ...table('AvatarConfigLD'), ...table('AvatarConfigEnhanced')];
const skillEntries = new Map([...table('AvatarSkillConfig'), ...table('AvatarSkillConfigLD')]
  .filter(row => row.Level === 1 && row.SkillTriggerKey).map(row => [row.SkillID, row.SkillTriggerKey]));
const targets = {};
function recordTarget(id, entry) {
  if (!entry?.TargetInfo || !entry.EntryAbility) return;
  const { TargetType: primary, SubTargetType: secondary } = entry.TargetInfo;
  targets[id] = { ability: entry.EntryAbility.Value ?? entry.EntryAbility, primary, secondary };
}
for (const [identity, form] of Object.entries({ ...baseline.forms, ...forms })) {
  const config = avatars.find(row => `${row.AvatarID}/${row.EnhancedID ?? 0}` === identity);
  assert(config, `Missing avatar ${identity}`);
  const unit = JSON.parse(locked(config.JsonPath));
  for (const { id } of form.skills) {
    const entry = unit.SkillList.find(item => (item.Name?.Value ?? item.Name) === skillEntries.get(id));
    recordTarget(id, entry);
  }
}
const sentinel = JSON.parse(locked('Config/ConfigCharacter/Monster/Monster_W2_Mecha03_00_Config.json'));
for (const row of table('MonsterSkillConfig').filter(row => [201301002, 201301003, 201301004].includes(row.SkillID))) {
  recordTarget(row.SkillID, sentinel.SkillList.find(skill => skill.Name === row.SkillTriggerKey));
}
const mimi = JSON.parse(locked('Config/ConfigCharacter/Servant/Servant_PlayerBoyServant_30_Config.json'));
recordTarget(1800701, mimi.SkillList.find(skill => skill.Name === 'Skill01'));
recordTarget(1800707, mimi.SkillList.find(skill => skill.Name === 'Skill11'));
const demiurge = JSON.parse(locked('Config/ConfigCharacter/Servant/Servant_CyreneServant_00_Config.json'));
recordTarget(1141501, demiurge.SkillList.find(skill => skill.Name === 'Skill01'));
recordTarget(1141502, demiurge.SkillList.find(skill => skill.Name === 'Skill02'));
const output = JSON.stringify({ schema: 1, game: lock.gameVersion, upstream: lock.upstreamCommit, sources, forms, cones, targets }) + '\n';
const files = [
  ['src/battle/data/player-phase-six-four.json', output],
  ['scripts/data/player-phase-six-four.sha256', sha256(output) + '\n'],
];
for (const [file, data] of files) {
  const destination = new URL(file, base);
  if (process.argv.includes('--check')) assert.equal(await readFile(destination, 'utf8'), data, file);
  else await writeFile(destination, data);
  console.log(file, sha256(data));
}
