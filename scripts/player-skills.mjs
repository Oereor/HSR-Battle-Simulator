import { strict as assert } from 'node:assert';

// Profile identities only. No ranks, skill levels, equipment or player snapshots.
// The second MazeNormal on 1415 is the transformed basic used by the profile.
const profiles = [
  [1015, 'archer', 'Archer'], [1306, 'sparkle', '花火', 1], [1412, 'cerydra', '刻律德菈'],
  [1409, 'hyacine', '风堇', 0, 11409, 'ica'], [1407, 'castorice', '遐蝶', 0, 11407, 'netherwing'],
  [1413, 'evernight', '长夜月', 0, 11413, 'evey'], [1415, 'cyrene', '昔涟', 0, 11415, 'demiurge'],
  [1310, 'firefly', '流萤', 1], [1321, 'dahlia', '大丽花'], [1225, 'fugue', '忘归人'],
  [8006, 'harmony-trailblazer', '开拓者·同谐'], [1308, 'acheron', '黄泉'],
  [1507, 'mortenax-blade', '千冶·刃'], [1222, 'lingsha', '灵砂'],
  [1506, 'silver-wolf-lv999', '银狼LV.999'], [1501, 'sparxie', '火花'],
  [1503, 'pearl', '真珠'], [1511, 'aeon-aha', '星神★阿哈'],
  [8007, 'remembrance-trailblazer', '开拓者·记忆', 0, 18007, 'mimi'],
  [8008, 'remembrance-trailblazer', '开拓者·记忆', 0, 18007, 'mimi'],
  [1102, 'seele', '希儿', 1], [1004, 'welt', '瓦尔特', 1],
];
const specialEnergy = new Set([1407, 1415, 1308, 1506, 1511]);
const triggers = {
  Skill01: 'basic', Skill02: 'skill', Skill03: 'ultimate', SkillP01: 'talent', SkillMaze: 'technique',
  Skill21: 'enhancedSkill', Skill04: 'elation', Skill41: 'enhancedElation', Skill11: 'enhancedBasic',
  Skill31: 'enhancedUltimate',
};
const aliases = { 101509: 'end', 130814: 'rain', 130817: 'final', 140811: 'enhancedSkill2', 150709: 'extraSkill', 141506: '141506' };

function number(value) {
  const n = Number(value?.Value ?? value);
  assert(Number.isFinite(n), 'Expected a numeric player parameter');
  return n;
}

function one(rows, field, id) {
  const matches = rows.filter(row => row[field] === id);
  assert.equal(matches.length, 1, `${field}=${id}`);
  return matches[0];
}

function indexed(rows, field) {
  const result = Object.groupBy(rows, row => row[field]);
  for (const group of Object.values(result)) {
    group.sort((a, b) => a.Level - b.Level);
    group.forEach((row, i) => assert.equal(row.Level, i + 1, `${field}=${row[field]} at level ${i + 1}`));
  }
  return result;
}

export async function generateSkills({ table, textMap, selection = profiles, noOrdinaryEnergy = specialEnergy, labels = {} }) {
  const standard = name => [...table(name), ...table(name + 'LD')];
  const avatars = standard('AvatarConfig');
  const enhanced = table('AvatarConfigEnhanced');
  const allTraces = standard('AvatarSkillTreeConfig');
  const allRanks = standard('AvatarRankConfig');
  const allSkills = standard('AvatarSkillConfig');
  const allExRanks = table('AvatarExRankConfig');
  const servants = table('AvatarServantConfig');
  const servantSkills = table('AvatarServantSkillConfig');
  const forms = {};
  for (const [avatarId, id, name, form = 0, servantId, companion] of selection) {
    const base = one(avatars, 'AvatarID', avatarId);
    const matches = row => row.AvatarID === avatarId && (row.EnhancedID ?? 0) === form;
    const active = form ? one(enhanced.filter(matches), 'AvatarID', avatarId) : base;
    const ranks = active.RankIDList.map(rankId => {
      const row = one(allRanks, 'RankID', rankId);
      return { id: rankId, params: row.Param.map(number), delta: row.SkillAddLevelList ?? {} };
    });
    // 4.7.0 AvatarExRankConfig #/2 (130801). Obfuscated names are revision specific.
    const exRanks = Object.fromEntries(allExRanks.filter(r => r.ACCJKGEKHKP === avatarId)
      .map(r => [r.PHFMCACHFIJ, r.NNACKOBKFGE.map(number)]));
    const skillPoints = new Map();
    const traces = {};
    for (const [pointId, rows] of Object.entries(indexed(allTraces.filter(matches), 'PointID'))) {
      traces[pointId] = rows.map(row => {
        for (const skillId of row.LevelUpSkillID) {
          assert.equal(skillPoints.get(skillId) ?? pointId, pointId, `Ambiguous point for ${skillId}`);
          skillPoints.set(skillId, pointId);
        }
        return { promotion: row.AvatarPromotionLimit ?? 0, requires: row.PrePoint, params: row.ParamList.map(number) };
      });
    }
    function skill(id, owned = false) {
      const rows = indexed((owned ? servantSkills : allSkills).filter(row => row.SkillID === id), 'SkillID')[id];
      assert(rows?.length, `Missing skill ${id}`);
      const first = rows[0];
      const key = owned ? String(id) : aliases[id] ?? triggers[first.SkillTriggerKey] ??
        (first.AttackType === 'MazeNormal' ? 'normalAttack' : String(id));
      const levels = rows.map(row => ({
        id, name: textMap[row.SkillName?.Hash ?? row.SkillName] ?? labels[key] ?? '', level: row.Level,
        params: row.ParamList.map(number), toughness: row.ShowStanceList.map(number),
        energy: number(row.SPBase ?? row.SPHitBase ?? 0), energyRatio: number(row.SPMultipleRatio ?? 0),
        cost: number(row.BPNeed ?? 0),
        element: (row.StanceDamageType ?? row.DamageType ?? base.DamageType).toLowerCase(),
      }));
      return { id, key, point: skillPoints.get(id), levels };
    }
    const skills = [];
    const ascension = [];
    const unbound = [];
    for (const skillId of active.SkillList) {
      const entry = skill(skillId);
      if (allSkills.find(row => row.SkillID === skillId).SkillTriggerKey === 'SkillAha') {
        ascension.push(...entry.levels);
      } else if (skillId === 150110) {
        // No LevelUpSkillID in this revision. Do not infer a level from another skill.
        unbound.push(entry);
      } else skills.push(entry);
    }
    let servant;
    if (servantId) {
      const row = one(servants, 'ServantID', servantId);
      servant = {
        id: companion, servantId, hpBase: row.HPBase, speedBase: row.SpeedBase,
        hpInherit: row.HPInherit, speedInherit: row.SpeedInherit, hpSkill: row.HPSkill,
        speedSkill: row.SpeedSkill, skills: row.SkillIDList.map(id => skill(id, true)),
      };
    }
    for (const group of [skills, servant?.skills ?? []]) {
      assert.equal(new Set(group.map(s => s.key)).size, group.length, `Skill key collision on ${id}`);
      for (const s of group) assert(s.point || s.levels.length === 1, `Missing point for ${s.id}`);
    }
    forms[`${avatarId}/${form}`] = {
      id, name, path: base.AvatarBaseType, element: base.DamageType.toLowerCase(),
      energyMax: noOrdinaryEnergy.has(avatarId) ? undefined : number(active.SPNeed),
      skills, ascension, unbound, ranks, exRanks, traces, servant,
    };
  }
  return { avatars: [...avatars, ...enhanced].map(a => `${a.AvatarID}/${a.EnhancedID ?? 0}`), forms };
}
