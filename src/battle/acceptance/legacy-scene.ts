import acheronMoc from '../data/acheron-moc.json' with { type: 'json' };
import { acheronFirstWave } from '../profiles/acheron-wave.js';
import { hearseWave } from '../profiles/hearse.js';
import breakMoc from '../data/break-moc.json' with { type: 'json' };
import { blackSamWave } from '../profiles/black-sam.js';
import { breakFirstWave } from '../profiles/break-wave.js';
import { createBreakTurbulence } from '../profiles/break-turbulence.js';
import { inputFingerprint } from '../replay-identity.js';
import { composeScenario } from '../composition.js';
import { openingCapabilities, openingChoices, validateOpening } from '../opening.js';
import type { OpeningConfiguration } from '../opening.js';
import waveOne from '../data/wave-one.json' with { type: 'json' };
import remembranceMoc from '../data/remembrance-moc.json' with { type: 'json' };
import elationMoc from '../data/elation-moc.json' with { type: 'json' };
import { performersFor } from '../profiles/performers.js';
import { elationWaveOne } from '../profiles/elation-enemies.js';
import { elationOpening, neutralProfile } from '../profiles/elation.js';
import { gluttony, gluttonySupport } from '../profiles/gluttony.js';
import { pamKingWave } from '../profiles/pam-king.js';
import { mocTurbulence, mocTurbulenceProfiles, turbulenceOpening, type MocAhaData } from '../profiles/moc-turbulence.js';
import { createEnemyProfiles, enemyDefinition } from '../profiles/enemies.js';
import { fallenOpening, fallenProfiles } from '../profiles/fallen.js';
import type { EnemyData, PlayerData, ServantData, WaveOneData } from '../scene-types.js';
import type { BattleDefinition } from '../types.js';
import type { PamEvents } from '../profiles/pam-king.js';
import type { NormalizedCharacterBuild } from '../build-contract.js';
import { presetRegistryV1 as profileRegistry } from './registry-v1.js';
import type { ResearchStop } from '../assemble.js';
export type { ResearchStop } from '../assemble.js';

const data = waveOne as WaveOneData;
const playerOrder = [1015, 1306, 1412, 1409] as const;

interface RemembranceData {
  readonly version: string;
  readonly provenance: Readonly<Record<string, unknown>>;
  readonly players: readonly (PlayerData & { readonly slot: number })[];
  readonly servants: Readonly<Record<string, ServantData>>;
  readonly turbulence: { readonly id: number; readonly battleEventId: number; readonly params: readonly [number, number];
    readonly aha: MocAhaData };
  readonly opening: readonly { readonly actor: string; readonly kind: 'technique' | 'attack' }[];
  readonly waves: readonly [
    { readonly wave: 1; readonly fixture: string },
    { readonly wave: 2; readonly enemies: readonly (EnemyData & { readonly phases: readonly { readonly hp: number }[] })[];
      readonly summons: readonly EnemyData[]; readonly summonEvent: { readonly speed: number } },
  ];
}

const remembrance = remembranceMoc as unknown as RemembranceData;
interface ElationData {
  readonly version: string;
  readonly provenance: Readonly<Record<string, unknown>>;
  readonly players: readonly (PlayerData & { readonly slot: number })[];
  readonly waves: readonly [
    { readonly wave: 1; readonly enemies: readonly EnemyData[]; readonly summons: readonly EnemyData[] },
    { readonly wave: 2; readonly enemies: readonly EnemyData[]; readonly summons: readonly EnemyData[] },
  ];
  readonly turbulence: { readonly id: number; readonly battleEventId: number; readonly params: readonly number[];
    readonly ability: string };
  readonly pamEvents: PamEvents;
}
const elation = elationMoc as unknown as ElationData;
const turbulence = remembrance.turbulence;
const stageProfiles = () => mocTurbulenceProfiles(turbulence.aha, turbulence.params[1]);

interface ScenarioRegistration {
  readonly info: { readonly id: string; readonly replayId: string; readonly label: string; readonly location: string };
  readonly stageId: number;
  readonly players: () => readonly PlayerData[];
  readonly researchStop?: ResearchStop;
  readonly opening?: OpeningConfiguration;
  readonly defaultPreset: 'none' | 'recorded';
  readonly build: (opening: OpeningConfiguration) => BattleDefinition;
}

const registry = [
  {
    info: { id: 'archer-moc', replayId: data.version, label: 'Archer 队伍', location: '物竞天择 · 12 层节点二 · 第一波' },
    stageId: 30126122, researchStop: { kind: 'after-wave', wave: 1 },
    players: () => archerParty().map(p => p.build), defaultPreset: 'recorded',
    opening: {
      techniques: [{ actor: 'hyacine' }, { actor: 'cerydra', target: 'archer' }, { actor: 'sparkle' }, { actor: 'archer' }],
      initiation: { kind: 'technique', actor: 'archer' },
    },
    build: opening => archerScenario(opening, true),
  },
  {
    info: { id: 'remembrance-moc', replayId: remembrance.version, label: '遐蝶队伍', location: '物竞天择 · 12 层节点二 · 至第二阶段入场' },
    stageId: 30126122, researchStop: { kind: 'phase-entry', wave: 2, phase: 2, monsterId: 5034010 },
    players: () => remembrance.players, defaultPreset: 'recorded',
    opening: {
      techniques: remembrance.opening.filter(use => use.kind === 'technique').map(({ actor }) => ({ actor })),
      initiation: { kind: 'attack', actor: remembrance.opening.find(use => use.kind === 'attack')?.actor ?? '' },
    },
    build: remembranceScenario,
  },
  {
    info: { id: 'acheron-moc', replayId: acheronMoc.version, label: '黄泉队伍', location: '漆黑残响 · 12 层节点二 · 两波' },
    stageId: 30127122,
    players: () => acheronMoc.players as PlayerData[], defaultPreset: 'recorded',
    opening: {
      techniques: ['lingsha', 'sparkle', 'acheron'].map(actor => ({ actor })),
      initiation: { kind: 'technique', actor: 'acheron' },
    },
    build: opening => seasonScenario('acheron-moc', opening),
  },
  {
    info: { id: 'break-moc', replayId: breakMoc.version, label: '流萤队伍', location: '漆黑残响 · 12 层节点一 · 两波' },
    stageId: 30127121,
    players: () => breakMoc.players as PlayerData[], defaultPreset: 'none',
    opening: {
      techniques: ['harmony-trailblazer', 'fugue', 'dahlia', 'firefly'].map(actor => ({ actor })),
      initiation: { kind: 'technique', actor: 'firefly' },
    },
    build: opening => seasonScenario('break-moc', opening),
  },
  {
    info: { id: 'elation-moc', replayId: elation.version, label: '纯欢愉队伍', location: '漆黑残响 · 12 层节点三 · 两波' },
    stageId: 30127123,
    players: () => elation.players.toSorted((a, b) => a.slot - b.slot), defaultPreset: 'none',
    opening: { techniques: [], initiation: { kind: 'entry' } },
    build: elationScenario,
  },
  {
    info: { id: 'remembrance-black-echo-moc', replayId: 'moc-1037-5612-2-remembrance',
      label: '遐蝶队伍 · 漆黑残响', location: '漆黑残响 · 12 层节点二 · 两波' },
    stageId: 30127122,
    players: () => remembrance.players, defaultPreset: 'none',
    build: remembranceEchoScenario,
  },
] as const satisfies readonly ScenarioRegistration[];

function sceneInfo(entry: typeof registry[number]) {
  return Object.freeze({ ...entry.info, stageId: entry.stageId, hasRecording: "opening" in entry });
}

export const battleScenarios = Object.freeze([sceneInfo(registry[0]),
  ...registry.slice(1).map(sceneInfo)] as const);

function registration(id: string) {
  const entry = registry.find(entry => entry.info.id === id);
  if (!entry) throw new Error('未知战斗场景 ' + id);
  return entry;
}

export function scenarioTeam(id: string) {
  return openingCapabilities(profileRegistry, registration(id).players());
}

export function openingPreset(id: string, preset?: 'recorded' | 'none'): OpeningConfiguration {
  const entry: ScenarioRegistration = registration(id);
  preset ??= entry.opening ? 'recorded' : 'none';
  if (preset === 'none') return { techniques: [], initiation: { kind: 'entry' } };
  if (preset !== 'recorded') throw new Error('未知开战预设');
  if (!entry.opening) throw new Error('此场景没有录像配置');
  return validateOpening(scenarioTeam(id), entry.opening);
}

/** Current configuration projected from the versioned acceptance input. Schema 3 still uses its original adapter. */
export function acceptancePresetInput(id: string) {
  const entry: ScenarioRegistration = registration(id);
  const party = entry.players().map((player, i) => {
    const { id: key, avatarId, form, level, promotion, eidolon, traces, relics, lightCone, exRanks } = player;
    const build: NormalizedCharacterBuild = {
      key, avatarId, form, level, promotion, eidolon, traces,
      relics: relics.map(relic => ({ ...relic, subAffixes: relic.subAffixes.map(affix => ({ ...affix, step: affix.step ?? 0 })) })),
      exRankIds: Object.keys(exRanks ?? {}).map(Number),
      ...(lightCone ? { lightCone: { id: lightCone.id, level: lightCone.level,
        rank: lightCone.rank, promotion: lightCone.promotion! } } : {}),
    };
    return { slot: i + 1, build };
  });
  return {
    id, configuration: { stage: entry.stageId, party: structuredClone(party), worldLevel: 6,
      opening: openingPreset(id, entry.defaultPreset) },
    researchStop: entry.researchStop && { ...entry.researchStop },
  };
}

function configured(id: string, input: OpeningConfiguration, scenarioKey = id) {
  const team = scenarioTeam(id);
  const configuration = validateOpening(team, input);
  configuration.techniques.forEach(use => Object.freeze(use));
  Object.freeze(configuration.techniques);
  Object.freeze(configuration.initiation);
  Object.freeze(configuration);
  return { scenarioKey, configuration, opening: openingChoices(team, configuration, id === 'archer-moc') };
}

function seasonScenario(id: 'break-moc' | 'acheron-moc', input: OpeningConfiguration): BattleDefinition {
  const fixture = id === 'break-moc' ? breakMoc : acheronMoc;
  const party = fixture.players.map(build => ({ slot: build.slot, build: build as PlayerData }));
  return composeScenario(profileRegistry, {
    id: fixture.version, version: (id === 'break-moc' ? 'break-4:' : 'acheron-8:') + inputFingerprint(fixture),
    party, points: 3, pointLimit: 5, enemyCapacity: 5,
    ...configured(id, input),
    ...historicalEchoStage(id === 'break-moc' ? 30127121 : 30127122),
  });
}

function historicalEchoStage(stageId: 30127121 | 30127122) {
  const isBreak = stageId === 30127121;
  const fixture = isBreak ? breakMoc : acheronMoc;
  const waves = structuredClone(fixture.waves) as { enemies: EnemyData[]; summons: EnemyData[] }[];
  const [first, second] = waves;
  if (!first || !second || waves.length !== 2) throw new Error('漆黑残响波次不匹配');
  const start = (isBreak ? breakFirstWave : acheronFirstWave)(first.enemies, first.summons);
  const boss = (isBreak ? blackSamWave : hearseWave)(second.enemies, second.summons);
  const field = createBreakTurbulence(fixture.turbulence, waves.flatMap(w => [...w.enemies, ...w.summons]));
  return {
    enemies: start.entities, enemyProfiles: [...start.profiles, ...boss.profiles, field.profile],
    fieldListeners: field.listeners, fieldOpening: field.opening,
    nextWaves: [{ entities: boss.entities, opening: boss.opening }],
  };
}

function elationScenario(input: OpeningConfiguration): BattleDefinition {
  const [first, second] = elation.waves;
  const boss = second.enemies[0];
  const nanny = second.summons[0];
  if (!boss || !nanny) throw new Error('场景缺少帕姆王或合金保姆数据');
  const firstWave = elationWaveOne(first.enemies, first.summons);
  const invasion = gluttony(boss.id, 3);
  const support = gluttonySupport(3);
  const bossWave = pamKingWave(boss, nanny, elation.pamEvents);
  const performers = performersFor(elation.players);
  const field = createBreakTurbulence(elation.turbulence,
    elation.waves.flatMap(w => [...w.enemies, ...w.summons]), neutralProfile(performers));
  const party = elation.players.map(build => ({ slot: build.slot, build }));
  return composeScenario(profileRegistry, {
    id: elation.version,
    version: ['elation-30150-4', elation.provenance.upstreamCommit, inputFingerprint(elation), inputFingerprint(support.identity), inputFingerprint(input)].join(':'),
    inputKey: inputFingerprint({ turbulence: elation.turbulence, pamEvents: elation.pamEvents, invasion, support: support.identity }),
    party, points: 3, pointLimit: 5, enemyCapacity: 5,
    ...configured('elation-moc', input),
    enemies: first.enemies.map((enemy, position) => enemyDefinition(enemy, position + 1)),
    enemyProfiles: [...firstWave, ...bossWave.profiles, field.profile],
    fieldListeners: [support.listener, ...field.listeners],
    fieldOpening: [...elationOpening(performers, 94), ...field.opening],
    nextWaves: [{ entities: bossWave.entities, opening: [...bossWave.opening,
      { kind: 'modifier', modifier: invasion }] }],
  });
}

function archerParty() {
  return playerOrder.map((avatarId, index) => {
    const build = data.players.find(player => player.avatarId === avatarId);
    if (!build) throw new Error(`首波配装缺少 AvatarID ${avatarId}`);
    return { build, slot: index + 1, ...(build.id === 'hyacine' ? { servant: data.servant } : {}) };
  });
}

function archerScenario(input: OpeningConfiguration, recorded: boolean): BattleDefinition {
  const party = archerParty();
  const version = [
    'wave-one-19', ...(recorded ? ['recorded-opening'] : []),
    data.provenance.upstreamCommit, data.provenance.snapshotSha256, data.provenance.mocSha256, data.provenance.playerRuntimeSha256,
  ].join(':');
  return composeScenario(profileRegistry, {
    id: data.version, version, party,
    enemies: data.enemies.map((enemy, position) => enemyDefinition(enemy, position + 1)),
    enemyProfiles: [...createEnemyProfiles(data), ...(recorded ? stageProfiles() : [])],
    ...configured('archer-moc', input, recorded ? 'archer-moc' : 'wave-one'),
    points: 3, pointLimit: 5, enemyCapacity: 5,
    ...(recorded ? { fieldListeners: mocTurbulence(turbulence.params[0]), fieldOpening: turbulenceOpening(turbulence.aha) } : {}),
  });
}

export function waveOneOpening(): OpeningConfiguration {
  return { techniques: [{ actor: 'sparkle' }, { actor: 'hyacine' }, { actor: 'cerydra', target: 'archer' },
    { actor: 'archer' }], initiation: { kind: 'technique', actor: 'archer' } };
}

export function createWaveOneDefinition({ opening = waveOneOpening() }: { opening?: OpeningConfiguration } = {}): BattleDefinition {
  const definition = archerScenario(opening, false);
  return { ...definition, version: definition.version + ':phase-5.2', legacyInactiveEntanglementRefresh: true };
}

export function waveOneProvenance(): Readonly<Record<string, unknown>> {
  return structuredClone(data.provenance);
}

function remembranceScenario(input: OpeningConfiguration): BattleDefinition {
  const { waves, provenance } = remembrance;
  if (waves[0].fixture !== data.version) throw new Error('记忆队第一波锁定数据版本不一致');
  const party = remembranceParty();
  const boss = waves[1].enemies[0];
  const sprout = waves[1].summons[0];
  if (!boss || !sprout) throw new Error('场景缺少亚婆离或狂兽的胚芽');
  return composeScenario(profileRegistry, {
    id: remembrance.version,
    version: ['remembrance-36', provenance.upstreamCommit, provenance.snapshotSha256, provenance.mocSha256,
      provenance.playerRuntimeSha256, provenance.waveOneSha256].join(':'),
    party, inputKey: String(waves[1].summonEvent.speed), points: 3, pointLimit: 5, enemyCapacity: 5,
    enemies: data.enemies.map((enemy, index) => enemyDefinition(enemy, index + 1)),
    enemyProfiles: [...createEnemyProfiles(data), ...fallenProfiles(boss, sprout),
      ...stageProfiles()],
    fieldListeners: mocTurbulence(turbulence.params[0]), fieldOpening: turbulenceOpening(turbulence.aha),
    ...configured('remembrance-moc', input),
    nextWaves: [{ entities: [{
      ...enemyDefinition(boss, 1), phaseHp: boss.phases.slice(1).map(phase => phase.hp), natural: false,
    }], opening: fallenOpening(boss, sprout, waves[1].summonEvent.speed) }],
    stopAfterPhase: { wave: 2, entity: boss.id, phase: 2 },
  });
}

export function createScenarioDefinition(id: string, {
  enemySteering = false, opening = openingPreset(id, registration(id).defaultPreset),
}: { enemySteering?: boolean; opening?: OpeningConfiguration } = {}): BattleDefinition {
  if (typeof enemySteering !== 'boolean') throw new Error('敌方控制选项必须为布尔值');
  const entry = registration(id);
  const scene = entry.build(opening);
  const definition = { ...scene, version: scene.version + ':phase-5.2', legacyInactiveEntanglementRefresh: true };
  const reported: BattleDefinition = entry.stageId !== 30126122
    ? { ...definition, reportedNodeObjective: { kind: 'complete-waves', waves: 2, timeLimit: { kind: 'none' } } }
    : definition;
  return enemySteering ? { ...reported, enemySteering, version: `${reported.version}:enemy-steer-1` } : reported;
}

export function definitionForReplay(replay: import('../runtime.js').BattleReplay): BattleDefinition {
  if (replay.schema !== 3) throw new Error('不支持此回放版本，请重新生成 Schema 3 回放');
  const { scenarioKey, opening, enemySteering } = replay;
  if (!scenarioKey || !opening || typeof enemySteering !== 'boolean') throw new Error('回放缺少场景或开战配置');
  if (scenarioKey === 'wave-one' && !enemySteering) return createWaveOneDefinition({ opening });
  return createScenarioDefinition(scenarioKey, { opening, enemySteering });
}

function remembranceParty() {
  const { players, servants } = remembrance;
  return players.map(build => {
    const servant = servants[build.id];
    if (!servant) throw new Error(`场景缺少忆灵 ${build.id}`);
    return { slot: build.slot, build, servant };
  });
}

function remembranceEchoScenario(input: OpeningConfiguration): BattleDefinition {
  const id = 'remembrance-black-echo-moc';
  const party = remembranceParty();
  const { waves, turbulence } = acheronMoc;
  return composeScenario(profileRegistry, {
    id: registration(id).info.replayId,
    version: 'remembrance-echo-7:' + inputFingerprint({ party, waves, turbulence }),
    party, points: 3, pointLimit: 5, enemyCapacity: 5,
    ...configured(id, input),
    ...historicalEchoStage(30127122),
  });
}
