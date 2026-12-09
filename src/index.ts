export { calculateDamage, ordinaryEnemyBaseDefense } from './damage/calculate.js';
export { assertDamageRequest, DamageError } from './damage/validation.js';
export type {
  Adjustment, BaseDamage, BaseDamageResult, ComponentResult, CriticalRule, DamageKind,
  DamageRequest, DamageResult, ReferenceComponent, ToughnessState,
} from './damage/types.js';
