import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Run with Node 24: node --experimental-transform-types scripts/extract-wave-one.mjs.
// Normal builds and replays read only the generated JSON.
const simulatorRoot = fileURLToPath(new URL('../', import.meta.url));
const databaseRoot = resolve(simulatorRoot, '../HSR-Database');
const upstreamRoot = resolve(simulatorRoot, '../TurnBasedGameData');
const snapshotPath = join(simulatorRoot, 'static/Archer-Sparkle-Cerydra-Hyacine.json');
const outputPath = join(simulatorRoot, 'src/battle/data/wave-one.json');
const generatedRoot = join(databaseRoot, 'src/lib/generated');
const groupId = 1036;
const encounterId = 5512;
const stageId = 30126122;
const difficulty = 3;
const wave = 1;
const team = [
  { id: 'archer', avatarId: 1015, name: 'Archer', coneId: 23046 },
  { id: 'sparkle', avatarId: 1306, name: '花火', coneId: 21018 },
  { id: 'cerydra', avatarId: 1412, name: '刻律德菈', coneId: 21046 },
  { id: 'hyacine', avatarId: 1409, name: '风堇', coneId: 23042 },
];
const enemyIds = [
  ['unicorn', 402302001], ['griffin', 402301001],
];
const elements = ['physical', 'fire', 'ice', 'thunder', 'wind', 'quantum', 'imaginary'];

// Node's type stripping loads the upstream pure TypeScript without building that repository.
// Resolve only the sibling source's relative emitted-JS imports to their TS counterparts.
const sourceRoots = [databaseRoot, simulatorRoot].map(
  (path) => pathToFileURL(path.replace(/[\\/]?$/, '/')).href,
);
registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      if (error.code === 'ERR_MODULE_NOT_FOUND' && specifier.startsWith('.') &&
          specifier.endsWith('.js') && sourceRoots.some((root) => context.parentURL?.startsWith(root))) {
        return nextResolve(`${specifier.slice(0, -3)}.ts`, context);
      }
      throw error;
    }
  },
});

const importSource = (root, path) => import(pathToFileURL(join(root, path)).href);
const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'));
const readTable = async (name) => JSON.parse(
  await readFile(join(upstreamRoot, 'ExcelOutput', `${name}.json`), 'utf8'),
  (key, value, context) => typeof value === 'number' &&
    (key === 'Hash' || key === 'Value' || !Number.isSafeInteger(value)) ? context.source : value,
);
const sha256 = (contents) => createHash('sha256').update(contents).digest('hex');
const revision = (root) => execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const requireEntry = (value, description) => {
  assert.notEqual(value, undefined, description);
  assert.notEqual(value, null, description);
  return value;
};
const requireOne = (items, predicate, description) => {
  const matches = items.filter(predicate);
  assert.equal(matches.length, 1, description);
  return matches[0];
};
const decimal = (value, description) => {
  const raw = typeof value === 'object' && value !== null ? value.Value : value;
  assert(typeof raw === 'number' || (typeof raw === 'string' && raw.trim()), description);
  const result = Number(raw);
  assert(Number.isFinite(result), description);
  return result;
};
const numberList = (items = []) => items.map((item) => decimal(item, 'Expected a configured number'));
const localized = (map, value) => {
  if (!value) return '';
  return typeof value === 'object' ? (map[String(value.Hash)] ?? '') : (map[value] ?? '');
};

const [
  { decodeEnkaResponse }, { adaptEnkaProfile },
  { collectPropertyContributions, synthesizePlayerCharacter },
  { assertPlayerRuntimeData }, { resolveEnemyVariantStats },
  { createStatSeedFromPropertyContributions }, { evaluateStats },
] = await Promise.all([
  importSource(databaseRoot, 'api/_player/enka/decode.ts'),
  importSource(databaseRoot, 'api/_player/enka/adapter.ts'),
  importSource(databaseRoot, 'src/lib/player/stat-synthesis.ts'),
  importSource(databaseRoot, 'src/lib/player/runtime-data.ts'),
  importSource(databaseRoot, 'scripts/data/enemy-detail.ts'),
  importSource(simulatorRoot, 'src/stat/database-seed.ts'),
  importSource(simulatorRoot, 'src/stat/evaluate.ts'),
]);
const runtimePath = join(generatedRoot, 'runtime/player.json');
const mocPath = join(generatedRoot, 'views/zh-CN/endgame/moc.json');
const [snapshot, runtimeFile, mocFile, manifest, lock, textMap] = await Promise.all([
  readFile(snapshotPath), readFile(runtimePath), readFile(mocPath),
  readJson(join(generatedRoot, 'manifest.json')),
  readJson(join(databaseRoot, 'upstream.lock.json')),
  readJson(join(upstreamRoot, 'TextMap/TextMapCHS.json')),
]);
const runtime = JSON.parse(runtimeFile.toString('utf8'));
assertPlayerRuntimeData(runtime);
const upstreamCommit = revision(upstreamRoot);
assert.equal(upstreamCommit, lock.turnBasedGameData.commit, 'Upstream revision must match Database lock');
assert.equal(upstreamCommit, manifest.sourceCommit, 'Generated data must match the pinned upstream revision');
const playerRuntimeSha256 = sha256(runtimeFile);
assert.equal(playerRuntimeSha256, manifest.artifacts['runtime/player.json'].sha256,
  'Generated Player Runtime must match the Database manifest');

const tables = Object.fromEntries(await Promise.all([
  'AvatarConfig', 'AvatarConfigLD', 'AvatarConfigEnhanced', 'AvatarSkillConfig',
  'AvatarSkillConfigLD', 'AvatarSkillTreeConfig', 'AvatarSkillTreeConfigLD',
  'AvatarRankConfig', 'AvatarRankConfigLD', 'EquipmentSkillConfig', 'RelicSetSkillConfig',
  'RelicSetBonusValue', 'AvatarServantConfig', 'AvatarServantSkillConfig', 'MonsterConfig',
  'MonsterTemplateConfig', 'HardLevelGroup', 'EliteGroup', 'MonsterSkillConfig',
].map(async (name) => [name, await readTable(name)])));
const avatars = [...tables.AvatarConfig, ...tables.AvatarConfigLD];
const avatarSkills = [...tables.AvatarSkillConfig, ...tables.AvatarSkillConfigLD];
const traceRows = [...tables.AvatarSkillTreeConfig, ...tables.AvatarSkillTreeConfigLD];
const rankRows = [...tables.AvatarRankConfig, ...tables.AvatarRankConfigLD];
const playableSkillKeys = {
  Skill01: 'basic', Skill02: 'skill', Skill03: 'ultimate',
  SkillP01: 'talent', SkillMaze: 'technique', Skill21: 'end',
};

function effectLevel(build, trace, skillId) {
  let result = trace.rawLevel;
  for (const [rank, effects] of Object.entries(runtime.eidolonSkillLevels[build.avatarId] ?? {})) {
    if (Number(rank) <= build.eidolon)
      result += effects.find((entry) => Number(entry.skillId) === skillId)?.levelDelta ?? 0;
  }
  return result;
}

function skillRow(build, skillTable, skillId) {
  const maximum = requireEntry(skillTable.find((item) => item.SkillID === skillId), `Missing skill ${skillId}`);
  const trace = build.traces.find(
    (point) => runtime.traces[point.pointId]?.skillIds.includes(String(skillId)),
  );
  const level = trace ? effectLevel(build, trace, skillId) : 1;
  if (!trace && (maximum.MaxLevel ?? 1) > 1)
    throw new Error(`Skill ${skillId} has no level in build ${build.avatarId}`);
  return requireOne(skillTable, (item) => item.SkillID === skillId && item.Level === level,
    `Missing skill ${skillId} at level ${level}`);
}

function skillData(row, element) {
  const attackType = row.AttackType ?? '';
  return {
    id: row.SkillID,
    name: localized(textMap, row.SkillName),
    description: localized(textMap, row.SkillDesc),
    level: row.Level ?? 1,
    params: numberList(row.ParamList),
    toughness: numberList(row.ShowStanceList),
    energy: decimal(row.SPBase ?? row.SPHitBase ?? 0, 'Skill energy'),
    energyRatio: decimal(row.SPMultipleRatio ?? 0, 'Skill energy multiplier'),
    cost: decimal(row.BPNeed ?? 0, 'Skill point cost'),
    attackType,
    element: (row.StanceDamageType ?? row.DamageType ?? element).toLowerCase(),
  };
}

function setData(setId, count) {
  return {
    id: Number(setId), count,
    bonuses: tables.RelicSetSkillConfig
      .filter((entry) => String(entry.SetID) === setId && entry.RequireNum <= count)
      .map((entry) => ({
        required: entry.RequireNum, ability: entry.AbilityName,
        params: numberList(entry.AbilityParamList),
      })),
    thresholds: tables.RelicSetBonusValue.filter((entry) => String(entry.SetID) === setId)
      .map((entry) => ({
        property: entry.Property, threshold: decimal(entry.Threshold, 'Relic set threshold'),
        value: decimal(entry.BonusValue, 'Relic set threshold bonus'),
      })),
  };
}

const profile = adaptEnkaProfile(decodeEnkaResponse(JSON.parse(snapshot.toString('utf8'))));
const players = team.map((identity) => {
  const { id, avatarId, name, coneId } = identity;
  const build = requireOne(profile.characters, (entry) => Number(entry.avatarId) === avatarId,
    `Missing or ambiguous build ${avatarId}`);
  const avatar = requireOne(avatars, (row) => row.AvatarID === avatarId, `Avatar ${avatarId}`);
  const form = build.enhancedId ?? 0;
  const active = form ? requireOne(tables.AvatarConfigEnhanced,
    (row) => row.AvatarID === avatarId && row.EnhancedID === form, `Avatar form ${avatarId}:${form}`) : avatar;
  const lightCone = requireEntry(build.lightCone, `Missing Light Cone for ${avatarId}`);
  assert.equal(Number(lightCone.lightConeId), coneId, `Unexpected Light Cone for ${avatarId}`);
  assert.equal(build.relics.length, 6, `Expected six relics for ${avatarId}`);
  assert.equal(new Set(build.relics.map((relic) => relic.type)).size, 6, `Duplicate relic slot for ${avatarId}`);
  const coneSkill = requireOne(tables.EquipmentSkillConfig,
    (row) => row.SkillID === coneId && row.Level === lightCone.superimposition,
    `Light Cone ${coneId} rank ${lightCone.superimposition}`);
  const sets = new Map();
  for (const relic of build.relics) {
    const set = requireEntry(runtime.relics[relic.tid], `Unknown relic ${relic.tid}`).setId;
    sets.set(set, (sets.get(set) ?? 0) + 1);
  }
  const { contributions, diagnostics } = collectPropertyContributions(build, runtime);
  assert.deepEqual(diagnostics, [], `Unresolved attributes for ${avatarId}`);
  const result = synthesizePlayerCharacter(build, runtime);
  assert.equal(result.status, 'complete', `Failed upstream stat synthesis for ${avatarId}`);
  const seed = createStatSeedFromPropertyContributions(id, contributions);
  const frame = evaluateStats([seed]);
  const white = {};
  for (const stat of ['hp', 'atk', 'def', 'spd']) {
    const value = frame.read({ entity: id, stat, view: 'white' });
    const upstreamWhite = contributions.filter((item) => ({
      hp: 'BaseHP', atk: 'BaseAttack', def: 'BaseDefence', spd: 'BaseSpeed',
    })[stat] === item.propertyType).reduce((sum, item) => sum + item.value, 0);
    assert.equal(value, upstreamWhite, `White ${stat} mismatch for ${avatarId}`);
    white[stat] = value;
  }
  for (const [stat, expected] of Object.entries(result.values))
    assert.equal(frame.read({ entity: id, stat, view: 'effective' }), expected,
      `Effective ${stat} mismatch for ${avatarId}`);
  const skills = Object.fromEntries(active.SkillList.map((skillId) => {
    const row = skillRow(build, avatarSkills, skillId);
    const key = playableSkillKeys[row.SkillTriggerKey] ?? (row.AttackType === 'MazeNormal' ? 'normalAttack' : String(skillId));
    return [key, skillData(row, avatar.DamageType)];
  }));
  const traceParameters = Object.fromEntries(build.traces.map((trace) => {
    const row = requireOne(traceRows, (entry) => Number(trace.pointId) === entry.PointID &&
      (entry.EnhancedID ?? 0) === form && trace.rawLevel === entry.Level,
    `Unknown trace ${trace.pointId} at level ${trace.rawLevel} for ${avatarId}`);
    return [trace.pointId, numberList(row.ParamList)];
  }));
  const ranks = Object.fromEntries(active.RankIDList.slice(0, build.eidolon).map((rankId) => [
    String(rankId), numberList(requireOne(rankRows, (entry) => rankId === entry.RankID, `Rank ${rankId}`).Param),
  ]));
  return {
    id, avatarId, name, level: build.level, promotion: build.promotion, eidolon: build.eidolon,
    form, energyMax: decimal(active.SPNeed, 'Ultimate energy'), element: avatar.DamageType.toLowerCase(),
    path: avatar.AvatarBaseType,
    properties: contributions, white, stats: result.values, skills, ranks, traceParameters,
    traces: build.traces, relics: build.relics,
    lightCone: {
      id: coneId, rank: lightCone.superimposition, level: lightCone.level, promotion: lightCone.promotion,
      name: localized(textMap, coneSkill.SkillName), params: numberList(coneSkill.ParamList),
    },
    relicSets: [...sets].map(([setId, count]) => setData(setId, count)),
  };
});

const encounter = requireOne(
  requireOne(JSON.parse(mocFile.toString('utf8')).groups, (entry) => entry.groupId === groupId,
    `Group ${groupId}`).encounters,
  (entry) => entry.configId === encounterId, `Encounter ${encounterId}`,
);
const stage = requireOne(
  requireOne(encounter.battles, (entry) => entry.slot === 2, 'Battle slot 2').stages,
  (entry) => entry.stageId === stageId && entry.hardLevelGroup === difficulty, `Stage ${stageId}`,
);
const occurrence = requireOne(stage.waveModel.waves, (entry) => entry.wave === wave, `Wave ${wave}`);
const hard = requireOne(tables.HardLevelGroup,
  (entry) => entry.HardLevelGroup === difficulty && entry.Level === stage.level, 'Stage difficulty');
const exact = (field, context) => {
  assert.equal(field.status, 'resolved', context);
  return decimal(field.value, context);
};

function enemyData(id, marker, eliteId, hp) {
  const config = requireOne(tables.MonsterConfig, (row) => row.MonsterID === marker.monsterId,
    `Monster ${marker.monsterId}`);
  const template = requireOne(tables.MonsterTemplateConfig, (row) => row.MonsterTemplateID === marker.monsterTemplateId,
    `Monster template ${marker.monsterTemplateId}`);
  const elite = requireOne(tables.EliteGroup, (row) => row.EliteGroup === eliteId, `Elite ${eliteId}`);
  const [stats] = resolveEnemyVariantStats(template, config, [hard], elite).levels;
  const exactHp = decimal(hp, 'Contextual HP');
  const spd = decimal(marker.speed.configuredValue, 'Contextual SPD');
  const toughness = decimal(marker.toughness.internalStance.resolvedInternal, 'Contextual internal toughness');
  assert.equal(exact(stats.hp, 'Resolved HP'), exactHp);
  assert.equal(exact(stats.speed, 'Resolved SPD'), spd);
  assert.equal(exact(stats.toughness, 'Resolved displayed toughness') * 3, toughness);
  assert.equal(config.OverrideSkillParams?.length ?? 0, 0, 'Apply variant skill overrides before generating');
  const resistances = Object.fromEntries(elements.map((element) => [
    element, decimal(config.DamageTypeResistance?.find((entry) => entry.DamageType.toLowerCase() === element)?.Value ?? 0,
      'Configured resistance'),
  ]));
  return {
    id, monsterId: marker.monsterId, templateId: marker.monsterTemplateId, name: marker.name, rank: template.Rank,
    level: stage.level, hp: exactHp, spd, toughness, eliteId, difficulty,
    atk: exact(stats.attack, 'Enemy ATK'), def: exact(stats.defence, 'Enemy DEF'),
    effectRes: exact(stats.effectResistance, 'Effect RES'), effectHit: exact(stats.effectHit, 'Effect hit'),
    resistances, weaknesses: config.StanceWeakList.map((type) => type.toLowerCase()),
    debuffRes: Object.fromEntries((config.DebuffResist ?? []).map((entry) => [entry.Key, decimal(entry.Value, 'Status resist')])),
    skills: Object.fromEntries(config.SkillList.map((skillId) => {
      const row = requireOne(tables.MonsterSkillConfig, (entry) => entry.SkillID === skillId, `Enemy skill ${skillId}`);
      return [String(skillId), skillData(row, '')];
    })),
  };
}

const enemies = enemyIds.map(([id, monsterId], index) => {
  const marker = requireEntry(occurrence.enemies[index], `Enemy slot ${index + 1}`);
  assert.equal(marker.monsterId, monsterId, 'Stage enemy order changed');
  assert.equal(marker.hp.final.status, 'resolved');
  return enemyData(id, marker, marker.hp.eliteGroupId, marker.hp.final.maxHpPerBar);
});
const griffin = occurrence.enemies[1];
const summonMarker = requireOne(griffin.summonTargets, (entry) => entry.monsterId === 402201001, 'Griffin summon');
const [eliteCandidate] = summonMarker.context.eliteCandidates;
assert.equal(summonMarker.context.eliteCandidates.length, 1, 'Expected fixed summon elite context');
assert.equal(summonMarker.context.level, stage.level);
assert.equal(summonMarker.context.hardLevelGroup, difficulty);
assert.equal(summonMarker.hp.status, 'configured');
const summon = enemyData('eagle', summonMarker, eliteCandidate.id, summonMarker.hp.phases[0].maxHp);

const servantRow = requireOne(tables.AvatarServantConfig, (row) => row.ServantID === 11409, 'Little Ica');
const hyacine = requireOne(profile.characters, (row) => row.avatarId === '1409', 'Hyacine build');
const servant = {
  id: 'ica', servantId: servantRow.ServantID, name: localized(textMap, servantRow.ServantName),
  level: hyacine.level, hpInherit: servantRow.HPInherit, speedInherit: servantRow.SpeedInherit,
  skills: Object.fromEntries(servantRow.SkillIDList.map((skillId) => [
    String(skillId), skillData(skillRow(hyacine, tables.AvatarServantSkillConfig, skillId), 'wind'),
  ])),
};
const payload = {
  version: 'moc-1036-5512-2-wave-1',
  provenance: {
    databaseCommit: revision(databaseRoot), upstreamCommit, gameVersion: manifest.gameVersionFull,
    snapshotSha256: sha256(snapshot), playerRuntimeSha256, mocSha256: sha256(mocFile),
    mode: 'moc', groupId, encounterId, stageId, difficulty, slot: 2, wave,
    turbulenceId: encounter.memoryTurbulence?.buff.id,
  },
  players, enemies, summon, servant,
};
await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(payload, null, 2)}\n`);
console.log('Extracted four builds, two stage enemies, the griffin summon and Little Ica.');
