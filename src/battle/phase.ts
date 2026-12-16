import type { EntityState } from './types.js';

export function awaitingPhase(entity: EntityState, owner: EntityState): boolean {
  return !entity.departed && !owner.departed && entity.hp === 0 && owner.hp === 0 && nextPhaseHp(owner) !== undefined;
}

export function nextPhaseHp(entity: EntityState): number | undefined {
  return entity.definition.phaseHp?.[(entity.phase ?? 1) - 1];
}
