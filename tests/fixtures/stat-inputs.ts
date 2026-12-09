import type {
  ContributionIdentity, EntityStatSeed, ResolvedContribution, StatKey, StatRead, StatSeed, StatView,
} from '../../src/index.js';

export function split(convertible: number, converted = 0, white?: number): StatSeed {
  return { mode: 'split', convertible, converted, ...(white === undefined ? {} : { white }) };
}

export function seed(entity: string, stats: EntityStatSeed['stats']): EntityStatSeed {
  return { entity, stats };
}

export function ref(entity: string, stat: StatKey, view: StatView = 'effective'): StatRead {
  return { entity, stat, view };
}

export function effect(id: string, entity: string, stat: StatKey, source?: string): ContributionIdentity {
  return {
    id, target: { entity, stat },
    source: { effectId: id, instanceId: `${id}:1`, ...(source === undefined ? {} : { entity: source }) },
  };
}

export function add(
  id: string, entity: string, stat: StatKey, value: number, layer: ResolvedContribution['layer'] = 'convertible',
): ResolvedContribution {
  return { ...effect(id, entity, stat), layer, operation: 'add', value };
}
