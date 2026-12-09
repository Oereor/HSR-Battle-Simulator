export { calculateDamage, ordinaryEnemyBaseDefense } from './damage/calculate.js';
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
