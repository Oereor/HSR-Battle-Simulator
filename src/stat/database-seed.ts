// Adapted from HSR-Database src/lib/player/property-semantics.ts and stat-synthesis.ts
// at 7c14aacfafed74592ecb6cef682a8bbc35a8071c.
// Copyright (c) 2026 oereor. MIT licensed, see this repository's LICENSE.

import type { EntityId, EntityStatSeed, SplitStatSeed, StatKey, StatSeedSource } from './types.js';
import { finite, isWhiteStat, requireId, requireList, requireObject, StatError } from './validation.js';

const propertySemantics = {
  BaseHP: { target: 'hp', bucket: 'base' },
  HPAddedRatio: { target: 'hp', bucket: 'ratio' },
  HPDelta: { target: 'hp', bucket: 'flat' },
  BaseAttack: { target: 'atk', bucket: 'base' },
  AttackAddedRatio: { target: 'atk', bucket: 'ratio' },
  AttackDelta: { target: 'atk', bucket: 'flat' },
  BaseDefence: { target: 'def', bucket: 'base' },
  DefenceAddedRatio: { target: 'def', bucket: 'ratio' },
  DefenceDelta: { target: 'def', bucket: 'flat' },
  BaseSpeed: { target: 'spd', bucket: 'base' },
  SpeedAddedRatio: { target: 'spd', bucket: 'ratio' },
  SpeedDelta: { target: 'spd', bucket: 'flat' },
  CriticalChanceBase: { target: 'crit_rate', bucket: 'direct' },
  CriticalDamageBase: { target: 'crit_dmg', bucket: 'direct' },
  BreakDamageAddedRatioBase: { target: 'break_dmg', bucket: 'direct' },
  StatusProbabilityBase: { target: 'effect_hit', bucket: 'direct' },
  StatusResistanceBase: { target: 'effect_res', bucket: 'direct' },
  SPRatioBase: { target: 'sp_rate', bucket: 'direct' },
  HealRatioBase: { target: 'heal_rate', bucket: 'direct' },
  HealTakenRatio: { target: 'heal_taken', bucket: 'direct' },
  AllDamageTypeAddedRatio: { target: 'all_dmg', bucket: 'direct' },
  PhysicalAddedRatio: { target: 'physical_dmg', bucket: 'direct' },
  FireAddedRatio: { target: 'fire_dmg', bucket: 'direct' },
  IceAddedRatio: { target: 'ice_dmg', bucket: 'direct' },
  ThunderAddedRatio: { target: 'thunder_dmg', bucket: 'direct' },
  WindAddedRatio: { target: 'wind_dmg', bucket: 'direct' },
  QuantumAddedRatio: { target: 'quantum_dmg', bucket: 'direct' },
  ImaginaryAddedRatio: { target: 'imaginary_dmg', bucket: 'direct' },
  ElationDamageAddedRatioBase: { target: 'elation_dmg', bucket: 'direct' },
} as const satisfies Record<string, { target: StatKey; bucket: NonNullable<StatSeedSource['bucket']> }>;

type PlayerPropertyType = keyof typeof propertySemantics;

export interface PropertyContribution {
  readonly propertyType: string;
  readonly value: number;
  readonly source: string;
  readonly sourceId: string;
}

type StatBuckets = {
  base?: number;
  ratio: number;
  flat: number;
  direct: number;
  sources: StatSeedSource[];
};

function isPlayerPropertyType(value: string): value is PlayerPropertyType {
  return Object.hasOwn(propertySemantics, value);
}

export function createStatSeedFromPropertyContributions(
  entity: EntityId,
  contributions: readonly PropertyContribution[],
): EntityStatSeed {
  requireId(entity, 'entity');
  requireList(contributions, 'properties');
  const buckets = new Map<StatKey, StatBuckets>();
  for (const [index, item] of contributions.entries()) {
    const path = `properties[${index}]`;
    requireObject(item, path);
    const { propertyType, source, sourceId } = item;
    if (typeof propertyType !== 'string' || !isPlayerPropertyType(propertyType)) {
      throw new StatError(`${path}.propertyType`, `unknown static property ${String(propertyType)}`);
    }
    requireId(source, `${path}.source`);
    requireId(sourceId, `${path}.sourceId`);
    const value = finite(item.value, `${path}.value`);
    const { target, bucket } = propertySemantics[propertyType];
    let entry = buckets.get(target);
    if (entry === undefined) {
      entry = { ratio: 0, flat: 0, direct: 0, sources: [] };
      buckets.set(target, entry);
    }
    entry[bucket] = finite((entry[bucket] ?? 0) + value, `${path}.${bucket}`);
    entry.sources.push(Object.freeze({ propertyType, bucket, source, sourceId, value }));
  }

  const stats: Partial<Record<StatKey, SplitStatSeed>> = {};
  for (const [stat, entry] of buckets) {
    const path = `stats[${JSON.stringify(entity)}].${stat}`;
    const { base, ratio, flat, direct, sources } = entry;
    if (isWhiteStat(stat)) {
      if (base === undefined || base < 0) {
        throw new StatError(`${path}.white`, 'expected an explicit nonnegative white value');
      }
      const convertible = finite(base * (1 + ratio) + flat + direct, `${path}.convertible`);
      stats[stat] = Object.freeze({
        mode: 'split', white: base, convertible, converted: 0, sources: Object.freeze(sources),
      });
    } else {
      const convertible = finite(direct + (base ?? 0) + flat, `${path}.convertible`);
      stats[stat] = Object.freeze({ mode: 'split', convertible, converted: 0, sources: Object.freeze(sources) });
    }
  }
  return Object.freeze({ entity, stats: Object.freeze(stats) });
}
