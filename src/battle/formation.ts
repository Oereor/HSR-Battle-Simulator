import type { EntityDefinition, EntityState, Team } from './types.js';

export type FormationDirection = 'leftToRight' | 'rightToLeft';

export function formationPosition(definition: EntityDefinition): number {
  return definition.position ?? (definition.team === 'ally' ? -2 : 2) * definition.slot;
}

export function isFormationTarget(entity: EntityState): boolean {
  return entity.hp > 0 && !entity.departed && entity.definition.selectable !== false;
}

export function formationOccupants(entities: readonly EntityState[], team: Team): EntityState[] {
  return entities.filter(({ definition, hp, departed }) =>
    definition.team === team && !departed && (hp > 0 || definition.occupiesAfterDeath !== false),
  ).toSorted((a, b) => {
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
