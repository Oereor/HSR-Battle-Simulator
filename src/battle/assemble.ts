import { diagnostic, type PartyConfiguration, type Result } from './build-contract.js';
import { EnemyBindingError } from './enemy-registry.js';
import type { OpeningConfiguration } from './opening.js';
import { playerCatalog, composePlayerScenario } from './profiles/player-catalog.js';
import { inputFingerprint } from './replay-identity.js';
import { BattleRuntime } from './runtime.js';
import { acceptancePresetInput, type ResearchStop } from './scene.js';
import { stageCatalog, type StageProfile, type StageSelection } from './stage-catalog.js';
import { composeStage } from './stage-battle.js';
import type { BattleDefinition } from './types.js';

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
  readonly activity?: {
    readonly invasionLevel?: 1 | 2 | 3;
    readonly supportLevel?: 1 | 2 | 3;
  };
}

export interface BattleSession {
  readonly stage: StageProfile;
  readonly definition: BattleDefinition;
  readonly runtime: BattleRuntime;
}

const defaultOpening: OpeningConfiguration = { techniques: [], initiation: { kind: 'entry' } };
const rulesVersion = 'endgame-node-1';

export function assemble(config: BattleConfiguration): Result<BattleSession> {
  return assembleBattle(config);
}

export function acceptancePreset(id: string) {
  const preset = acceptancePresetInput(id);
  const stage = stageCatalog.keys().find(key => key.stageId === preset.configuration.stage);
  if (!stage) throw new Error('验收预设的关卡缺失 ' + preset.configuration.stage);
  return { ...preset, configuration: { ...preset.configuration, stage } };
}

export function assembleAcceptancePreset(id: string, options?: Pick<BattleConfiguration, 'seed' | 'actionBudget' | 'tickBudget'>):
Result<BattleSession> {
  const { configuration, researchStop } = acceptancePreset(id);
  return assembleBattle({ ...configuration, ...options }, researchStop);
}

function assembleBattle(config: BattleConfiguration, researchStop?: ResearchStop): Result<BattleSession> {
  const selected = stageCatalog.lookup(config.stage);
  if (!selected.ok) return selected;
  const stage = selected.value;
  const key = { key: String(stage.stageId), version: stageCatalog.gameVersion };
  const { seed = 1, tickBudget, actionBudget, opening = defaultOpening, worldLevel, activity } = config;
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
  if (!researchStop && selected.diagnostics.some(item => item.code === 'STAGE_MECHANISM')) {
    return { ok: false, diagnostics: selected.diagnostics };
  }
  try {
    const composition = composeStage(stage, activity);
    let stopAfterPhase: BattleDefinition['stopAfterPhase'];
    if (researchStop?.kind === 'phase-entry') {
      const occurrence = stage.occurrences.find(member => member.wave === researchStop.wave && member.monsterId === researchStop.monsterId);
      const entities = researchStop.wave === 1 ? composition.enemies : composition.nextWaves?.[researchStop.wave - 2]?.entities;
      const target = entities?.find(entity => entity.enemyOccurrence === occurrence?.occurrenceId);
      if (!target) throw new Error('研究预设的阶段目标实体缺失');
      stopAfterPhase = { wave: researchStop.wave, entity: target.id, phase: researchStop.phase };
    }
    const result = composePlayerScenario(config.party, {
      ...composition, id: String(stage.stageId), version: rulesVersion,
      ...(worldLevel === undefined ? {} : { worldLevel }),
      points: 3, pointLimit: 5, enemyCapacity: stage.capacity,
      nodeObjective: stage.objective, ...(actionBudget === undefined ? {} : { nodeActionBudget: actionBudget }),
      ...(stopAfterPhase ? { stopAfterPhase } : {}),
      ...(researchStop?.kind === 'after-wave' ? { stopAfterWave: researchStop.wave } : {}),
      openingConfiguration: opening,
      inputKey: inputFingerprint({ stage, rulesVersion, player: playerCatalog.identity,
        stageData: stageCatalog.identity, worldLevel, seed, tickBudget, actionBudget, activity, researchStop }),
    });
    if (!result.ok) return { ok: false, diagnostics: [...result.diagnostics, ...selected.diagnostics] };
    const definition = result.value;
    return { ok: true, diagnostics: [...selected.diagnostics, ...result.diagnostics],
      value: { stage, definition, runtime: new BattleRuntime(definition, { seed,
        ...(tickBudget === undefined ? {} : { budget: tickBudget }) }) } };
  } catch (error) {
    const binding = error instanceof EnemyBindingError ? error : undefined;
    return { ok: false, diagnostics: [...selected.diagnostics, diagnostic(key, 'unsupported', binding?.code ?? 'STAGE_BINDING',
      binding?.occurrence ?? 'stage.occurrences', stage.stageId, error instanceof Error ? error.message : String(error))] };
  }
}
