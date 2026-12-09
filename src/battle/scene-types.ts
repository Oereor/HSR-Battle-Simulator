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
  readonly element?: Element;
}

export interface PlayerData {
  readonly id: string;
  readonly avatarId: number;
  readonly name: string;
  readonly level: number;
  readonly eidolon: number;
  readonly form: number;
  readonly element: Element;
  readonly energyMax: number;
  readonly properties: readonly PropertyContribution[];
  readonly stats: Readonly<Record<string, number>>;
  readonly lightCone: { readonly id: number; readonly rank: number; readonly level: number; readonly params: readonly number[] };
  readonly relicSets: readonly { readonly id: number; readonly count: number;
    readonly bonuses: readonly { readonly required: number; readonly params: readonly number[] }[] }[];
  readonly skills: Readonly<Record<string, SkillData>>;
  readonly traces: unknown;
  readonly ranks: Readonly<Record<string, readonly number[]>>;
  readonly traceParameters: Readonly<Record<string, readonly number[]>>;
}

export interface EnemyData {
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
  readonly servant: { readonly id: string; readonly servantId: number; readonly hpInherit?: unknown;
    readonly speedInherit?: unknown; readonly skills: Readonly<Record<string, SkillData>> };
}
