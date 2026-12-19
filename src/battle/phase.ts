import type { EntityState } from './types.js';

export function awaitingPhase(entity: EntityState, owner: EntityState): boolean {
  return entity.lifecycle === 'limbo' && owner.lifecycle === 'limbo' &&
    (entity.definition.hpOwner ?? entity.definition.id) === owner.definition.id && depletedPhase(owner);
}

/** The shared pool may be at zero before a protected attack commits its phase callback. */
export function depletedPhase(entity: EntityState): boolean {
  return entity.definition.hpOwner === undefined && nextPhaseHp(entity) !== undefined &&
    (entity.lifecycle === 'depleted' || entity.lifecycle === 'limbo');
}

export function nextPhaseHp(entity: EntityState): number | undefined {
  return entity.definition.phaseHp?.[(entity.phase ?? 1) - 1];
}
