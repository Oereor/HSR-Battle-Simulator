import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempDisposableSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

// Run with Node 24. Use --scenario remembrance or --scenario break for two-wave fixtures.
// Normal builds and replays read only the generated JSON.
const simulatorRoot = fileURLToPath(new URL('../', import.meta.url));
const { values: args } = parseArgs({
  options: {
    scenario: { type: 'string', default: 'archer' },
    database: { type: 'string' }, upstream: { type: 'string' },
    input: { type: 'string' },
    'check-equivalent': { type: 'boolean' },
    check: { type: 'boolean' },
  },
});
assert(['archer', 'remembrance', 'break', 'acheron', 'elation'].includes(args.scenario), 'Expected --scenario archer, remembrance, break, acheron or elation');
const acheron = args.scenario === 'acheron';
const elation = args.scenario === 'elation';
const currentSeason = elation || acheron || args.scenario === 'break';
const equivalent = args['check-equivalent'];
if (equivalent) {
  assert(currentSeason && args.input && args.check, 'Use --check-equivalent with --scenario break --input file --check');
}
// Compare locked upstream JSON as LF even on autocrlf checkouts. Never rewrite the source.
async function readUpstream(path) {
  const bytes = await readFile(path);
  return equivalent || elation || acheron ? Buffer.from(bytes.toString('utf8').replaceAll('\r\n', '\n')) : bytes;
}
const remembrance = args.scenario === 'remembrance';
const snapshotPath = args.input ? resolve(args.input) : join(simulatorRoot,
  elation ? 'static/sw999-team-config.json' : acheron ? 'static/acheron-team-config.json' : currentSeason ? '../Codex-Prompt/Battle-Simulator-Character-Config/Enka-2026-12-14.json' : 'static/Enka.json');
const dataRoot = join(simulatorRoot, 'src/battle/data');
const waveOnePath = join(dataRoot, 'wave-one.json');
const outputPath = currentSeason ? join(dataRoot, args.scenario + '-moc.json') : remembrance ? join(dataRoot, 'remembrance-moc.json') : waveOnePath;
const database = resolve(args.database ?? join(simulatorRoot, '../HSR-Database'));
const upstreamRoot = resolve(args.upstream ?? join(simulatorRoot, '../TurnBasedGameData'));
const generatedRoot = join(database, 'src/lib/generated');
const lockPath = currentSeason ? 'scripts/' + args.scenario + '.lock.json' : 'scripts/scenario.lock.json';
const pinned = JSON.parse(await readFile(join(simulatorRoot, lockPath), 'utf8'));
// Extract tracked source only. Generated artifacts are checked separately below.
await mkdir(join(simulatorRoot, 'dist'), { recursive: true });
const sources = mkdtempDisposableSync(join(simulatorRoot, 'dist/database-'));
process.once('exit', () => sources.remove());
const databaseRoot = sources.path;
const archive = execFileSync('git', ['-C', database, 'archive', '--format=tar', pinned.databaseCommit,
  'api/_player', 'src/lib', 'scripts/data', 'package.json', 'upstream.lock.json'], { maxBuffer: 64 * 1024 * 1024 });
execFileSync('tar', ['-xf', '-'], { cwd: databaseRoot, input: archive });
const groupId = currentSeason ? pinned.groupId : 1036;
const encounterId = currentSeason ? pinned.encounterId : 5512;
const stageId = currentSeason ? pinned.stageId : 30126122;
const slot = currentSeason ? pinned.slot : 2;
const difficulty = 3;
const wave = 1;
const archerTeam = [
  { id: 'archer', avatarId: 1015, name: 'Archer', coneId: 23046, skillKeys: { 101509: 'end' } },
  { id: 'sparkle', avatarId: 1306, name: '花火', coneId: 21018 },
  { id: 'cerydra', avatarId: 1412, name: '刻律德菈', coneId: 21046 },
  { id: 'hyacine', avatarId: 1409, name: '风堇', coneId: 23042 },
];
const remembranceTeam = [
  {
    id: 'castorice', avatarId: 1407, name: '遐蝶', coneId: 23040, slot: 1,
    servantId: 11407, servant: 'netherwing', specialUltimate: true,
  },
  { id: 'evernight', avatarId: 1413, name: '长夜月', coneId: 23049, slot: 2, servantId: 11413, servant: 'evey' },
  { id: 'hyacine', avatarId: 1409, name: '风堇', coneId: 23042, slot: 3, servantId: 11409, servant: 'ica' },
  {
    id: 'cyrene', avatarId: 1415, name: '昔涟', coneId: 24005, slot: 4,
    servantId: 11415, servant: 'demiurge', specialUltimate: true,
  },
];
const breakPlayers = [
  { id: 'firefly', avatarId: 1310, name: '流萤', coneId: 23025, slot: 1 },
  { id: 'dahlia', avatarId: 1321, name: '大丽花', coneId: 21015, slot: 2 },
  { id: 'fugue', avatarId: 1225, name: '忘归人', coneId: 24003, slot: 3 },
  { id: 'harmony-trailblazer', avatarId: 8006, name: '开拓者·同谐', coneId: 21056, slot: 4 },
];
const acheronPlayers = [
  { id: 'acheron', avatarId: 1308, name: '黄泉', coneId: 21044, slot: 1, specialUltimate: true,
    skillKeys: { 130814: 'rain', 130817: 'final' } },
  { id: 'sparkle', avatarId: 1306, name: '花火', coneId: 21018, slot: 2 },
  { id: 'mortenax-blade', avatarId: 1507, name: '千冶·刃', coneId: 22000, slot: 3, skillKeys: { 150709: 'extraSkill' } },
  { id: 'lingsha', avatarId: 1222, name: '灵砂', coneId: 21021, slot: 4 },
];
const elationPlayers = [
  { id: 'silver-wolf-lv999', avatarId: 1506, name: '银狼LV.999', coneId: 23057, slot: 1, specialUltimate: true },
  { id: 'sparxie', avatarId: 1501, name: '火花', coneId: 23053, slot: 2, unbound: [150110] },
  { id: 'pearl', avatarId: 1503, name: '真珠', coneId: 23054, slot: 4 },
  { id: 'aeon-aha', avatarId: 1511, name: '星神★阿哈', coneId: 21064, slot: 3, specialUltimate: true },
];
const team = elation ? elationPlayers : acheron ? acheronPlayers : currentSeason ? breakPlayers : remembrance ? remembranceTeam : archerTeam;
const enemyIds = [
  ['unicorn', 402302001], ['griffin', 402301001],
];
const elements = ['physical', 'fire', 'ice', 'thunder', 'wind', 'quantum', 'imaginary'];

// Node's type stripping loads the upstream pure TypeScript without building that repository.
// Resolve only the sibling source's relative emitted-JS imports to their TS counterparts.
const sourceRoots = [databaseRoot, simulatorRoot].map(
  (path) => pathToFileURL(path.replace(/[\\/]?$/, '/')).href,
);
const dependency = JSON.parse(await readFile(join(database, 'node_modules/lossless-json/package.json'), 'utf8'));
assert.equal(dependency.version, pinned.losslessJson, 'node_modules/lossless-json/version');
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'lossless-json' && context.parentURL?.startsWith(sourceRoots[0])) {
      return nextResolve(specifier, { ...context, parentURL: pathToFileURL(join(database, 'package.json')).href });
    }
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
const parseTable = (contents) => JSON.parse(
  contents.toString('utf8'),
  (key, value, context) => typeof value === 'number' &&
    (key === 'Hash' || key === 'Value' || !Number.isSafeInteger(value)) ? context.source : value,
);
const sha256 = (contents) => createHash('sha256').update(contents).digest('hex');
const revision = (root) => execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
for (const [file, expected] of Object.entries(pinned.composition)) {
  const source = await readFile(join(simulatorRoot, file), 'utf8');
  assert.equal(sha256(source.replaceAll('\r\n', '\n')), expected, file);
}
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
  { assertPlayerRuntimeData }, { resolveEnemyVariantStats }, { effectiveSkillParams },
  { createStatSeedFromPropertyContributions }, { evaluateStats },
] = await Promise.all([
  importSource(databaseRoot, 'api/_player/enka/decode.ts'),
  importSource(databaseRoot, 'api/_player/enka/adapter.ts'),
  importSource(databaseRoot, 'src/lib/player/stat-synthesis.ts'),
  importSource(databaseRoot, 'src/lib/player/runtime-data.ts'),
  importSource(databaseRoot, 'scripts/data/enemy-detail.ts'),
  importSource(databaseRoot, 'scripts/data/enemy-skill-params.ts'),
  importSource(simulatorRoot, 'src/stat/database-seed.ts'),
  importSource(simulatorRoot, 'src/stat/evaluate.ts'),
]);
const runtimePath = join(generatedRoot, 'runtime/player.json');
const mocPath = join(generatedRoot, 'views/zh-CN/endgame/moc.json');
const [snapshot, runtimeFile, mocFile, manifest, lock, textMapFile] = await Promise.all([
  readFile(snapshotPath), readFile(runtimePath), readFile(mocPath),
  readJson(join(generatedRoot, 'manifest.json')),
  readJson(join(databaseRoot, 'upstream.lock.json')),
  readUpstream(join(upstreamRoot, 'TextMap/TextMapCHS.json')),
]);
if (currentSeason && !equivalent) assert.equal(sha256(snapshot), pinned.snapshotSha256, 'Unexpected team snapshot');
const textMap = JSON.parse(textMapFile.toString('utf8'));
const runtime = JSON.parse(runtimeFile.toString('utf8'));
assertPlayerRuntimeData(runtime);
const upstreamCommit = revision(upstreamRoot);
assert.equal(upstreamCommit, lock.turnBasedGameData.commit, 'Upstream revision must match Database lock');
assert.equal(upstreamCommit, manifest.sourceCommit, 'Generated data must match the pinned upstream revision');
const playerRuntimeSha256 = sha256(runtimeFile);
assert.equal(playerRuntimeSha256, manifest.artifacts['runtime/player.json'].sha256,
  'Generated Player Runtime must match the Database manifest');
const mocSha256 = sha256(mocFile);
assert.equal(mocSha256, manifest.artifacts['views/zh-CN/endgame/moc.json'].sha256,
  'Generated Memory of Chaos data must match the Database manifest');

const tableFiles = await Promise.all([
  'AvatarConfig', 'AvatarConfigLD', 'AvatarConfigEnhanced', 'AvatarSkillConfig',
  'AvatarSkillConfigLD', 'AvatarSkillTreeConfig', 'AvatarSkillTreeConfigLD',
  'AvatarRankConfig', 'AvatarRankConfigLD', 'EquipmentSkillConfig', 'RelicSetSkillConfig',
  'RelicSetBonusValue', 'AvatarServantConfig', 'AvatarServantSkillConfig', 'MonsterConfig',
  'MonsterTemplateConfig', 'HardLevelGroup', 'EliteGroup', 'MonsterSkillConfig',
  ...(elation ? ['ChallengeMazeTierce', 'BattleEventSkillConfig'] : []),
  ...(acheron || elation ? ['AvatarExRankConfig'] : []),
  ...(currentSeason ? ['EquipmentConfig', 'BattleEventConfig', 'StageConfig', 'ChallengeMazeConfig', 'ChallengeGroupConfig'] : []),
  ...(remembrance ? ['EquipmentConfig', 'BattleEventConfig', 'BattleEventSkillConfig', 'ElationBasicLevelDamage', 'StageConfig'] : []),
].map(async (name) => [name, await readUpstream(join(upstreamRoot, 'ExcelOutput', `${name}.json`))]));
const tables = Object.fromEntries(tableFiles.map(([name, file]) => [name, parseTable(file)]));
const avatars = [...tables.AvatarConfig, ...tables.AvatarConfigLD];
const avatarSkills = [...tables.AvatarSkillConfig, ...tables.AvatarSkillConfigLD];
const traceRows = [...tables.AvatarSkillTreeConfig, ...tables.AvatarSkillTreeConfigLD];
const rankRows = [...tables.AvatarRankConfig, ...tables.AvatarRankConfigLD];
const playableSkillKeys = {
  Skill01: 'basic', Skill02: 'skill', Skill03: 'ultimate',
  SkillP01: 'talent', SkillMaze: 'technique', Skill21: 'enhancedSkill',
  ...(elation ? { Skill04: 'elation', Skill41: 'enhancedElation' } : {}),
  Skill11: 'enhancedBasic', Skill31: 'enhancedUltimate',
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

function skillData(row, element, params = row.ParamList) {
  const attackType = row.AttackType ?? '';
  return {
    id: row.SkillID,
    name: localized(textMap, row.SkillName),
    description: localized(textMap, row.SkillDesc),
    level: row.Level ?? 1,
    params: numberList(params),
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

let rawSnapshot;
try {
  rawSnapshot = JSON.parse(snapshot.toString('utf8'));
} catch {
  throw new Error('The local Enka snapshot is not valid JSON.');
}
const { characters } = adaptEnkaProfile(decodeEnkaResponse(rawSnapshot));
const selectedBuilds = new Map();
const players = team.map(identity => {
  const build = requireOne(characters, entry => Number(entry.avatarId) === identity.avatarId,
    `Missing or ambiguous build ${identity.avatarId}`);
  selectedBuilds.set(identity.id, build);
  return normalizePlayer(identity, build);
});

function normalizePlayer(identity, build) {
  const { id, avatarId, name, coneId } = identity;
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
  const coneConfig = remembrance || currentSeason ? requireOne(tables.EquipmentConfig,
    (row) => row.EquipmentID === coneId, `Light Cone ${coneId}`) : undefined;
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
  const ascension = elation ? avatarSkills.filter(row => row.SkillID === avatarId * 100 + 29)
    .map(row => skillData(row, avatar.DamageType)) : [];
  const unboundSkills = avatarSkills.filter(row => identity.unbound?.includes(row.SkillID))
    .map(row => skillData(row, avatar.DamageType));
  const bound = active.SkillList.filter(id => !identity.unbound?.includes(id) && !ascension.some(row => row.id === id));
  const skills = Object.fromEntries(bound.map((skillId) => {
    const row = skillRow(build, avatarSkills, skillId);
    const key = identity.skillKeys?.[skillId] ?? playableSkillKeys[row.SkillTriggerKey] ??
      (row.AttackType === 'MazeNormal' ? 'normalAttack' : String(skillId));
    return [key, skillData(row, avatar.DamageType)];
  }));
  const traceParameters = Object.fromEntries(build.traces.map((trace) => {
    const row = requireOne(traceRows, (entry) => Number(trace.pointId) === entry.PointID &&
      (entry.EnhancedID ?? 0) === form && trace.rawLevel === entry.Level,
    `Unknown trace ${trace.pointId} at level ${trace.rawLevel} for ${avatarId}`);
    return [trace.pointId, numberList(row.ParamList)];
  }));
  const unlocked = active.RankIDList.slice(0, build.eidolon).map(rankId =>
    requireOne(rankRows, entry => rankId === entry.RankID, `Rank ${rankId}`));
  const ranks = Object.fromEntries(unlocked.map(row => [String(row.RankID), numberList(row.Param)]));
  // Lower ranks can reuse the generated skills only up to the last skill level increase.
  const minimumSkillEidolon = unlocked.findLastIndex(row =>
    Object.keys(row.SkillAddLevelList ?? {}).some(id => active.SkillList.includes(Number(id)))) + 1;
  const exRanks = acheron || elation ? Object.fromEntries((requireOne(rawSnapshot.detailInfo.avatarDetailList,
    row => row.avatarId === avatarId, 'Raw avatar').exRankList ?? []).map(key => {
    const row = requireOne(tables.AvatarExRankConfig, entry =>
      entry.PHFMCACHFIJ === key && entry.ACCJKGEKHKP === avatarId, 'Ex rank ' + key);
    return [key, numberList(row.NNACKOBKFGE)];
  })) : {};
  const energy = identity.specialUltimate
    ? { configuredSpNeed: active.SPNeed === undefined ? undefined : decimal(active.SPNeed, 'Configured SPNeed') }
    : { energyMax: decimal(active.SPNeed, 'Ultimate energy') };
  return {
    id, avatarId, name, level: build.level, promotion: build.promotion, eidolon: build.eidolon,
    form, ...energy, ...(Object.keys(exRanks).length ? { exRanks } : {}), element: avatar.DamageType.toLowerCase(),
    path: avatar.AvatarBaseType,
    ...(identity.slot === undefined ? {} : { slot: identity.slot }),
    ...(currentSeason ? { minimumSkillEidolon } : {}),
    ...(elation ? { ascension, unboundSkills } : {}),
    properties: contributions, white, stats: result.values, skills, ranks, traceParameters,
    traces: build.traces, relics: build.relics,
    lightCone: {
      id: coneId, rank: lightCone.superimposition, level: lightCone.level, promotion: lightCone.promotion,
      name: localized(textMap, coneConfig?.EquipmentName ?? coneSkill.SkillName), params: numberList(coneSkill.ParamList),
      ...(coneConfig ? { path: coneConfig.AvatarBaseType, ability: coneSkill.AbilityName } : {}),
    },
    relicSets: [...sets].map(([setId, count]) => setData(setId, count)),
  };
}

const group = requireOne(JSON.parse(mocFile.toString('utf8')).groups, (entry) => entry.groupId === groupId,
  `Group ${groupId}`);
const encounter = requireOne(
  group.encounters,
  (entry) => entry.configId === encounterId, `Encounter ${encounterId}`,
);
const stage = requireOne(
  requireOne(encounter.battles, (entry) => entry.slot === slot, `Battle slot ${slot}`).stages,
  (entry) => entry.stageId === stageId && entry.hardLevelGroup === difficulty, `Stage ${stageId}`,
);
const waveOccurrence = (number) => requireOne(stage.waveModel.waves, (entry) => entry.wave === number, `Wave ${number}`);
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
  const exactHp = hp === undefined ? exact(stats.hp, 'Template HP') : decimal(hp, 'Contextual HP');
  const spd = marker.speed ? decimal(marker.speed.configuredValue, 'Contextual SPD') : exact(stats.speed, 'Summon SPD');
  const noBar = marker.toughness?.internalStance.reason === 'missing-base' && !template.StanceBase;
  const toughness = !marker.toughness ? exact(stats.toughness, 'Summon toughness') * 3 : noBar ? 0 : decimal(marker.toughness.internalStance.resolvedInternal, 'Contextual internal toughness');
  assert.equal(exact(stats.hp, 'Resolved HP'), exactHp);
  assert.equal(exact(stats.speed, 'Resolved SPD'), spd);
  if (!noBar) assert.equal(exact(stats.toughness, 'Resolved displayed toughness') * 3, toughness);
  const resistances = Object.fromEntries(elements.map((element) => [
    element, decimal(config.DamageTypeResistance?.find((entry) => entry.DamageType.toLowerCase() === element)?.Value ?? 0,
      'Configured resistance'),
  ]));
  return {
    id, monsterId: marker.monsterId, templateId: marker.monsterTemplateId, name: marker.name, rank: template.Rank,
    level: stage.level, hp: exactHp, spd, toughness, eliteId, difficulty,
    ...(currentSeason ? { initialAgRatio: decimal(template.InitialDelayRatio, 'Initial delay ratio') } : {}),
    atk: exact(stats.attack, 'Enemy ATK'), def: exact(stats.defence, 'Enemy DEF'),
    effectRes: exact(stats.effectResistance, 'Effect RES'), effectHit: exact(stats.effectHit, 'Effect hit'),
    resistances, weaknesses: config.StanceWeakList.map((type) => type.toLowerCase()),
    debuffRes: Object.fromEntries((config.DebuffResist ?? []).map((entry) => [entry.Key, decimal(entry.Value, 'Status resist')])),
    skills: Object.fromEntries(config.SkillList.map((skillId) => {
      const row = requireOne(tables.MonsterSkillConfig, (entry) => entry.SkillID === skillId, `Enemy skill ${skillId}`);
      const params = effectiveSkillParams(row, config);
      assert(params.length >= (row.ParamList?.length ?? 0), `Invalid variant parameter override for ${skillId}`);
      const delay = decimal(row.DelayRatio ?? 1, 'Enemy skill delay');
      return [String(skillId), { ...skillData(row, '', [...params]), ...((acheron || elation) && delay !== 1 ? { delayRatio: delay } : {}) }];
    })),
  };
}

function stageEnemy(id, marker, monsterId) {
  assert.equal(marker.monsterId, monsterId, 'Stage enemy order changed');
  assert.equal(marker.hp.final.status, 'resolved');
  return enemyData(id, marker, marker.hp.eliteGroupId, marker.hp.final.maxHpPerBar);
}

function stageSummon(id, owner, monsterId) {
  const marker = requireOne(owner.summonTargets, (entry) => entry.monsterId === monsterId, `Summon ${monsterId}`);
  const [eliteCandidate] = marker.context.eliteCandidates;
  assert.equal(marker.context.eliteCandidates.length, 1, 'Expected fixed summon elite context');
  assert.equal(marker.context.level, stage.level);
  assert.equal(marker.context.hardLevelGroup, difficulty);
  if (marker.hp.reason === 'unresolved-shared-membership')
    return { ...enemyData(id, marker, eliteCandidate.id), hpContext: marker.hp.reason };
  assert.equal(marker.hp.status, 'configured');
  return enemyData(id, marker, eliteCandidate.id, marker.hp.phases[0].maxHp);
}

function servantData(player, id, servantId, build = requireEntry(selectedBuilds.get(player.id), `Build ${player.id}`)) {
  const row = requireOne(tables.AvatarServantConfig, (entry) => entry.ServantID === servantId, `Servant ${servantId}`);
  return {
    id, servantId, name: localized(textMap, row.ServantName),
    level: build.level, hpInherit: row.HPInherit, speedInherit: row.SpeedInherit,
    ...(remembrance ? {
      hpBase: row.HPBase,
      speedBase: row.SpeedBase,
      hpSkill: row.HPSkill,
      speedSkill: row.SpeedSkill,
    } : {}),
    skills: Object.fromEntries(row.SkillIDList.map((skillId) => [
      String(skillId), skillData(skillRow(build, tables.AvatarServantSkillConfig, skillId), player.element),
    ])),
  };
}

const provenance = {
  databaseCommit: pinned.databaseCommit, upstreamCommit, gameVersion: manifest.gameVersionFull,
  snapshotSha256: sha256(snapshot), playerRuntimeSha256, mocSha256,
  mode: 'moc', groupId, encounterId, stageId, difficulty, slot,
};
const waveOneVersion = 'moc-1036-5512-2-wave-1';

function archerPayload() {
  const { enemies: markers } = waveOccurrence(wave);
  const enemies = enemyIds.map(([id, monsterId], index) =>
    stageEnemy(id, requireEntry(markers[index], `Enemy slot ${index + 1}`), monsterId));
  const summon = stageSummon('eagle', markers[1], 402201001);
  const servant = servantData(players.find((player) => player.id === 'hyacine'), 'ica', 11409);
  return {
    version: waveOneVersion,
    provenance: { ...provenance, wave, turbulenceId: encounter.memoryTurbulence?.buff.id },
    players, enemies, summon, servant,
  };
}

function openingInput(actor, key, kind = key) {
  const player = requireEntry(players.find((entry) => entry.id === actor), `Opening actor ${actor}`);
  const skill = requireEntry(player.skills[key], `Opening skill ${actor}:${key}`);
  return { kind, actor, skillId: skill.id, name: skill.name };
}

function ahaData(abilityFile) {
  const event = requireOne(tables.BattleEventConfig, row => row.BattleEventID === 70001, 'Aha Battle Event');
  assert.equal(event.HardLevel, true, 'Aha event level must follow the stage');
  const level = requireOne(tables.ElationBasicLevelDamage, row => row.Level === stage.level, 'Aha base damage');
  const skill = requireOne(tables.BattleEventSkillConfig, row => row.SkillID === 7000103, 'Aha fallback skill');
  const passive = requireOne(tables.BattleEventSkillConfig, row => row.SkillID === 7000102, 'Aha passive skill');
  assert.equal(skill.SkillTriggerKey, 'Skill41');
  assert.equal(passive.SkillTriggerKey, 'SkillP01');
  const ability = requireOne(parseTable(abilityFile).AbilityList, row => row.Name === 'BattleEventAbility_Elation_00_Skill41_Phase2',
    'Aha fallback ability');
  const loop = requireOne(ability.OnStart, task => task.$type === 'RPG.GameCore.LoopExecuteTaskListWithInterval', 'Aha bounce loop');
  const random = requireOne(loop.TaskList, task => task.$type === 'RPG.GameCore.RandomConfig', 'Aha side selection');
  const ally = requireOne(random.TaskList, task => task.ParamTarget?.Alias === 'AllLightTeam', 'Aha ally branch');
  const hit = requireOne(ally.TemplateParamSequences.ParamTaskList.TaskList,
    task => task.$type === 'RPG.GameCore.DamageByAttackProperty', 'Aha ally damage');
  const hp = requireOne(event.OverrideProperty, row => row.PropertyType === 'BaseHP', 'Aha HP');
  const [, damageRatio, allyWeight, enemyWeight, allyEnergy] = numberList(skill.ParamList);
  return {
    eventId: event.BattleEventID, skillId: skill.SkillID, level: level.Level,
    hp: decimal(hp.Value, 'Aha HP'),
    baseSpeed: numberList(passive.ParamList)[0],
    baseDamage: decimal(level.ElationBasicLevelDamage, 'Aha base damage'),
    damageRatio, allyWeight, enemyWeight, allyEnergy,
    allyDamage: decimal(hit.AttackProperty.DamageValue.FixedValue, 'Aha ally damage'),
    bounces: decimal(loop.MaxLoopCount.FixedValue, 'Aha bounce count'),
  };
}

function turbulenceData() {
  const turbulenceId = requireEntry(encounter.memoryTurbulence?.buff.id, 'Memory Turbulence ID');
  const stageConfig = requireOne(tables.StageConfig, (row) => row.StageID === stageId, `Stage config ${stageId}`);
  const eventBinding = requireOne(stageConfig.StageConfigData, (row) => row.BFLIFKBEOPJ === '_CreateBattleEvent',
    'Memory Turbulence Battle Event binding');
  const battleEventId = decimal(eventBinding.MNDFOPKBHKP, 'Memory Turbulence Battle Event ID');
  const battleEvent = requireOne(tables.BattleEventConfig, (row) => row.BattleEventID === battleEventId,
    `Memory Turbulence Battle Event ${battleEventId}`);
  const turbulenceParams = numberList(battleEvent.ParamList);
  assert.deepEqual(turbulenceParams, numberList(encounter.memoryTurbulence.buff.params), 'Memory Turbulence parameters differ');
  return { turbulenceId, battleEventId, turbulenceParams, battleEvent, stageConfig };
}

async function breakPayload() {
  const { turbulenceId, battleEventId, turbulenceParams, battleEvent, stageConfig } = turbulenceData();
  const season = requireOne(tables.ChallengeGroupConfig, row => row.GroupID === groupId, 'Challenge group');
  const maze = requireOne(tables.ChallengeMazeConfig, row => row.ID === encounterId, 'Challenge floor');
  assert.equal(localized(textMap, season.GroupName), group.name);
  assert.equal(group.schedule.begin, '2026-12-14 04:00:00');
  assert.equal(maze.GroupID, groupId);
  assert.equal(maze.Floor, 12);
  if (elation) {
    const tierce = requireOne(tables.ChallengeMazeTierce, row => row.DLCKKJFMJOB === encounterId, 'Third node');
    assert.deepEqual(tierce.HFIAAGAKFMD, [stageId]);
  } else assert.deepEqual(maze[`EventIDList${slot}`], [stageId]);
  assert.equal(maze.MazeBuffID, turbulenceId);
  assert.equal(season.MazeBuffID, turbulenceId);
  assert.equal(stageConfig.Level, stage.level);
  assert.equal(stageConfig.HardLevelGroup, difficulty);
  assert.equal(stageConfig.MonsterList.length, 2);
  assert.equal(stage.waveModel.waves.length, 2);
  const abilityPath = 'Config/ConfigAbility/BattleEventAbility_2.json';
  const abilityFile = await readUpstream(join(upstreamRoot, abilityPath));
  const ability = requireOne(parseTable(abilityFile).AbilityList, row => row.Name === battleEvent.AbilityList[0],
    'Memory Turbulence ability');
  const names = elation ? new Map([[5023010, 'celestial'], [3003050, 'reveler'], [5014020, 'pam-king'],
    [5012120, 'alloy-nanny']]) : acheron ? new Map([[4013010, 'claymore'], [5023020, 'eater'], [4012010, 'strongman'],
    [4014020, 'hearse'], [4014012, 'nikadory'], [4012060, 'conquest']]) : new Map([[5013010, 'rocker'], [4033030, 'black-griffin'], [403205002, 'black-archer'],
    [3024030, 'sam'], [8022012, 'sting']]);
  const name = id => requireEntry(names.get(id), `Unexpected enemy ${id}`);
  const waves = stageConfig.MonsterList.map((slots, index) => {
    const wave = index + 1;
    const markers = waveOccurrence(wave).enemies;
    assert.equal(markers.length, Object.keys(slots).length);
    const enemies = markers.map((marker, position) => {
      const id = slots[`Monster${position}`];
      assert.equal(marker.hp.eliteGroupId, stageConfig.EliteGroup);
      return {
        ...stageEnemy(name(id), marker, id),
        phases: marker.hp.phases.map(({ phase, maxHp }) => ({ phase, hp: decimal(maxHp, `Phase ${phase} HP`) })),
        toughnessStatus: marker.toughness.runtimeStatus,
      };
    });
    const summons = markers.flatMap(owner => (owner.summonTargets ?? []).map(target => ({
      ...stageSummon(name(target.monsterId), owner, target.monsterId),
      summoner: name(owner.monsterId), eliteConfidence: target.context.confidence,
    })));
    if (elation && wave === 1) {
      // These deaths resolve CustomValues, not the normal summon list.
      const root = requireOne(tables.MonsterConfig, row => row.MonsterID === 5023010, 'Celestial');
      for (const [index, id] of ['celestial-start', 'celestial-end'].entries()) {
        const monsterId = requireOne(root.CustomValues, row => row.BFLIFKBEOPJ === 'SummonID' + (index + 1), id).MNDFOPKBHKP;
        const monsterTemplateId = requireOne(tables.MonsterConfig, row => row.MonsterID === monsterId, id).MonsterTemplateID;
        const template = requireOne(tables.MonsterTemplateConfig, row => row.MonsterTemplateID === monsterTemplateId, id);
        summons.push({ ...enemyData(id, { monsterId, monsterTemplateId, name: localized(textMap, template.MonsterName) },
          stageConfig.EliteGroup), summoner: index ? 'celestial-start' : 'celestial', eliteConfidence: 'inferred' });
      }
    }
    return { wave, enemies, summons };
  });
  return {
    version: `moc-${groupId}-${encounterId}-${slot}-${args.scenario}`,
    provenance: {
      ...provenance, turbulenceId, scheduleId: season.ScheduleDataID, schedule: group.schedule,
      textMapSha256: sha256(textMapFile),
      tableSha256: Object.fromEntries(tableFiles.map(([name, file]) => [name, sha256(file)])),
      abilitySha256: { [abilityPath]: sha256(abilityFile) },
    },
    players, waves,
    turbulence: { id: turbulenceId, battleEventId, params: turbulenceParams, ability: ability.Name },
  };
}

async function remembrancePayload() {
  const ahaAbilityPath = 'Config/ConfigAbility/BattleEvent/StageAbility_Elation.json';
  const [waveOneFile, ahaAbilityFile] = await Promise.all([
    readFile(waveOnePath), readUpstream(join(upstreamRoot, ahaAbilityPath)),
  ]);
  const waveOneFixture = JSON.parse(waveOneFile.toString('utf8'));
  assert.equal(waveOneFixture.version, waveOneVersion, 'Expected the locked first-wave fixture');
  assert.equal(waveOneFixture.provenance.mocSha256, mocSha256, 'Both waves must come from the same encounter data');

  const { enemies: markers } = waveOccurrence(2);
  assert.equal(markers.length, 1, 'Expected one starting enemy in wave 2');
  const [marker] = markers;
  const boss = {
    ...stageEnemy('fallen', marker, 5034010),
    phases: marker.hp.phases.map(({ phase, maxHp }) => ({ phase, hp: decimal(maxHp, `Phase ${phase} HP`) })),
    toughnessStatus: marker.toughness.runtimeStatus,
  };
  const summon = stageSummon('sprout', marker, 503201002);
  const summonEvent = requireOne(tables.BattleEventConfig, row => row.BattleEventID === 20041, 'Fallen summon event');
  const summonSpeed = requireOne(summonEvent.OverrideProperty, row => row.PropertyType === 'BaseSpeed', 'Fallen summon event speed');
  const eventSpeed = decimal(summonSpeed.Value, 'Fallen summon event base speed') *
    (summonEvent.HardLevel ? decimal(hard.SpeedRatio, 'Stage difficulty speed ratio') : 1);

  const { turbulenceId, battleEventId, turbulenceParams } = turbulenceData();

  return {
    version: 'moc-1036-5512-2-remembrance',
    provenance: {
      ...provenance, turbulenceId, waveOneSha256: sha256(waveOneFile), textMapSha256: sha256(textMapFile),
      tableSha256: Object.fromEntries(tableFiles.map(([name, file]) => [name, sha256(file)])),
      abilitySha256: { [ahaAbilityPath]: sha256(ahaAbilityFile) },
    },
    opening: [
      openingInput('cyrene', 'technique'), openingInput('hyacine', 'technique'),
      openingInput('evernight', 'technique'), openingInput('castorice', 'technique'),
      openingInput('castorice', 'normalAttack', 'attack'),
    ],
    players,
    servants: Object.fromEntries(team.map((identity, index) => [
      identity.id, servantData(players[index], identity.servant, identity.servantId),
    ])),
    waves: [
      { wave: 1, fixture: waveOneVersion },
      { wave: 2, enemies: [boss], summons: [summon], summonEvent: { id: summonEvent.BattleEventID, speed: eventSpeed } },
    ],
    turbulence: { id: turbulenceId, battleEventId, params: turbulenceParams, aha: ahaData(ahaAbilityFile) },
  };
}

const payload = currentSeason ? await breakPayload() : remembrance ? await remembrancePayload() : archerPayload();
const skillPoints = Object.fromEntries(players.map(player => [player.avatarId,
  player.traces.filter(t => runtime.traces[t.pointId]?.skillIds.length).map(t => t.pointId)]));
if (elation) {
  payload.skillPoints = skillPoints;
  const event = id => {
    const data = requireOne(tables.BattleEventConfig, row => row.BattleEventID === id, 'Battle event ' + id);
    const property = value => decimal(requireOne(data.OverrideProperty, p => p.PropertyType === value, value).Value, value);
    assert(data.HardLevel);
    return { id, hp: property('BaseHP') * decimal(hard.HPRatio), speed: property('BaseSpeed') * decimal(hard.SpeedRatio) };
  };
  const skill = id => skillData(requireOne(tables.BattleEventSkillConfig, row => row.SkillID === id, 'Battle event skill ' + id), 'Quantum');
  payload.pamEvents = { order: event(20033), helper: event(20032),
    basic: skill(2003201), enhanced: skill(2003202), talent: skill(2003203) };
}
if (equivalent) {
  console.log('Candidate snapshot SHA-256:', payload.provenance.snapshotSha256);
  // Only source provenance may differ. Compare all derived data against the original fixture.
  payload.provenance.snapshotSha256 = pinned.snapshotSha256;
}
for (const [key, expected] of Object.entries(pinned)) {
  if (key === 'composition' || key === 'losslessJson' || (key === 'snapshotSha256' && args.input && !currentSeason)) continue;
  assert.deepEqual(payload.provenance[key], expected, `/provenance/${key} differs from ${lockPath}`);
}
if (!elation && (!args.input || currentSeason)) {
  await verifyOrWrite(join(dataRoot, args.scenario + '-skill-points.json'), skillPoints);
}
const delta = (base, next) => Object.fromEntries(Object.entries(next)
  .filter(([key, value]) => JSON.stringify(base[key]) !== JSON.stringify(value)));
if (!remembrance && !currentSeason && !args.input) {
  const identity = team.find(item => item.id === 'cerydra');
  const build = selectedBuilds.get(identity.id);
  const base = players.find(item => item.id === identity.id);
  const lower = normalizePlayer(identity, { ...build, level: 75,
    lightCone: { ...build.lightCone, level: 75, superimposition: 1 } });
  const skill = normalizePlayer(identity, { ...build, traces: build.traces.map(trace =>
    trace.pointId === '1412002' ? { ...trace, rawLevel: 1 } : trace) });
  await verifyOrWrite(join(dataRoot, 'progression.json'), {
    snapshotSha256: payload.provenance.snapshotSha256, avatarId: identity.avatarId,
    lower: delta(base, lower), skills: delta(base.skills, skill.skills), traces: skill.traces,
  });
}
if (remembrance && !args.input) {
  // Recompute the audit variant from the raw build. Store only fields that differ
  // from the pinned player and servant, including any level-dependent parameters.
  const identity = team.find(item => item.id === 'castorice');
  const build = { ...selectedBuilds.get(identity.id), level: 75 };
  const player = normalizePlayer(identity, build);
  const servant = servantData(player, identity.servant, identity.servantId, build);
  await verifyOrWrite(join(dataRoot, 'castorice-75.json'), {
    snapshotSha256: payload.provenance.snapshotSha256,
    player: delta(players.find(item => item.id === player.id), player),
    servant: delta(payload.servants[player.id], servant),
  });
}
await verifyOrWrite(outputPath, payload);

async function verifyOrWrite(outputPath, payload) {
  const output = `${JSON.stringify(payload, null, 2)}\n`;
  if (args.check) {
    const source = await readFile(outputPath, 'utf8');
    const existing = equivalent || elation ? source.replaceAll('\r\n', '\n') : source;
    if (existing !== output) {
      function differences(a, b, path = '') {
        if (a === b) return [];
        if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return [path];
        return [...new Set([...Object.keys(a), ...Object.keys(b)])]
          .flatMap(key => differences(a[key], b[key], path + '/' + key));
      }
      const paths = differences(JSON.parse(existing), JSON.parse(output));
      assert.fail(`Generated ${args.scenario} differs at ${paths.slice(0, 30).join(', ') || 'byte formatting'}`);
    }
  } else {
    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, output);
  }
}
console.log(`${args.check ? 'Verified' : 'Extracted'} ${args.scenario} scenario fixture.`);
