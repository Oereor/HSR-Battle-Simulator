import type { Aggregation } from './aggregation.js';

export const whiteStatKeys = ['hp', 'atk', 'def', 'spd'] as const;
export const statKeys = [
  ...whiteStatKeys, 'crit_rate', 'crit_dmg', 'break_dmg', 'break_efficiency', 'effect_hit', 'effect_res',
  'sp_rate', 'heal_rate', 'heal_taken', 'all_dmg', 'physical_dmg', 'fire_dmg',
  'ice_dmg', 'thunder_dmg', 'wind_dmg', 'quantum_dmg', 'imaginary_dmg', 'elation_dmg',
  'break_boost', 'super_break_boost', 'merrymake',
] as const;

export type EntityId = string;
export type WhiteStatKey = typeof whiteStatKeys[number];
export type StatKey = typeof statKeys[number];
export type StatView = 'white' | 'convertible' | 'converted' | 'effective';
export type StatLayer = 'convertible' | 'converted';

export interface StatTarget {
  readonly entity: EntityId;
  readonly stat: StatKey;
}

export interface StatRead extends StatTarget {
  readonly view: StatView;
}

export interface StatReading extends StatRead {
  readonly value: number;
}

export interface StatSeedSource {
  readonly source: string;
  readonly sourceId: string;
  readonly value: number;
  readonly propertyType?: string;
  readonly bucket?: 'base' | 'ratio' | 'flat' | 'direct';
}

interface StatSeedOrigin {
  readonly white?: number;
  readonly sources?: readonly StatSeedSource[];
}

export interface SplitStatSeed extends StatSeedOrigin {
  readonly mode: 'split';
  readonly effectiveOverride?: number;
  readonly convertible: number;
  readonly converted: number;
}

export interface TotalStatSeed extends StatSeedOrigin {
  readonly mode: 'total';
  readonly effective: number;
}

export type StatSeed = SplitStatSeed | TotalStatSeed;

export interface EntityStatSeed {
  readonly entity: EntityId;
  readonly stats: Readonly<Partial<Record<StatKey, StatSeed>>>;
}

export interface StatEffectSource {
  readonly effectId: string;
  readonly instanceId: string;
  readonly entity?: EntityId;
}

export interface ContributionIdentity {
  readonly id: string;
  readonly source: StatEffectSource;
  readonly target: StatTarget;
  readonly aggregation?: Aggregation;
}

export interface StatSnapshot {
  readonly revision: number;
  readonly reads: readonly StatReading[];
}

export interface ResolvedContribution extends ContributionIdentity {
  readonly layer: StatLayer;
  readonly operation: 'add' | 'whiteRatio';
  readonly value: number;
  readonly snapshot?: StatSnapshot;
}

export interface LiveContribution extends ContributionIdentity {
  readonly stage: 'conversion' | 'afterConversion';
  readonly reads: readonly StatRead[];
  readonly evaluate: (values: readonly number[]) => number;
}

interface ContributionAmount {
  readonly amount: number;
  /** Grouped contributions retain the actual pre-selection amount, including white scaling. */
  readonly rawAmount?: number;
  readonly suppressed?: boolean;
}

export type StatContributionDetail = ContributionAmount & (
  | Readonly<ResolvedContribution & { kind: 'resolved' }>
  | Readonly<Omit<LiveContribution, 'evaluate' | 'reads'> & {
      kind: 'live';
      layer: 'converted';
      reads: readonly StatReading[];
    }>);

export interface StatBreakdown {
  readonly ref: StatRead;
  readonly value: number;
  readonly seed: StatSeed;
  readonly contributions: readonly StatContributionDetail[];
}

export interface StatFrame {
  read(ref: StatRead): number;
  explain(ref: StatRead): StatBreakdown;
}
