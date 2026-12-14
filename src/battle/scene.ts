import breakMoc from './data/break-moc.json' with { type: 'json' };
import { blackSamWave } from './profiles/black-sam.js';
import { breakFirstWave } from './profiles/break-wave.js';
import { createBreakTurbulence } from './profiles/break-turbulence.js';
import { inputFingerprint } from './replay-identity.js';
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
import type { BattleDefinition, Listener } from './types.js';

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
  { id: 'archer-moc', replayId: data.version, label: 'Archer 队伍', location: '物竞天择 · 12 层节点二 · 第一波' },
  { id: 'remembrance-moc', replayId: remembrance.version, label: '遐蝶队伍', location: '物竞天择 · 12 层节点二 · 至第二阶段入场' },
  { id: 'break-moc', replayId: breakMoc.version, label: '流萤队伍', location: '漆黑残响 · 12 层节点一 · 两波' },
] as const;

// Apply once on actual defeat, including break and super-break. Phase transitions and
// despawns do not publish entityDied for the attacker. Other scenarios keep their own routing.
export const defeatEnergy: Listener = {
  kind: 'entityDied',
  run(event, view) {
    if (!event.actor || !event.target || event.reason === 'summonerDied') return [];
    const attacker = view.entities.find(e => e.definition.id === event.actor);
    const victim = view.entities.find(e => e.definition.id === event.target);
    if (attacker?.definition.team !== 'ally' || attacker.hp <= 0 || !attacker.definition.energyMax ||
        victim?.definition.team !== 'enemy') return [];
    const rate = attacker.definition.stats.sp_rate ? view.stat(event.actor, 'sp_rate') : 0;
    return [{ kind: 'energy', entity: event.actor, source: event.actor, amount: 10 * (1 + rate) }];
  },
};

function breakScenario(techniques: readonly string[]): BattleDefinition {
  const waves = structuredClone(breakMoc.waves) as { enemies: EnemyData[]; summons: EnemyData[] }[];
  const [first, second] = waves;
  if (!first || !second || waves.length !== 2) throw new Error('漆黑残响波次不匹配');
  const start = breakFirstWave(first.enemies, first.summons);
  const boss = blackSamWave(second.enemies, second.summons);
  const field = createBreakTurbulence(breakMoc.turbulence, waves.flatMap(w => [...w.enemies, ...w.summons]));
  const starter = techniques.includes('firefly') ? 'firefly' : undefined;
  const party = breakMoc.players.map(build => ({ slot: build.slot, build: build as PlayerData }));
  return composeScenario(profileRegistry, {
    id: breakMoc.version, version: 'break-3:' + inputFingerprint(breakMoc),
    party, points: 3, pointLimit: 5, enemyCapacity: 5,
    ...(techniques.length ? { opening: [
      ...party.flatMap(({ build }): OpeningChoice[] => [
        { actor: build.id, kind: 'passive' }, { actor: build.id, kind: 'equipment' }, { actor: build.id, kind: 'entry', ...(starter && build.id === 'dahlia' ? { target: starter } : {}) },
      ]),
      ...techniques.map(actor => technique(actor, actor === 'dahlia' ? starter : undefined)),
    ] } : {}),
    enemies: start.entities, enemyProfiles: [...start.profiles, ...boss.profiles, field.profile],
    fieldListeners: [...field.listeners, defeatEnergy], fieldOpening: field.opening,
    nextWaves: [{ entities: boss.entities, opening: boss.opening }],
  });
}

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
    'wave-one-16', ...(recorded ? ['recorded-opening'] : []),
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
  const boss = waves[1].enemies[0];
  const sprout = waves[1].summons[0];
  if (!boss || !sprout) throw new Error('场景缺少亚婆离或狂兽的胚芽');
  return composeScenario(profileRegistry, {
    id: remembrance.version,
    version: ['remembrance-31', provenance.upstreamCommit, provenance.snapshotSha256, provenance.mocSha256,
      provenance.playerRuntimeSha256, provenance.waveOneSha256].join(':'),
    party, inputKey: String(waves[1].summonEvent.speed), points: 3, pointLimit: 5, enemyCapacity: 5,
    enemies: data.enemies.map((enemy, index) => enemyDefinition(enemy, index + 1)),
    enemyProfiles: [...createEnemyProfiles(data), ...fallenProfiles(boss, sprout),
      ...stageProfiles()],
    fieldListeners: mocTurbulence(turbulence.params[0]), fieldOpening: turbulenceOpening(turbulence.aha),
    opening: [...initialization, ...opening],
    nextWaves: [{ entities: [{
      ...enemyDefinition(boss, 1), phaseHp: boss.phases.slice(1).map(phase => phase.hp), natural: false,
    }], opening: fallenOpening(boss, sprout, waves[1].summonEvent.speed) }],
    stopAfterPhase: { wave: 2, entity: boss.id, phase: 2 },
  });
}

export function createScenarioDefinition(id: string, {
  enemySteering = false, breakTechniques = [],
}: { enemySteering?: boolean; breakTechniques?: readonly string[] } = {}): BattleDefinition {
  let definition: BattleDefinition;
  if (id === 'archer-moc') definition = archerScenario(true, true);
  else if (id === 'remembrance-moc') definition = remembranceScenario();
  else if (id === 'break-moc') {
    if (new Set(breakTechniques).size !== breakTechniques.length) throw new Error('重复秘技');
    definition = breakScenario(breakTechniques);
  } else throw new Error(`未知战斗场景 ${id}`);
  return enemySteering ? { ...definition, enemySteering, version: `${definition.version}:enemy-steer-1` } : definition;
}
