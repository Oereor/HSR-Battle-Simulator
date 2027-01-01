import { diagnostic, type PartyConfiguration, type Result } from './build-contract.js';
import { EnemyBindingError } from './enemy-registry.js';
import { openingCapabilities, type OpeningConfiguration } from './opening.js';
import { playerCatalog, composePlayerScenario, phaseSixFourPlayerSource, usesPhaseSixFourData } from './profiles/player-catalog.js';
import { inputFingerprint } from './replay-identity.js';
import { BattleRuntime } from './runtime.js';
import { stageCatalog, type StageProfile, type StageSelection } from './stage-catalog.js';
import { composeStage } from './stage-battle.js';
import type { BattleDefinition } from './types.js';
import playerManifest from './data/player-manifest.json' with { type: 'json' };
import { parseBuild } from './import-local.js';

export interface BattleConfiguration {
  readonly party: PartyConfiguration;
  readonly stage: StageSelection;
  readonly opening?: OpeningConfiguration;
  readonly worldLevel?: number;
  readonly seed?: number;
  /** User limit in cumulative action value. */
  readonly actionBudget?: number;
  /** Engine limit in execution ticks. */
  readonly tickBudget?: number;
  readonly quadrant?: number;
  readonly activity?: {
    readonly invasionLevel?: 1 | 2 | 3;
    readonly supportLevel?: 1 | 2 | 3;
  };
}

export interface BattleSession {
  readonly configuration: BattleConfiguration;
  readonly identity: BattleIdentity;
  readonly members: readonly { readonly memberId: string; readonly slot: number; readonly entityId: string }[];
  readonly stage: StageProfile;
  readonly definition: BattleDefinition;
  readonly runtime: BattleRuntime;
}

const defaultOpening: OpeningConfiguration = { techniques: [], initiation: { kind: 'entry' } };
const activeRules = 'endgame-node-10';

export interface BattleIdentity {
  readonly engine: string;
  readonly random: string;
  readonly player: string;
  readonly stage: string;
  readonly game: string;
  readonly upstream: string;
  readonly database: string;
  readonly playerUpstream: string;
  readonly playerDatabase: string;
}

export function currentBattleIdentity(stage?: StageSelection, party?: PartyConfiguration): BattleIdentity {
  const source = stageCatalog.provenance(stage);
  const usesNewProfiles = Array.isArray(party) && party.some(member => usesPhaseSixFourData(member?.build));
  const baseRules = source.type === undefined ? activeRules : 'arbitration-node-4';
  const rules = usesNewProfiles ? `${baseRules}-profiles-6.4` : baseRules;
  return { engine: rules + '/stable-av-1/portable-1', random: 'lcg32-1664525-1013904223-1',
    player: usesNewProfiles ? phaseSixFourPlayerSource.identity : playerCatalog.identity, stage: source.identity, game: source.gameVersion,
    upstream: source.upstreamCommit, database: source.databaseCommit,
    playerUpstream: usesNewProfiles ? phaseSixFourPlayerSource.upstream : playerManifest.upstream, playerDatabase: playerManifest.database };
}

export function assemble(config: BattleConfiguration): Result<BattleSession> {
  return assembleBattle(config);
}

/** The same capabilities used during assembly, for callers enumerating opening configurations. */
export function battleOpeningCapabilities(configuration: BattleConfiguration) {
  const players = configuration.party.map(({ build }) => {
    const resolved = playerCatalog.resolve(build, configuration.worldLevel);
    if (!resolved.ok) throw new Error(resolved.diagnostics.map(item => item.reason).join(' · '));
    return resolved.value.player;
  });
  return openingCapabilities(playerCatalog.characters, players);
}

export type ResearchStop = { readonly kind: 'after-wave'; readonly wave: number } |
  { readonly kind: 'phase-entry'; readonly wave: number; readonly phase: number; readonly monsterId: number };

export function assembleBattle(config: BattleConfiguration, researchStop?: ResearchStop): Result<BattleSession> {
  if (!config || typeof config !== 'object' || Array.isArray(config)) return { ok: false, diagnostics: [
    diagnostic({ key: 'configuration' }, 'invalid', 'BATTLE_CONFIGURATION', 'configuration', 'configuration', '战斗配置格式无效')] };
  const selected = stageCatalog.lookup(config.stage);
  if (!selected.ok) return selected;
  const stage = selected.value;
  const identity = currentBattleIdentity(stage.stageId, config.party);
  const version = identity.engine.split('/')[0]!;
  const key = { key: String(stage.stageId), version: identity.game };
  const { seed = 1, tickBudget = 100_000, actionBudget, opening = defaultOpening, worldLevel, activity, quadrant } = config;
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff ||
      (tickBudget !== undefined && (!Number.isSafeInteger(tickBudget) || tickBudget < 1)) ||
      (actionBudget !== undefined && (!Number.isFinite(actionBudget) || actionBudget < 0))) {
    return { ok: false, diagnostics: [diagnostic(key, 'invalid', 'BATTLE_EXECUTION', 'seed/budget',
      stage.stageId, '随机种子或执行预算超出范围')] };
  }
  if (activity && (!stage.activityDefaults ||
      [activity.invasionLevel, activity.supportLevel].some(level => level !== undefined && ![1, 2, 3].includes(level)))) {
    return { ok: false, diagnostics: [diagnostic(key, 'invalid', 'STAGE_ACTIVITY', 'activity',
      stage.stageId, '所选节点不支持该活动配置')] };
  }
  const options = stage.quadrantOptions ?? [];
  const selectedQuadrant = options.find(option => option.id === quadrant);
  if (options.length ? !selectedQuadrant : quadrant !== undefined) {
    return { ok: false, diagnostics: [diagnostic(key, 'invalid', 'STAGE_QUADRANT', 'quadrant',
      stage.stageId, options.length ? '请选择一个当前关卡允许的裁决象限' : '所选节点不支持裁决象限')] };
  }
  if (!researchStop && selected.diagnostics.some(item => item.code === 'STAGE_MECHANISM')) {
    return { ok: false, diagnostics: selected.diagnostics };
  }
  try {
    const composition = composeStage(stage, activity, selectedQuadrant);
    let stopAfterPhase: BattleDefinition['stopAfterPhase'];
    if (researchStop?.kind === 'phase-entry') {
      const occurrence = stage.occurrences.find(member => member.wave === researchStop.wave && member.monsterId === researchStop.monsterId);
      const entities = researchStop.wave === 1 ? composition.enemies : composition.nextWaves?.[researchStop.wave - 2]?.entities;
      const target = entities?.find(entity => entity.enemyOccurrence === occurrence?.occurrenceId);
      if (!target) throw new Error('研究预设的阶段目标实体缺失');
      stopAfterPhase = { wave: researchStop.wave, entity: target.id, phase: researchStop.phase };
    }
    const result = composePlayerScenario(config.party, {
      ...composition, id: String(stage.stageId), version,
      ...(worldLevel === undefined ? {} : { worldLevel }),
      points: 3, pointLimit: 5, enemyCapacity: stage.capacity,
      nodeObjective: stage.objective, ...(actionBudget === undefined ? {} : { nodeActionBudget: actionBudget }),
      ...(stage.timing ? { stageTiming: stage.timing } : {}),
      ...(stopAfterPhase ? { stopAfterPhase } : {}),
      ...(researchStop?.kind === 'after-wave' ? { stopAfterWave: researchStop.wave } : {}),
      openingConfiguration: opening,
      inputKey: inputFingerprint({ stage, rulesVersion: version, player: identity.player,
        stageData: identity.stage, worldLevel, seed, tickBudget, actionBudget, activity, researchStop, quadrant }),
    });
    if (!result.ok) return { ok: false, diagnostics: [...result.diagnostics, ...selected.diagnostics] };
    const definition = result.value;
    const party: PartyConfiguration = config.party.map(({ slot, build }) => {
      const parsed = parseBuild(build);
      if (!parsed.ok) throw new Error('角色配置无法规范化');
      return { slot, build: parsed.value };
    }).sort((a, b) => a.slot - b.slot);
    const configuration: BattleConfiguration = structuredClone({ party,
      stage: { mode: stage.mode, season: stage.season, floor: stage.floor, node: stage.node, stageId: stage.stageId },
      seed, tickBudget, opening: definition.configuration ?? opening,
      ...(worldLevel === undefined ? {} : { worldLevel }),
      ...(actionBudget === undefined ? {} : { actionBudget }),
      ...(quadrant === undefined ? {} : { quadrant }),
      ...(activity === undefined ? {} : { activity: {
        ...(activity.invasionLevel === undefined ? {} : { invasionLevel: activity.invasionLevel }),
        ...(activity.supportLevel === undefined ? {} : { supportLevel: activity.supportLevel }),
      } }),
    });
    return { ok: true, diagnostics: [...selected.diagnostics, ...result.diagnostics],
      value: { configuration, identity, members: party.map(({ slot, build }) => {
        const entity = definition.entities.find(entity => entity.team === 'ally' && !entity.summoner && entity.avatarId === build.avatarId);
        if (!entity) throw new Error('队员实体身份缺失');
        return { memberId: build.key, slot, entityId: entity.id };
      }), stage, definition, runtime: new BattleRuntime(definition, { seed,
        ...(tickBudget === undefined ? {} : { budget: tickBudget }) }) } };
  } catch (error) {
    const binding = error instanceof EnemyBindingError ? error : undefined;
    return { ok: false, diagnostics: [...selected.diagnostics, diagnostic(key, 'unsupported', binding?.code ?? 'STAGE_BINDING',
      binding?.occurrence ?? 'stage.occurrences', stage.stageId, error instanceof Error ? error.message : String(error))] };
  }
}
