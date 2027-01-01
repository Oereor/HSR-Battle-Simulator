export { calculateDamage, ordinaryEnemyBaseDefense } from './damage/calculate.js';
export { calculateBreakDamage } from './damage/break.js';
export type { BreakDamageRequest, BreakDamageResult } from './damage/break.js';
export { assertDamageRequest, DamageError } from './damage/validation.js';
export type {
  Adjustment, BaseDamage, BaseDamageResult, ComponentResult, CriticalRule, DamageKind,
  DamageRequest, DamageResult, ReferenceComponent, ToughnessState,
} from './damage/types.js';
export { createStatSeedFromPropertyContributions } from './stat/database-seed.js';
export type { PropertyContribution } from './stat/database-seed.js';
export { evaluateStats } from './stat/evaluate.js';
export { StatError } from './stat/validation.js';
export type {
  ContributionIdentity, EntityId, EntityStatSeed, LiveContribution, ResolvedContribution, SplitStatSeed,
  StatBreakdown, StatContributionDetail, StatEffectSource, StatFrame, StatKey, StatLayer, StatRead, StatReading,
  StatSeed, StatSeedSource, StatSnapshot, StatTarget, StatView, TotalStatSeed, WhiteStatKey,
} from './stat/types.js';
export { defineProfile, expr, task, target } from './battle/dsl/builders.js';
export { compileProfile, validateProfile, type ValidationResult } from './battle/dsl/validation.js';
export { createEntityProfile, createProfileBehavior } from './battle/dsl/adapter.js';
export { DslError } from './battle/dsl/diagnostics.js';
export type { DslProfile, DslModifier, DslSkill, DslBindings, CompiledProfile, Expr, Predicate, Selector,
  Ability, Task, Tasks, Immediate, Trigger } from './battle/dsl/ast.js';
export { BattleRuntime } from './battle/runtime.js';
export { openingCapabilities, validateOpening } from './battle/opening.js';
export type { OpeningConfiguration, TechniqueUse, BattleInitiation, OpeningMember, TechniqueRules } from './battle/opening.js';
export { definitionForReplay, openingPreset, scenarioTeam, waveOneOpening, battleScenarios,
  createScenarioDefinition, createWaveOneDefinition, waveOneProvenance } from './battle/scene.js';
export { composeBuild, composeScenario, ProfileRegistry } from './battle/composition.js';
export { profileRegistry } from './battle/profiles/allies.js';
export type { CharacterDefinition, OpeningChoice, PartyMember } from './battle/composition.js';
export type { LightConeData, PlayerData, RelicInstance, ServantData } from './battle/scene-types.js';
export type { BattleCheckpointSummary, EntityInspection, InspectedAttribute, InspectionContribution, InspectionEffect,
  InspectionResource } from './battle/inspection.js';
export { compareObservations, projectSimulationPoints } from './battle/verification.js';
export type { GameObservation, SemanticAnchor, SimulationPoint, VerificationReport } from './battle/verification.js';
export type { BattleOptions, BattleReplay, ReplayInput } from './battle/runtime.js';
export type {
  ActionHistoryRow, ActionKind, ActionOrderProjection, ActionOrderRelation, BattleCheckpoint, NaturalActionGroup, TimelineAdjustment, UltimateOption,
  Attack, BattleDamageTrace, BattleDefinition, BattleSnapshot, BattleStatus, BattleView, SuperBreakDamageTrace, ToughnessRecord, ToughnessTrace, Conversion, ClosingReduction, ProfileBehavior, ElationDamageTrace, BreakDamageTrace, DamageTrace, Effect, EntityDefinition,
  EntityProfile, EntityState, ExecutionContext, Fact, Hit, InputWindow, InsertKind, Listener, Modifier, PendingRequest,
  Request, RequestPriority, RequestStage, RequestWindow, Skill, Step, TraceEntry,
} from './battle/types.js';
export type { BreakOrigin } from './battle/break.js';
export { assertBreakDamageRequest } from './damage/break.js';
export { assertSuperBreakDamageRequest, assertElationDamageRequest, calculateSuperBreakDamage, calculateElationDamage,
  matchesDamageCategory } from './damage/special.js';
export type { CalculationKind, DamageCategory, SuperBreakDamageRequest, SuperBreakDamageResult,
  ElationDamageRequest, ElationDamageResult } from './damage/special.js';
export { isBroken, hasWeakness } from './battle/toughness.js';
export type { ExtraToughness } from './battle/toughness.js';
export { actionDamageEntry, type ActionDamageEntry } from './battle/presentation.js';
export * from './battle/build-contract.js';
export { importLocal, type LocalLibrary } from './battle/import-local.js';
export * from './battle/profiles/player-catalog.js';
export { assemble, type BattleConfiguration, type BattleSession } from './battle/assemble.js';
export { solveBattle, checkSolverStability } from './battle/solver.js';
export type { SolverOptions, SolverBudget, SolverHooks, SolverPrefix, SolverProgress, SolverStability,
  SolverResult, SolverStatus, SolverVictory } from './battle/solver.js';
export { formatOperationAxis } from './battle/operation-axis.js';
export { currentBattleIdentity, type BattleIdentity } from './battle/assemble.js';
export { exportPortableReplay, restorePortableReplay, restorePortableReplayAsync, parsePortableReplay,
  ReplayValidationError, portableReplayLimits } from './battle/portable-replay.js';
export type { PortableReplay, RandomEvidence, ReplayRestoreOptions } from './battle/portable-replay.js';
export { PlaybackProjection, projectPlaybackDamage, aggregatePlaybackDamage } from './battle/playback.js';
export type { PlaybackNode, PlaybackDamage } from './battle/playback.js';
export { acceptancePreset, assembleAcceptancePreset } from './battle/acceptance/presets.js';
export { stageCatalog, type StageCatalog, type StageKey, type StageProfile,
  type StageEffectConfig, type StageSelection, type EnemyCatalogData, type StageOccurrence } from './battle/stage-catalog.js';
export type { StageTiming } from './battle/timeline.js';
export type { NodeInterruption, NodeObjective, NodeResult, NodeTimeLimit } from './battle/node-objective.js';
export { bindEnemyWave, enemyRegistry, type EnemyOccurrence, type EnemyRelations } from './battle/enemy-registry.js';
export { compileRules, ruleSemantics, type RuleProfile, type RuleTemplate, type RuleClause, type RuleValue } from './battle/dsl/rules.js';
export type { Aggregation } from './stat/aggregation.js';
export { effectiveShield } from './battle/shield.js';
export { createRuleCharacter } from './battle/dsl/character.js';
