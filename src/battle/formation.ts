import type { EntityDefinition, EntityState, Team } from './types.js';

export type FormationDirection = 'leftToRight' | 'rightToLeft';

export function formationPosition(definition: EntityDefinition): number {
  return definition.position ?? (definition.team === 'ally' ? -2 : 2) * definition.slot;
}

function isPresent({ hp, departed }: EntityState): boolean {
  return hp > 0 && !departed;
}

export function isFormationTarget(entity: EntityState): boolean {
  return isPresent(entity) && entity.definition.selectable !== false;
}

export function isFormationOccupant(entity: EntityState): boolean {
  const { definition, departed } = entity;
  if (definition.occupiesFormation === false) return false;
  return isPresent(entity) || (definition.team === 'ally' && !departed && definition.occupiesAfterDeath !== false);
}

export function countEnemyOccupants(entities: Iterable<EntityState>, releasing?: ReadonlySet<string>): number {
  let count = 0;
  for (const entity of entities) {
    if (entity.definition.team === 'enemy' && isFormationOccupant(entity) && !releasing?.has(entity.definition.id)) {
      count++;
    }
  }
  return count;
}

export function availableEnemySlots(entities: Iterable<EntityState>, capacity?: number, releasing?: ReadonlySet<string>): number {
  return capacity === undefined ? Infinity : Math.max(0, capacity - countEnemyOccupants(entities, releasing));
}

export function formationOccupants(entities: readonly EntityState[], team: Team): EntityState[] {
  return entities.filter((entity) => entity.definition.team === team && isFormationOccupant(entity)).toSorted((a, b) => {
    const position = formationPosition(a.definition) - formationPosition(b.definition);
    if (position !== 0) return position;
    return Number(a.definition.id > b.definition.id) - Number(a.definition.id < b.definition.id);
  });
}

export function formationTargets(
  entities: readonly EntityState[],
  team: Team,
  direction: FormationDirection,
): EntityState[] {
  const targets = formationOccupants(entities, team).filter(isFormationTarget);
  return direction === 'leftToRight' ? targets : targets.toReversed();
}

export function formationNeighbors(entities: readonly EntityState[], team: Team, center: string): EntityState[] {
  const occupants = formationOccupants(entities, team);
  const index = occupants.findIndex(({ definition }) => definition.id === center);
  if (index < 0) return [];
  return [occupants[index - 1], occupants[index + 1]].filter((entity): entity is EntityState =>
    entity !== undefined && isFormationTarget(entity),
  );
}
