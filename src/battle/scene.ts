import { composeScenario } from './composition.js';
import type { OpeningChoice } from './composition.js';
import waveOne from './data/wave-one.json' with { type: 'json' };
import remembranceMoc from './data/remembrance-moc.json' with { type: 'json' };
import { profileRegistry } from './profiles/allies.js';
import { createEnemyProfiles, enemyDefinition } from './profiles/enemies.js';
import { fallenOpening, fallenProfiles } from './profiles/fallen.js';
import { mocTurbulence, mocTurbulenceProfiles, turbulenceOpening } from './profiles/moc-turbulence.js';
import type { MocAhaData } from './profiles/moc-turbulence.js';
import type { EnemyData, PlayerData, ServantData, WaveOneData } from './scene-types.js';
import type { BattleDefinition } from './types.js';

const data = waveOne as WaveOneData;
const playerOrder = [1015, 1306, 1412, 1409] as const;
const technique = (actor: string, target?: string): OpeningChoice =>
  ({ kind: 'technique', actor, ...(target === undefined ? {} : { target }) });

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
const turbulence = remembrance.turbulence;
const stageProfiles = () => mocTurbulenceProfiles(turbulence.aha, turbulence.params[1]);

export const battleScenarios = [
  { id: 'archer-moc', label: 'Archer 队伍', location: '物竞天择 · 12 层节点二 · 第一波' },
  { id: 'remembrance-moc', label: '遐蝶队伍', location: '物竞天择 · 12 层节点二 · 至第二阶段入场' },
] as const;

function archerScenario(hyacineTechnique: boolean, recorded: boolean): BattleDefinition {
  const party = playerOrder.map((avatarId, index) => {
    const build = data.players.find(player => player.avatarId === avatarId);
    if (!build) throw new Error(`首波配装缺少 AvatarID ${avatarId}`);
    return { build, slot: index + 1, ...(build.id === 'hyacine' ? { servant: data.servant } : {}) };
  });
  const passive: OpeningChoice[] = party.map(({ build }) => ({ kind: 'passive', actor: build.id }));
  const gear: OpeningChoice[] = party.map(({ build }) => ({ kind: 'equipment', actor: build.id }));
  const actionSequence = recorded
    ? [technique('hyacine'), technique('sparkle'), technique('archer'), technique('cerydra', 'archer')]
    : [technique('sparkle'), ...(hyacineTechnique ? [technique('hyacine')] : []),
      technique('archer'), technique('cerydra', 'archer')];
  const version = [
    recorded ? 'wave-one-10' : 'wave-one-9', ...(recorded ? ['recorded-opening'] : []),
    ...(hyacineTechnique ? [] : ['no-hyacine-technique']),
    data.provenance.upstreamCommit, data.provenance.snapshotSha256, data.provenance.mocSha256, data.provenance.playerRuntimeSha256,
  ].join(':');
  return composeScenario(profileRegistry, {
    id: data.version, version, party,
    enemies: data.enemies.map((enemy, position) => enemyDefinition(enemy, position + 1)),
    enemyProfiles: [...createEnemyProfiles(data), ...(recorded ? stageProfiles() : [])],
    opening: [...passive, ...gear, ...actionSequence],
    points: 3, pointLimit: 5, enemyCapacity: 5,
    ...(recorded ? { fieldListeners: mocTurbulence(turbulence.params[0]), fieldOpening: turbulenceOpening(turbulence.aha) } : {}),
  });
}

export function createWaveOneDefinition({ hyacineTechnique = true } = {}): BattleDefinition {
  return archerScenario(hyacineTechnique, false);
}

export function waveOneProvenance(): Readonly<Record<string, unknown>> {
  return structuredClone(data.provenance);
}

function remembranceScenario(): BattleDefinition {
  const { players, servants, opening, waves, provenance } = remembrance;
  if (waves[0].fixture !== data.version) throw new Error('记忆队第一波锁定数据版本不一致');
  const party = players.map(build => {
    const servant = servants[build.id];
    if (!servant) throw new Error(`场景缺少忆灵 ${build.id}`);
    return { slot: build.slot, build, servant };
  });
  const initialization = party.flatMap(({ build }): OpeningChoice[] => [
    { actor: build.id, kind: 'passive' }, { actor: build.id, kind: 'equipment' },
  ]);
  // Overworld input order is recorded in opening. The battle enter callbacks run
  // Castorice's HP cost at -81, then Hyacine's healing callback at -80.
  const techniqueCallbacks = [...opening.filter(choice => choice.actor !== 'hyacine'), technique('hyacine')];
  const boss = waves[1].enemies[0];
  const sprout = waves[1].summons[0];
  if (!boss || !sprout) throw new Error('场景缺少亚婆离或狂兽的胚芽');
  return composeScenario(profileRegistry, {
    id: remembrance.version,
    version: ['remembrance-22', provenance.upstreamCommit, provenance.snapshotSha256, provenance.mocSha256,
      provenance.playerRuntimeSha256, provenance.waveOneSha256].join(':'),
    party, points: 3, pointLimit: 5, enemyCapacity: 5,
    enemies: data.enemies.map((enemy, index) => enemyDefinition(enemy, index + 1)),
    enemyProfiles: [...createEnemyProfiles(data), ...fallenProfiles(boss, sprout),
      ...mocTurbulenceProfiles(turbulence.aha, turbulence.params[1], { 30: 2.02222, 40: 2.22857 }, 2.0492)],
    fieldListeners: mocTurbulence(turbulence.params[0]), fieldOpening: turbulenceOpening(turbulence.aha),
    opening: [...initialization, ...techniqueCallbacks],
    nextWaves: [{ entities: [{
      ...enemyDefinition(boss, 1), phaseHp: boss.phases.slice(1).map(phase => phase.hp), natural: false,
    }], opening: fallenOpening(boss, sprout, waves[1].summonEvent.speed) }],
    stopAfterPhase: { wave: 2, entity: boss.id, phase: 2 },
  });
}

export function createScenarioDefinition(id: string, { enemySteering = false } = {}): BattleDefinition {
  let definition: BattleDefinition;
  if (id === 'archer-moc') definition = archerScenario(true, true);
  else if (id === 'remembrance-moc') definition = remembranceScenario();
  else throw new Error(`未知战斗场景 ${id}`);
  return enemySteering ? { ...definition, enemySteering, version: `${definition.version}:enemy-steer-1` } : definition;
}
