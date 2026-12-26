// Node 24. Read the same locked source and verified DB endgame artifact as Phase 1.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { archiveDatabase, parseTable, sha256 } from '../player-source.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const database = resolve(root, '../HSR-Database');
const upstream = resolve(root, '../TurnBasedGameData');
const arbitration = process.argv.includes('--arbitration');
const pin = JSON.parse(await readFile(new URL(arbitration ? '../arbitration.lock.json' : '../scenario.lock.json', import.meta.url), 'utf8'));
const source = await archiveDatabase(database, root, pin);
const dbLock = JSON.parse(await readFile(resolve(source, 'upstream.lock.json'), 'utf8'));
assert.equal(dbLock.turnBasedGameData.commit, pin.databaseUpstream ?? pin.upstreamCommit);
const encounterData = await readFile(resolve(database, 'src/lib/generated/views/zh-CN/endgame', arbitration ? 'aa.json' : 'moc.json'));
assert.equal(sha256(encounterData), arbitration ? pin.aaSha256 : pin.mocSha256, 'Generated DB endgame data differs from its lock');
const { groups } = JSON.parse(encounterData);
const db = path => import(pathToFileURL(resolve(source, 'scripts/data', path)).href);
const [{ resolveEnemyVariantStats }, { effectiveSkillParams }, { resolveSummonContext, summonConfigKeyHash }] = await Promise.all([
  db('enemy-detail.ts'), db('enemy-skill-params.ts'), db('endgame-summons.ts'),
]);

const sources = {};
function locked(path) {
  const contents = execFileSync('git', ['-C', upstream, 'show', pin.upstreamCommit + ':' + path],
    { maxBuffer: 512 * 1024 * 1024 });
  sources[path] = sha256(contents);
  return contents;
}
const table = name => parseTable(locked('ExcelOutput/' + name + '.json'));
const commonTables = ['BattleEventConfig', 'EliteGroup', 'HardLevelGroup', 'MazeBuff', 'MonsterConfig',
  'MonsterTemplateConfig', 'MonsterSkillConfig', 'StageConfig'];
const tableNames = arbitration
  ? [...commonTables, 'BattleEventSkillConfig', 'ChallengePeakGroupConfig', 'ChallengePeakConfig', 'ChallengePeakBossConfig', 'InfiniteEliteGroup',
    'StageInfiniteGroup', 'StageInfiniteWaveConfig', 'StageInfiniteMonsterGroup']
  : ['BattleEventConfig', 'BattleEventSkillConfig', 'ChallengeGroupConfig', 'ChallengeMazeConfig', 'ChallengeMazeTierce',
    'ChallengeTargetConfig', 'ElationBasicLevelDamage', 'EliteGroup', 'HardLevelGroup', 'MazeBuff', 'MonsterConfig',
    'MonsterTemplateConfig', 'MonsterSkillConfig', 'StageConfig'];
const tables = Object.fromEntries(tableNames.map(name => [name, table(name)]));
const textMap = JSON.parse(locked('TextMap/TextMapCHS.json'));
const one = (rows, predicate, name) => {
  const matches = rows.filter(predicate);
  assert.equal(matches.length, 1, name);
  return matches[0];
};
function row(tableName, predicate, name) {
  const rows = tables[tableName];
  const item = one(rows, predicate, name);
  return [item, 'ExcelOutput/' + tableName + '.json#/' + rows.indexOf(item)];
}
function decimal(value, label = 'Configured value') {
  const raw = value?.Value ?? value;
  assert(typeof raw === 'number' || (typeof raw === 'string' && raw.trim()), label);
  const result = Number(raw);
  assert(Number.isFinite(result), label);
  return result;
}
const decimals = values => (values ?? []).map(value => decimal(value));
const localized = value => textMap[value?.Hash ?? value] ?? '';
const lower = value => value.toLowerCase();

const battleEvent = id => row('BattleEventConfig', row => row.BattleEventID === id, 'Battle event ' + id);
const eventSkill = id => row('BattleEventSkillConfig', row => row.SkillID === id, 'Battle event skill ' + id);
const property = (event, name) => decimal(one(event.OverrideProperty, row => row.PropertyType === name, name).Value);

function ahaData(stageLevel) {
  const abilityPath = 'Config/ConfigAbility/BattleEvent/StageAbility_Elation.json';
  const [event, eventSource] = battleEvent(70001);
  const [skill, skillSource] = eventSkill(7000103);
  const [passive, passiveSource] = eventSkill(7000102);
  const [level, levelSource] = row('ElationBasicLevelDamage', row => row.Level === stageLevel, 'Aha level damage');
  assert.equal(event.HardLevel, true);
  assert.equal(skill.SkillTriggerKey, 'Skill41');
  assert.equal(passive.SkillTriggerKey, 'SkillP01');
  const abilities = parseTable(locked(abilityPath)).AbilityList;
  const ability = one(abilities, row => row.Name === 'BattleEventAbility_Elation_00_Skill41_Phase2', 'Aha fallback');
  const loop = one(ability.OnStart, row => row.$type === 'RPG.GameCore.LoopExecuteTaskListWithInterval', 'Aha bounce');
  const random = one(loop.TaskList, row => row.$type === 'RPG.GameCore.RandomConfig', 'Aha side selection');
  const ally = one(random.TaskList, row => row.ParamTarget?.Alias === 'AllLightTeam', 'Aha ally branch');
  const hit = one(ally.TemplateParamSequences.ParamTaskList.TaskList,
    row => row.$type === 'RPG.GameCore.DamageByAttackProperty', 'Aha ally damage');
  const [, damageRatio, allyWeight, enemyWeight, allyEnergy] = decimals(skill.ParamList);
  return {
    value: { eventId: event.BattleEventID, skillId: skill.SkillID, level: level.Level, hp: property(event, 'BaseHP'),
      baseSpeed: decimals(passive.ParamList)[0], baseDamage: decimal(level.ElationBasicLevelDamage),
      damageRatio, allyWeight, enemyWeight, allyEnergy, allyDamage: decimal(hit.AttackProperty.DamageValue.FixedValue),
      bounces: decimal(loop.MaxLoopCount.FixedValue) },
    source: [eventSource, skillSource, passiveSource, levelSource, abilityPath + '#/AbilityList/' + abilities.indexOf(ability)],
  };
}

function pamEvents(hard) {
  const source = [];
  function actor(id) {
    const [event, pointer] = battleEvent(id);
    source.push(pointer);
    assert.equal(event.HardLevel, true, 'Pam event level must follow the stage');
    return { id, hp: property(event, 'BaseHP') * decimal(hard.HPRatio),
      speed: property(event, 'BaseSpeed') * decimal(hard.SpeedRatio) };
  }
  function skill(id) {
    const [row, pointer] = eventSkill(id);
    source.push(pointer);
    return { id, name: localized(row.SkillName), description: localized(row.SkillDesc), level: row.Level ?? 1,
      params: decimals(row.ParamList), toughness: decimals(row.ShowStanceList),
      energy: decimal(row.SPBase ?? row.SPHitBase ?? 0), energyRatio: decimal(row.SPMultipleRatio ?? 0),
      cost: decimal(row.BPNeed ?? 0), attackType: row.AttackType ?? '',
      element: lower(row.StanceDamageType ?? row.DamageType ?? 'Quantum') };
  }
  const value = { order: actor(20033), helper: actor(20032),
    basic: skill(2003201), enhanced: skill(2003202), talent: skill(2003203) };
  return { source, value };
}

// Historical entity aliases let the preset adapters keep their Replay identities.
// MonsterList and summon references determine whether an alias occurs in a node.
const aliases = new Map(arbitration ? [
  [2013010, 'aurumaton'], [2012010, 'dragonfish'], [3013010, 'shell'], [3024020, 'stellaron-hunter-sam'],
  [503501202, 'gluttony'], [503202201, 'gluttony-part-one'], [503203201, 'gluttony-part-two'],
  [503202301, 'gluttony-part-one-attack'], [503203301, 'gluttony-part-two-attack'],
] : [
  [402302001, 'unicorn'], [402301001, 'griffin'], [402201001, 'eagle'],
  [5034010, 'fallen'], [503201002, 'sprout'], [5013010, 'rocker'],
  [4033030, 'black-griffin'], [403205002, 'black-archer'], [3024030, 'sam'],
  [8022012, 'sting'], [5023010, 'celestial'], [3003050, 'reveler'],
  [5023011, 'celestial-start'], [5023012, 'celestial-end'], [5014020, 'pam-king'],
  [5012120, 'alloy-nanny'], [4013010, 'claymore'], [5023020, 'eater'], [4012010, 'strongman'],
  [4014020, 'hearse'], [4014012, 'nikadory'], [4012060, 'conquest'],
]);

const splitPath = 'Config/ConfigAbility/Monster/Monster_XP_Elite02_03_Ability.json';
const splitAbilities = arbitration ? [] : parseTable(locked(splitPath)).AbilityList;
function splitTasks(value, pointer, hash) {
  if (!value || typeof value !== 'object') return [];
  const matches = value.$type === 'RPG.GameCore.SummonMonster'
    ? value.SummonMonsterDataList.flatMap((binding, index) => {
      if (String(binding.MonsterIDFromCustomValue?.Hash) !== hash) return [];
      for (const item of [binding, value]) {
        assert.equal(item.OverrideEliteGroup, undefined, 'Split elite context changed');
        assert.equal(item.InheritPropertyList, undefined, 'Split property inheritance changed');
        assert.equal(item.OnMonsterCreate, undefined, 'Split creation task changed');
      }
      return [pointer + '/SummonMonsterDataList/' + index];
    }) : [];
  return matches.concat(Object.entries(value).flatMap(([key, child]) => splitTasks(child, pointer + '/' + key, hash)));
}

function celestialSplit(monster, index, elite) {
  const key = 'SummonID' + index;
  const abilityName = 'Monster_XP_Elite02_03_Deathrattle_LV' + index;
  const ability = one(splitAbilities, ability => ability.Name === abilityName, abilityName);
  const binding = one(monster.variant.CustomValues, row => row.BFLIFKBEOPJ === key, 'Celestial ' + key);
  const target = decimal(binding.MNDFOPKBHKP);
  const paths = splitTasks(ability, '/AbilityList/' + splitAbilities.indexOf(ability), summonConfigKeyHash(key));
  assert(paths.length, 'Missing Celestial summon task ' + abilityName);
  const policy = resolveSummonContext(monster.data.monsterId, target, { id: elite.EliteGroup, table: 'elite' },
    { tasks: paths.map(pointer => ({ file: splitPath, name: abilityName, pointer, targetId: target, inherited: [] })) },
    id => tables.EliteGroup.some(row => row.EliteGroup === id) ? ['elite'] : []);
  assert.equal(policy.unresolved.size, 0, 'Unresolved Celestial inherited base');
  assert.equal(policy.contextDiagnostics.length, 0, 'Celestial context changed');
  assert.deepEqual(policy.eliteCandidates, [{ id: elite.EliteGroup, table: 'elite', source: 'summoner-occurrence' }]);
  return { target, evidence: [monster.source.monster + '/CustomValues/' + monster.variant.CustomValues.indexOf(binding),
    ...paths.map(pointer => splitPath + '#' + pointer)] };
}

const enemyRecords = new Map();
function enemy(monsterId) {
  if (enemyRecords.has(monsterId)) return enemyRecords.get(monsterId);
  assert(aliases.has(monsterId), 'Unreviewed MonsterID ' + monsterId);
  const [variant, monster] = row('MonsterConfig', value => value.MonsterID === monsterId, 'Monster ' + monsterId);
  const templateId = variant.MonsterTemplateID;
  const [template, templateSource] = row('MonsterTemplateConfig', value => value.MonsterTemplateID === templateId,
    'Template ' + templateId);
  const skillSources = {};
  const skills = Object.fromEntries(variant.SkillList.map(id => {
    const [skill, source] = row('MonsterSkillConfig', value => value.SkillID === id, 'Skill ' + id);
    skillSources[id] = source;
    const element = skill.StanceDamageType ?? skill.DamageType;
    const delay = decimal(skill.DelayRatio ?? 1);
    let params = effectiveSkillParams(skill, variant);
    if (arbitration && monsterId === 503501202) {
      // Maintainer decision for the two v4.8 King stages only.
      params = params.map((value, index) => {
        if (Number(value) !== -1) return value;
        assert(skill.ParamList?.[index] !== undefined, 'King inherit has no base parameter');
        return skill.ParamList[index].Value;
      });
    }
    assert(params.length >= (skill.ParamList?.length ?? 0), 'Skill variant parameters ' + id);
    return [id, {
      id, name: localized(skill.SkillName), level: skill.Level ?? 1, params: decimals(params),
      toughness: decimals(skill.ShowStanceList), energy: decimal(skill.SPBase ?? skill.SPHitBase ?? 0),
      energyRatio: decimal(skill.SPMultipleRatio ?? 0), cost: decimal(skill.BPNeed ?? 0),
      ...(element ? { element: lower(element) } : {}),
      ...(delay !== 1 ? { delayRatio: delay } : {}),
    }];
  }));
  const data = {
    id: aliases.get(monsterId), monsterId, templateId, name: localized(template.MonsterName), rank: template.Rank,
    initialAgRatio: decimal(template.InitialDelayRatio ?? 1),
    resistances: Object.fromEntries((variant.DamageTypeResistance ?? []).map(entry =>
      [lower(entry.DamageType), decimal(entry.Value)])),
    ...(variant.DebuffResist?.length ? { debuffRes: Object.fromEntries(variant.DebuffResist.map(entry =>
      [entry.Key, decimal(entry.Value)])) } : {}),
    weaknesses: (variant.StanceWeakList ?? []).map(lower), skills,
  };
  const record = { template, variant, data, source: { monster, template: templateSource, skills: skillSources } };
  enemyRecords.set(monsterId, record);
  return record;
}

function statValue(stat, name) {
  assert.equal(stat.status, 'resolved', name);
  return decimal(stat.value, name);
}

function contextualData(monsterId, level, hard, elite, marker) {
  const record = enemy(monsterId);
  const [stats] = resolveEnemyVariantStats(record.template, record.variant, [hard], elite).levels;
  const noStance = !record.template.StanceBase && marker?.toughness?.internalStance.reason === 'missing-base';
  // A part without a native SpeedBase has no independent natural action slot.
  const spd = record.template.SpeedBase === undefined && arbitration ? 0 : statValue(stats.speed, 'Enemy speed ' + monsterId);
  const toughness = noStance ? 0 : statValue(stats.toughness, 'Enemy toughness ' + monsterId) * 3;
  if (marker?.speed?.status === 'resolved') assert.equal(spd, decimal(marker.speed.configuredValue));
  if (marker?.toughness?.internalStance.status === 'resolved')
    assert.equal(toughness, decimal(marker.toughness.internalStance.resolvedInternal));
  const configuredHp = marker?.hp?.final?.maxHpPerBar ?? marker?.hp?.factors?.baseEncounterMaxHpPerBar;
  const hp = statValue(stats.hp, 'Enemy HP ' + monsterId);
  if (configuredHp !== undefined) assert.equal(hp, decimal(configuredHp));
  const phases = marker?.hp?.phases?.map(phase => ({ hp: decimal(phase.maxHp, 'Phase HP ' + monsterId) }));
  const support = arbitration && monsterId === 503501202 ? kingSupport() : undefined;
  return {
    ...record.data, level, hp, spd, toughness,
    atk: statValue(stats.attack, 'Enemy attack ' + monsterId),
    def: statValue(stats.defence, 'Enemy defense ' + monsterId),
    effectRes: statValue(stats.effectResistance, 'Enemy effect resistance ' + monsterId),
    effectHit: statValue(stats.effectHit, 'Enemy effect hit ' + monsterId),
    ...(phases?.length ? { phases } : {}),
    ...(arbitration && monsterId === 503501202 ? {
      assistSpeed: property(battleEvent(20043)[0], 'BaseSpeed') * decimal(hard.SpeedRatio),
      support,
    } : {}),
  };
}

let kingSupportData;
function kingSupport() {
  if (kingSupportData) return kingSupportData;
  const [event, eventSource] = battleEvent(60051);
  const [skill, skillSource] = eventSkill(6005101);
  const configPath = 'Config/ConfigCharacter/BattleEvent/Avatar_MissionBattleEvent60051_Config.json';
  const config = parseTable(locked(configPath));
  assert.equal(config.IsPlayerControlled, true);
  assert.equal(config.HaveActionDelay, false);
  const abilityPath = 'Config/ConfigAbility/Monster/Monster_W5_Gluttony_01_Ability.json';
  const abilities = parseTable(locked(abilityPath)).AbilityList;
  const ability = one(abilities, item => item.Name === 'Monster_W5_Gluttony_01_BE_Phase02', 'King support release');
  const hits = ability.OnStart.filter(task => task.$type.endsWith('.DamageByAttackProperty'));
  assert(hits.length > 0 && hits.every(hit => hit.AttackProperty.FinalFormulaType === 'ByBaseDamage' &&
    hit.AttackProperty.FormulaType === 'ByDefenderMaxHP'));
  for (const path of ['Config/ConfigAI/Monster_W5_Gluttony_00_AI.json',
    'Config/ConfigCharacter/Monster/Monster_W5_Gluttony_02_Config.json',
    'Config/ConfigGlobalModifier/GlobalModifier_Common_Gluttony.json']) locked(path);
  const ratio = key => config.DynamicValues.Floats[hits[0].AttackProperty[key].PostfixExpr.DynamicHashes[0]].ReadInfo.Index;
  const params = decimals(skill.ParamList);
  kingSupportData = {
    id: skill.SkillID, name: localized(skill.SkillName), hp: property(event, 'BaseHP'),
    energy: property(event, 'MaxSP'), cost: decimal(skill.SPNeed),
    maxHpRatio: params[ratio('DamagePercentage')], toughness: params[ratio('StanceValue')],
    hitSplits: hits.map(hit => decimal(hit.AttackProperty.HitSplitRatio.FixedValue)),
    source: [eventSource, skillSource, configPath, abilityPath + '#/AbilityList/' + abilities.indexOf(ability)],
  };
  assert.equal(kingSupportData.hitSplits.reduce((sum, ratio) => sum + ratio, 0), 1);
  return kingSupportData;
}

function readStage(floorId, node, singletonSlot = 1) {
  const [maze, mazeSource] = row('ChallengeMazeConfig', row => row.ID === floorId, 'Maze ' + floorId);
  const [season, seasonSource] = row('ChallengeGroupConfig', row => row.GroupID === maze.GroupID, 'Season ' + maze.GroupID);
  assert.equal(season.MazeBuffID, maze.MazeBuffID);
  const [buff, buffSource] = row('MazeBuff', row => row.ID === maze.MazeBuffID, 'Maze buff ' + maze.MazeBuffID);
  const [tierce, tierceSource] = node === 3
    ? row('ChallengeMazeTierce', row => row.DLCKKJFMJOB === floorId, 'Tierce ' + floorId) : [];
  const stageIds = tierce?.HFIAAGAKFMD ?? maze['EventIDList' + node];
  assert.equal(stageIds.length, 1, 'Expected one StageID for node ' + node);
  const [stageId] = stageIds;
  const [stage, stageSource] = row('StageConfig', row => row.StageID === stageId, 'Stage ' + stageId);
  locked(stage.LevelGraphPath);
  const [hard, hardSource] = row('HardLevelGroup', row =>
    row.HardLevelGroup === stage.HardLevelGroup && row.Level === stage.Level, 'Stage difficulty ' + stageId);
  const [elite, eliteSource] = row('EliteGroup', row => row.EliteGroup === stage.EliteGroup, 'Elite ' + stage.EliteGroup);
  const eventId = decimal(one(stage.StageConfigData, row => row.BFLIFKBEOPJ === '_CreateBattleEvent',
    'Stage event binding ' + stageId).MNDFOPKBHKP);
  const [event, eventSource] = battleEvent(eventId);
  const [ability] = event.AbilityList;
  const group = one(groups, row => row.groupId === maze.GroupID, 'DB season ' + maze.GroupID);
  const encounter = one(group.encounters, row => row.configId === floorId, 'DB floor ' + floorId);
  const battle = one(encounter.battles, row => row.slot === node, 'DB battle node ' + node);
  const configured = one(battle.stages, row => row.stageId === stageId, 'DB stage ' + stageId);
  assert.equal(configured.level, stage.Level);
  assert.equal(configured.hardLevelGroup, stage.HardLevelGroup);
  assert.equal(encounter.memoryTurbulence.buff.id, maze.MazeBuffID);
  const params = decimals(event.ParamList);
  assert.deepEqual(params, decimals(buff.ParamList));
  assert.deepEqual(params, decimals(encounter.memoryTurbulence.buff.params));
  assert.equal(configured.waveModel.waves.length, stage.MonsterList.length);
  const aha = eventId === 30149 ? ahaData(stage.Level) : undefined;
  const [fallenEvent, fallenEventSource] = stageId === 30126122 ? battleEvent(20041) : [];
  const pam = stageId === 30127123 ? pamEvents(hard) : undefined;
  const rewardTargetIds = tierce?.OGEOMCGNNMP ?? maze.ChallengeTargetID;
  const rewardTargets = rewardTargetIds.map(id => {
    const [target, source] = row('ChallengeTargetConfig', row => row.ID === id, 'Reward target ' + id);
    return { id, type: target.ChallengeTargetType, threshold: target.ChallengeTargetParam1, source };
  });

  const occurrences = [];
  const waves = stage.MonsterList.map((monsters, index) => {
    const wave = index + 1;
    const selected = one(configured.waveModel.waves, row => row.wave === wave, 'DB wave ' + wave);
    assert.equal(selected.enemies.length, Object.keys(monsters).length);
    return selected.enemies.map((marker, position) => {
      const key = 'Monster' + position;
      const monsterId = monsters[key];
      assert.equal(monsterId, marker.monsterId, 'MonsterList vs DB wave ' + stageId + '/' + wave);
      assert.equal(marker.hp.eliteGroupId, stage.EliteGroup);
      const occurrenceId = stageId + '/' + wave + '/' + key;
      const slot = wave > 1 && selected.enemies.length === 1 ? singletonSlot : position + 1;
      const context = { level: stage.Level, hardLevelGroup: stage.HardLevelGroup, eliteGroup: stage.EliteGroup };
      const markPartner = monsterId === 402302001 ? 402301001 : monsterId === 402301001 ? 402302001 : undefined;
      const partnerPosition = selected.enemies.findIndex(enemy => enemy.monsterId === markPartner);
      occurrences.push({
        occurrenceId, wave, monsterId, slot, data: contextualData(monsterId, stage.Level, hard, elite, marker),
        context: { ...context, source: 'stage', hp: marker.hp.final.status },
        ...(partnerPosition < 0 ? {} : { markPartnerOccurrenceId: stageId + '/' + wave + '/Monster' + partnerPosition }),
      });
      for (const target of marker.summonTargets ?? []) {
        assert.equal(target.context.level, stage.Level);
        assert.equal(target.context.hardLevelGroup, stage.HardLevelGroup);
        assert.equal(target.context.eliteCandidates.length, 1, 'Unresolved summon context ' + target.monsterId);
        const [candidate] = target.context.eliteCandidates;
        assert.equal(candidate.table, 'elite');
        const [summonElite, summonEliteSource] = row('EliteGroup', row => row.EliteGroup === candidate.id,
          'Summon elite ' + candidate.id);
        const sharedHp = target.monsterId === 4014012 && target.hp.reason === 'unresolved-shared-membership';
        const data = contextualData(target.monsterId, stage.Level, hard, summonElite, target);
        if (sharedHp) {
          assert.equal(monsterId, 4014020, 'Unexpected owner for the Hearse shared pool');
          assert.equal(candidate.id, marker.hp.eliteGroupId);
        }
        const skill = target.monsterId === 403205002 && enemy(monsterId).data.skills[403303002];
        occurrences.push({
          occurrenceId: occurrenceId + '/summon/' + target.monsterId,
          wave, monsterId: target.monsterId, summonerOccurrenceId: occurrenceId, data,
          ...(sharedHp ? { slot, hpOwnerOccurrenceId: occurrenceId, actionFollower: { occurrenceId, interval: 2 } } : {}),
          context: {
            ...context, eliteGroup: candidate.id, eliteGroupSource: summonEliteSource,
            source: target.context.source, confidence: target.context.confidence,
            selection: target.context.eliteSelection, evidence: target.context.evidence,
            hp: target.hp.status, ...(target.hp.reason ? { hpReason: target.hp.reason } : {}),
          },
          ...(skill ? { skillMultipliers: { skillId: skill.id, hp: skill.params[0], atk: skill.params[1] } } : {}),
        });
      }
      if (monsterId === 5023010) {
        // Death rattles use variant CustomValues beyond the DB shard's SummonIDList.
        let parent = occurrenceId;
        for (const index of [1, 2]) {
          const { target: child, evidence } = celestialSplit(enemy(monsterId), index, elite);
          const childOccurrenceId = occurrenceId + '/split/' + child;
          occurrences.push({
            occurrenceId: childOccurrenceId, wave, monsterId: child, summonerOccurrenceId: parent,
            data: contextualData(child, stage.Level, hard, elite),
            context: { ...context, source: 'custom-value-split', confidence: 'inferred', hp: 'configured',
              evidence },
          });
          parent = childOccurrenceId;
        }
      }
      return { monsterId, position, slot, occurrenceId };
    });
  });
  return {
    stageId, mode: tierce ? 'moc-tierce' : 'moc', season: maze.GroupID, floor: maze.Floor, floorId, node,
    level: stage.Level, hardLevelGroup: stage.HardLevelGroup, eliteGroup: stage.EliteGroup, capacity: 5,
    environment: { eventId, buffId: maze.MazeBuffID, ability, params, ...(aha ? { aha: aha.value } : {}) },
    ...(fallenEvent ? { fallenSummonEventSpeed: property(fallenEvent, 'BaseSpeed') *
      (fallenEvent.HardLevel ? decimal(hard.SpeedRatio) : 1) } : {}),
    ...(pam ? { pamEvents: pam.value, activityDefaults: { invasionLevel: 3, supportLevel: 3, elationBaseSpeed: 94 } } : {}),
    floorCountdown: maze.ChallengeCountDown,
    ...(tierce ? { tierceCountdownField: tierce.GNOOAGPBNLD } : {}),
    rewardTargetIds, rewardTargets,
    winConditions: stage.LevelWinCondition, loseConditions: stage.LevelLoseCondition, levelGraph: stage.LevelGraphPath,
    source: { stage: stageSource, maze: mazeSource, season: seasonSource, buff: buffSource, hard: hardSource, elite: eliteSource,
      event: eventSource, ...(tierceSource ? { tierce: tierceSource } : {}),
      ...(aha ? { aha: aha.source } : {}), ...(fallenEventSource ? { fallenEvent: fallenEventSource } : {}),
      ...(pam ? { pamEvents: pam.source, activityDefaults: 'HSR-Battle-Simulator@67e7ca0:src/battle/scene.ts#L184-L210' } : {}) },
    waves, occurrences,
  };
}

function arbitrationStages() {
  const [season, seasonSource] = row('ChallengePeakGroupConfig', row => row.ID === 12, '喜笑与悲泣');
  const [knightId] = season.PreLevelIDList;
  const [knight, knightSource] = row('ChallengePeakConfig', row => row.ID === knightId, 'Knight I');
  const [king, kingSource] = row('ChallengePeakConfig', row => row.ID === season.BossLevelID, 'King');
  const [hard, hardSource] = row('ChallengePeakBossConfig', row => row.ID === season.BossLevelID, 'Hard King');
  const dbSeason = one(groups, group => group.groupId === season.ID, 'DB Arbitration season');
  const abilityPath = 'Config/ConfigAbility/BattleEventAbility_ChallengePeakBattle.json';
  const abilities = parseTable(locked(abilityPath)).AbilityList;
  const ability = one(abilities, item => item.Name === 'BattleEventAbility_ChallengePeakBattle_CountDown', 'Countdown');
  const baseModifier = ability.OnAdd.find(task => task.ModifierName?.Value.endsWith('_CountDown'));
  const readEventParam = (event, key) => {
    const expression = baseModifier.DynamicValues[key].PostfixExpr;
    assert.equal(expression.OpCodes, 'AQAR');
    const { Type, Index } = ability.DynamicValues.Floats[expression.DynamicHashes[0]].ReadInfo;
    assert.equal(Type, 'BattleEvent');
    return decimal(event.ParamList[Index]);
  };
  const countdown = ability.Modifiers[baseModifier.ModifierName.Value];
  const entered = one(countdown._CallbackList, callback => callback.Event === 'OnEnterBattle', 'Countdown initialization');
  const firstWave = one(entered.CallbackConfig, task => task.Predicate?.$type.endsWith('.ByCompareWaveCount'), 'First wave only');
  assert.equal(decimal(firstWave.Predicate.CompareValue.FixedValue), 1);
  const delay = one(firstWave.SuccessTaskList, task => task.$type.endsWith('.ModifyActionDelay'), 'First countdown delay');
  const lose = one(firstWave.SuccessTaskList, task => task.$type.endsWith('.SetLevelChallengeTurnLimit'), 'Countdown loser');
  assert.equal(lose.LimitType, 'Lose');
  assert.equal(String(lose.LimitCount.PostfixExpr.DynamicHashes[0]), summonConfigKeyHash('BattleEventTurnLeftParam'));
  const lookupBuff = id => {
    const [buff, source] = row('MazeBuff', record => record.ID === id, 'Arbitration MazeBuff ' + id);
    assert.equal(buff.InBattleBindingType, 'StageAbilityBeforeCharacterBorn');
    const binding = one(abilities, item => item.Name === buff.InBattleBindingKey, 'Arbitration ability ' + id);
    return { id, name: localized(buff.BuffName), ability: binding.Name, params: decimals(buff.ParamList),
      source: [source, abilityPath + '#/AbilityList/' + abilities.indexOf(binding)] };
  };
  const variants = [
    { type: 'knight', stageIds: knight.EventIDList, tags: knight.TagList, source: knightSource, node: 1 },
    { type: 'king', stageIds: king.EventIDList, tags: king.TagList, source: kingSource, node: 2 },
    { type: 'hard-king', stageIds: hard.HardEventIDList, tags: hard.HardTagList, source: hardSource, node: 3 },
  ];
  const handPath = 'Config/ConfigAbility/Monster/Monster_W5_Gluttony_00_Ability.json';
  const handAbilities = parseTable(locked(handPath)).AbilityList;
  const summoning = one(handAbilities, item => item.Name === 'Monster_W5_Gluttony_00_Skill03_Phase02', 'King hand summon');
  const handBindings = ['Skill03_SummonID01', 'Skill03_SummonID02'].map(key => {
    const boss = enemy(503501202);
    const binding = one(boss.variant.CustomValues, item => item.BFLIFKBEOPJ === key, 'King hand binding ' + key);
    const paths = summoning.OnStart.flatMap((task, index) => (task.SummonMonsterDataList ?? []).flatMap((entry, j) =>
      String(entry.MonsterID?.PostfixExpr?.DynamicHashes[0]) === summonConfigKeyHash(key)
        ? [handPath + '#/AbilityList/' + handAbilities.indexOf(summoning) + '/OnStart/' + index + '/SummonMonsterDataList/' + j]
        : []));
    assert.equal(paths.length, 1);
    return { monsterId: decimal(binding.MNDFOPKBHKP), paths };
  });
  return variants.map(({ type, stageIds, tags, source, node }) => {
    assert.equal(stageIds.length, 1);
    const [stageId] = stageIds;
    const [stage, stageSource] = row('StageConfig', item => item.StageID === stageId, 'Stage ' + stageId);
    const bindings = Object.fromEntries(stage.StageConfigData.map(item => [item.BFLIFKBEOPJ, item.MNDFOPKBHKP]));
    const [event, eventSource] = battleEvent(decimal(bindings._CreateBattleEvent));
    assert(event.AbilityList.includes(ability.Name));
    const count = readEventParam(event, 'BattleEventTurnLeftParam');
    const rageThreshold = readEventParam(event, 'BattleEventTurnLeftParam2');
    const rageIncrement = readEventParam(event, 'BattleEventTurnLeftParam3');
    const subsequentCycleAV = 10_000 / decimal(event.Speed);
    const firstCycleAV = subsequentCycleAV * (1 + decimal(delay.AddNormalizedValue.FixedValue));
    const [level, levelSource] = row('HardLevelGroup', item =>
      item.HardLevelGroup === stage.HardLevelGroup && item.Level === stage.Level, 'Stage difficulty ' + stageId);
    const [waveGroup, waveGroupSource] = row('StageInfiniteGroup',
      item => item.WaveGroupID === decimal(bindings._StageInfiniteGroup), 'Infinite stage group ' + stageId);
    const encounter = one(dbSeason.encounters, item => item.battles.some(battle =>
      battle.stages.some(stage => stage.stageId === stageId)), 'DB Arbitration encounter ' + stageId);
    const configured = one(encounter.battles.flatMap(battle => battle.stages), item => item.stageId === stageId, 'DB stage');
    assert.equal(configured.waveModel.waveGroupId, waveGroup.WaveGroupID);
    assert.equal(waveGroup.WaveIDList.length, decimal(bindings._Wave));
    const occurrences = [];
    const waveSources = [];
    const waves = waveGroup.WaveIDList.map((waveId, waveIndex) => {
      const wave = waveIndex + 1;
      const [waveRow, waveSource] = row('StageInfiniteWaveConfig', item => item.InfiniteWaveID === waveId, 'Infinite wave');
      assert.equal(waveRow.MonsterGroupIDList.length, 1);
      const [monsterGroupId] = waveRow.MonsterGroupIDList;
      const [spawn, spawnSource] = row('StageInfiniteMonsterGroup',
        item => item.InfiniteMonsterGroupID === monsterGroupId, 'Infinite monster group');
      const dbWave = one(configured.waveModel.waves, item => item.waveId === waveId, 'DB wave');
      const dbSpawn = one(dbWave.monsterGroups, item => item.monsterGroupId === monsterGroupId, 'DB monster group');
      assert.deepEqual(spawn.MonsterList, dbSpawn.orderedEnemies.map(item => item.monsterId));
      assert.deepEqual(spawn.MonsterList, Object.values(stage.MonsterList[waveIndex]));
      waveSources.push(waveSource, spawnSource);
      function add(marker, occurrenceId, eliteCandidates, parent, slot) {
        const { monsterId } = marker;
        assert.equal(eliteCandidates.length, 1, 'Unresolved elite context ' + occurrenceId);
        const [candidate] = eliteCandidates;
        assert(['elite', 'infinite-elite'].includes(candidate.table));
        const [elite, eliteSource] = row(candidate.table === 'elite' ? 'EliteGroup' : 'InfiniteEliteGroup',
          item => item.EliteGroup === candidate.id, 'Enemy elite ' + occurrenceId);
        occurrences.push({ occurrenceId, wave, monsterId, ...(slot === undefined ? {} : { slot }),
          ...(parent ? { summonerOccurrenceId: parent } : {}),
          data: contextualData(monsterId, stage.Level, level, elite, marker),
          context: { level: stage.Level, hardLevelGroup: stage.HardLevelGroup, eliteGroup: candidate.id,
            eliteGroupSource: eliteSource, source: parent ? marker.context.source : 'spawn-group',
            ...(parent ? { evidence: marker.context.evidence } : {}) },
        });
        for (const summon of marker.summonTargets ?? []) {
          assert.equal(summon.context.level, stage.Level);
          assert.equal(summon.context.hardLevelGroup, stage.HardLevelGroup);
          add(summon, occurrenceId + '/summon/' + summon.monsterId, summon.context.eliteCandidates, occurrenceId);
        }
        if (monsterId === 503501202) for (const hand of handBindings) {
          add({ monsterId: hand.monsterId, context: { source: 'summoner-occurrence', evidence: hand.paths } },
            occurrenceId + '/summon/' + hand.monsterId, eliteCandidates, occurrenceId);
        }
      }
      return dbSpawn.orderedEnemies.map((marker, position) => {
        const occurrenceId = stageId + '/' + wave + '/Monster' + position;
        const slot = marker.monsterId === 503501202 ? 3 : position + 1;
        assert.equal(marker.hp.eliteGroupId, spawn.EliteGroup);
        add(marker, occurrenceId, [{ id: marker.hp.eliteGroupId, table: marker.hp.eliteGroupTable }], undefined, slot);
        return { occurrenceId, monsterId: marker.monsterId, position, slot };
      });
    });
    return {
      stageId, mode: 'arbitration', type, name: encounter.name, season: season.ID, floor: 1, floorId: season.ID, node,
      level: stage.Level, hardLevelGroup: stage.HardLevelGroup, capacity: 5,
      timing: { firstCycleAV, subsequentCycleAV, resetCycleOnWave: false, resetActionsOnWave: false },
      timeLimit: { kind: 'action-value', max: firstCycleAV + subsequentCycleAV * (count - 1) },
      environment: { eventId: event.BattleEventID, buffId: 0, ability: ability.Name, params: decimals(event.ParamList) },
      ...(rageThreshold > 0 ? { rage: { firstCycle: count - rageThreshold, increment: rageIncrement } } : {}),
      effects: tags.map(lookupBuff),
      quadrantOptions: type === 'knight' ? [] : hard.BuffList.map(lookupBuff),
      waves, occurrences,
      source: { season: seasonSource, encounter: source, stage: stageSource, hard: levelSource, event: eventSource,
        ...(type === 'knight' ? {} : { quadrant: hardSource }), waveGroup: waveGroupSource, waves: waveSources,
        countdown: abilityPath + '#/AbilityList/' + abilities.indexOf(ability) },
    };
  });
}

const stages = arbitration ? arbitrationStages() : [readStage(5512, 2), readStage(5612, 1, 3), readStage(5612, 2, 3), readStage(5612, 3)];
assert.deepEqual(stages.map(stage => stage.stageId), arbitration ? [30512011, 30512021, 30512022] : [30126122, 30127121, 30127122, 30127123]);
assert.equal(enemyRecords.size, aliases.size, 'Each reviewed enemy must have an occurrence');
const output = {
  schema: 1, gameVersion: pin.gameVersion, upstreamCommit: pin.upstreamCommit, databaseCommit: pin.databaseCommit,
  ...(arbitration ? { aaSha256: pin.aaSha256 } : { mocSha256: pin.mocSha256 }), sources, stages,
  enemies: [...enemyRecords.values()].map(({ data, template, variant, source }) => ({
    ...data,
    base: {
      hp: decimal(template.HPBase), atk: decimal(template.AttackBase), def: decimal(template.DefenceBase),
      spd: decimal(template.SpeedBase ?? 0), toughness: decimal(template.StanceBase ?? 0),
      effectRes: decimal(template.StatusResistanceBase ?? 0),
    },
    variant: {
      hardLevelGroup: variant.HardLevelGroup, eliteGroup: variant.EliteGroup,
      hpRatio: decimal(variant.HPModifyRatio ?? 1), hpDelta: decimal(variant.HPModifyValue ?? 0),
      atkRatio: decimal(variant.AttackModifyRatio ?? 1), atkDelta: decimal(variant.AttackModifyValue ?? 0),
      defRatio: decimal(variant.DefenceModifyRatio ?? 1), defDelta: decimal(variant.DefenceModifyValue ?? 0),
      spdRatio: decimal(variant.SpeedModifyRatio ?? 1), spdDelta: decimal(variant.SpeedModifyValue ?? 0),
      toughnessRatio: decimal(variant.StanceModifyRatio ?? 1),
      toughnessDelta: decimal(variant.StanceModifyValue ?? 0),
    },
    source,
  })),
};
const filename = arbitration ? 'arbitration-manifest' : 'stage-manifest';
const path = resolve(root, 'src/battle/data', filename + '.json');
const content = JSON.stringify(output) + '\n';
const digestPath = new URL('./' + filename + '.sha256', import.meta.url);
const digest = sha256(content);
if (process.argv.includes('--check')) {
  assert.equal(sha256(await readFile(path)), digest, 'Generated stage drift');
  assert.equal((await readFile(digestPath, 'utf8')).trim(), digest, 'Generated stage checksum drift');
} else {
  await writeFile(path, content);
  await writeFile(digestPath, digest + '\n');
}
console.log(filename + '.json', digest);
