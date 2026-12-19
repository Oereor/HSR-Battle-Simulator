import type { AliveMask, EntityState } from './types.js';

export function matchesAliveMask(entity: EntityState, mask: AliveMask): boolean {
  return entity.lifecycle === 'alive' || (mask === 'aliveOrLimbo' && entity.lifecycle === 'limbo');
}

export function isLiving(entity: EntityState): boolean {
  return matchesAliveMask(entity, 'alive');
}

export function isPresent(entity: EntityState): boolean {
  return matchesAliveMask(entity, 'aliveOrLimbo') || entity.lifecycle === 'depleted';
}
