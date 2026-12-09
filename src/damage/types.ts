export type DamageKind = 'skill' | 'additional' | 'dot';
export type ToughnessState = 'unbroken' | 'broken' | 'none';

export interface Adjustment {
  readonly value: number;
  readonly name?: string;
}

export interface ReferenceComponent {
  readonly name?: string;
  readonly referenceValue: number;
  readonly baseMultiplier: number;
  readonly multiplierBonuses?: readonly Adjustment[];
}

export type BaseDamage =
  | {
      readonly mode: 'components';
      readonly components: readonly ReferenceComponent[];
      readonly flat?: readonly Adjustment[];
    }
  | { readonly mode: 'evaluated'; readonly value: number; readonly name?: string };

export type CriticalRule =
  | { readonly mode: 'disabled' }
  | {
      readonly mode: 'normal' | 'special';
      readonly didCrit: boolean;
      readonly critDamage: number;
      readonly critRate?: number;
    };

export interface DamageRequest {
  readonly kind: DamageKind;
  readonly base: BaseDamage;
  readonly critical: CriticalRule;
  readonly original?: readonly Adjustment[];
  readonly boosts?: readonly Adjustment[];
  readonly effectiveWeaken: number;
  readonly attackerLevel: number;
  readonly defense: {
    readonly base: number;
    readonly flat?: readonly Adjustment[];
    readonly boosts?: readonly Adjustment[];
    readonly reductions?: readonly Adjustment[];
    readonly ignores?: readonly Adjustment[];
  };
  readonly resistance: {
    readonly base: number;
    readonly boosts?: readonly Adjustment[];
    readonly reductions?: readonly Adjustment[];
    readonly penetrations?: readonly Adjustment[];
  };
  readonly vulnerabilities?: readonly Adjustment[];
  readonly reductions?: readonly Adjustment[];
  readonly toughness: ToughnessState;
}

export interface ComponentResult extends ReferenceComponent {
  readonly multiplierBonusTotal: number;
  readonly multiplier: number;
  readonly damage: number;
}

export type BaseDamageResult =
  | {
      readonly mode: 'components';
      readonly components: readonly ComponentResult[];
      readonly flat: readonly Adjustment[];
      readonly componentTotal: number;
      readonly flatTotal: number;
      readonly damage: number;
    }
  | { readonly mode: 'evaluated'; readonly damage: number; readonly name?: string };

interface AdditiveMultiplier {
  readonly terms: readonly Adjustment[];
  readonly sum: number;
  readonly multiplier: number;
}

export interface DamageResult {
  readonly kind: DamageKind;
  readonly base: BaseDamageResult;
  readonly original: { readonly terms: readonly Adjustment[]; readonly multiplier: number };
  readonly critical: {
    readonly rule: CriticalRule;
    readonly probability: number | null;
    readonly ordinaryMultiplier: number;
    readonly dotMultiplier: number;
    readonly selected: 'ordinary' | 'dot';
    readonly multiplier: number;
  };
  readonly boost: AdditiveMultiplier;
  readonly weaken: { readonly effective: number; readonly multiplier: number };
  readonly defense: {
    readonly attackerLevel: number;
    readonly levelTerm: number;
    readonly base: number;
    readonly flat: number;
    readonly boost: number;
    readonly reduction: number;
    readonly ignore: number;
    readonly percentFactor: number;
    readonly raw: number;
    readonly effective: number;
    readonly multiplier: number;
  };
  readonly resistance: {
    readonly base: number;
    readonly boost: number;
    readonly reduction: number;
    readonly penetration: number;
    readonly raw: number;
    readonly effective: number;
    readonly multiplier: number;
  };
  readonly vulnerability: AdditiveMultiplier;
  readonly mitigation: {
    readonly terms: readonly Adjustment[];
    readonly reductionMultiplier: number;
    readonly toughness: ToughnessState;
    readonly toughnessMultiplier: number;
    readonly raw: number;
    readonly floorApplied: boolean;
    readonly multiplier: number;
  };
  readonly damage: number;
}
