import type { PropertyContribution } from '../stat/database-seed.js';
import type { Element } from './types.js';

export interface SkillData {
  readonly id: number;
  readonly name?: string;
  readonly level?: number;
  readonly params: readonly number[];
  readonly toughness?: readonly number[];
  readonly energy?: number;
  readonly cost?: number;
  readonly energyRatio?: number;
  readonly delayRatio?: number;
  readonly element?: Element;
}

export interface PlayerData {
  readonly ascension?: readonly SkillData[];
  readonly id: string;
  readonly avatarId: number;
  readonly name: string;
  readonly level: number;
  readonly eidolon: number;
  readonly form: number;
  readonly element: Element;
  readonly energyMax?: number;
  readonly path: string;
  readonly promotion: number;
  readonly properties: readonly PropertyContribution[];
  readonly stats: Readonly<Record<string, number>>;
  readonly lightCone?: LightConeData;
  readonly relics: readonly RelicInstance[];
  readonly relicSets: readonly { readonly id: number; readonly count: number;
    readonly bonuses: readonly { readonly required: number; readonly ability?: string; readonly params: readonly number[] }[] }[];
  readonly skills: Readonly<Record<string, SkillData>>;
  readonly traces: readonly { readonly pointId: string; readonly rawLevel: number }[];
  readonly exRanks?: Readonly<Record<string, readonly number[]>>;
  readonly ranks: Readonly<Record<string, readonly number[]>>;
  readonly traceParameters: Readonly<Record<string, readonly number[]>>;
}

export interface LightConeData {
  readonly promotion?: number;
  readonly id: number;
  readonly rank: number;
  readonly level: number;
  readonly path?: string;
  readonly params: readonly number[];
}

export interface RelicInstance {
  readonly tid: string;
  readonly type: number;
  readonly level: number;
  readonly mainAffixId: number;
  readonly subAffixes: readonly { readonly affixId: number; readonly cnt: number; readonly step: number }[];
}

export interface ServantData {
  readonly level?: number;
  readonly id: string;
  readonly servantId: number;
  readonly hpInherit?: unknown;
  readonly speedInherit?: unknown;
  readonly skills: Readonly<Record<string, SkillData>>;
}

export interface EnemyData {
  readonly phases?: readonly { readonly hp: number }[];
  readonly assistSpeed?: number;
  readonly support?: {
    readonly id: number;
    readonly name: string;
    readonly hp: number;
    readonly energy: number;
    readonly cost: number;
    readonly maxHpRatio: number;
    readonly toughness: number;
    readonly hitSplits: readonly number[];
    readonly source: readonly string[];
  };
  readonly initialAgRatio?: number;
  readonly id: string;
  readonly monsterId: number;
  readonly rank: 'Minion' | 'MinionLv2' | 'Elite' | 'LittleBoss' | 'BigBoss';
  readonly name: string;
  readonly level: number;
  readonly hp: number;
  readonly spd: number;
  readonly toughness: number;
  readonly atk: number;
  readonly def: number;
  readonly effectRes: number;
  readonly effectHit?: number;
  readonly debuffRes?: Readonly<Record<string, number>>;
  readonly resistances: Readonly<Partial<Record<Element, number>>>;
  readonly weaknesses: readonly Element[];
  readonly skills: Readonly<Record<string, SkillData>>;
}

export interface WaveOneData {
  readonly version: string;
  readonly provenance: Readonly<Record<string, unknown>>;
  readonly players: readonly PlayerData[];
  readonly enemies: readonly EnemyData[];
  readonly summon: EnemyData;
  readonly servant: ServantData;
}
