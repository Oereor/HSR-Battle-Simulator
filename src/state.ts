import type { EntityDefinition, EntityId, EntityInstance, ResourcePool, Scalar, Team } from './model.js';
import { finite, scalar } from './runtime.js';

export function definitionIndex<T extends { readonly id: string }>(definitions: readonly T[], label: string): Map<string, T> {
  const result = new Map<string, T>();
  for (const definition of definitions) {
    if (definition.id.length === 0 || result.has(definition.id)) throw new Error('Invalid or duplicate ' + label + ' ID ' + definition.id);
    result.set(definition.id, definition);
  }
  return result;
}

export function defined<T>(definitions: ReadonlyMap<string, T>, id: string, label: string): T {
  const value = definitions.get(id);
  if (value === undefined) throw new Error('Unknown ' + label + ' ' + id);
  return value;
}

export function nonnegative(value: number, label: string): number {
  if (finite(value, label) < 0) throw new RangeError(label + ' must be nonnegative');
  return value;
}

export function pool(value: Readonly<ResourcePool>, label: string): ResourcePool {
  const { max } = value;
  const amount = nonnegative(value.value, label);
  if (amount > nonnegative(max, label)) throw new RangeError(label + ' exceeds its maximum');
  return { value: amount, max };
}

export class EntityRegistry {
  private readonly entities = new Map<EntityId, EntityInstance>();
  private readonly variables = new Map<EntityId, Map<string, Scalar>>();

  constructor(private readonly definitions: ReadonlyMap<string, EntityDefinition>, private readonly nextId: () => string) {}

  has(id: EntityId): boolean { return this.entities.has(id); }
  get(id: EntityId): EntityInstance { return defined(this.entities, id, 'entity'); }
  values(): Iterable<EntityInstance> { return this.entities.values(); }

  available(id: EntityId): boolean {
    const entity = this.entities.get(id);
    return entity?.alive === true && !entity.removed;
  }

  variable(id: EntityId, name: string): Scalar | undefined {
    return this.variables.get(id)?.get(name);
  }

  writeVariable(id: EntityId, name: string, value: Scalar): void {
    let store = this.variables.get(id);
    if (!store) {
      store = new Map();
      this.variables.set(id, store);
    }
    store.set(name, value);
  }

  clearVariables(id: EntityId): void {
    this.variables.delete(id);
  }

  variableSnapshot(): Readonly<Record<EntityId, Readonly<Record<string, Scalar>>>> | undefined {
    const entries = [...this.variables].filter(([id]) => this.available(id));
    if (entries.length === 0) return undefined;
    return Object.fromEntries(entries.map(([id, store]) => [id, Object.fromEntries(store)]));
  }

  spawn(definitionId: string, summoner?: EntityId, team?: Team): EntityInstance {
    const definition = defined(this.definitions, definitionId, 'entity definition');
    const { hp, toughness, action, energy, entityBP, stats } = definition;
    if (!['avatar', 'monster', 'battleEvent', 'servant'].includes(definition.kind) ||
        !['allies', 'enemies'].includes(team ?? definition.team)) throw new Error('Unsupported entity classification in ' + definitionId);
    for (const value of Object.values(definition.resistances ?? {})) finite(value, 'Elemental resistance');
    if (hp !== undefined && nonnegative(hp, 'HP') === 0) throw new RangeError('Maximum HP must be positive');
    const defaults = definition.variables;
    if (defaults !== undefined && (defaults === null || typeof defaults !== 'object' || Array.isArray(defaults)
      || ![Object.prototype, null].includes(Object.getPrototypeOf(defaults)))) {
      throw new TypeError('Entity variable defaults must be a scalar dictionary');
    }
    const variables = new Map(Object.entries(defaults ?? {}).map(([name, value]) => {
      if (!name.trim()) throw new Error('Entity variable name must be nonempty');
      return [name, scalar(value, 'Entity variable ' + name)] as const;
    }));
    const id = this.nextId();
    const entity: EntityInstance = {
      id, definitionId, kind: definition.kind, team: team ?? definition.team, alive: true, removed: false,
      ...(summoner === undefined ? {} : { summoner }),
      ...(hp === undefined ? {} : { health: { hp, max: hp, shield: 0 } }),
      ...(toughness === undefined ? {} : { toughness: pool({ value: toughness, max: toughness }, 'Toughness') }),
      baseStats: {
        attack: nonnegative(stats?.attack ?? 0, 'Attack'),
        defense: nonnegative(stats?.defense ?? 0, 'Defense'),
        speed: nonnegative(stats?.speed ?? 0, 'Speed'),
        critChance: nonnegative(stats?.critChance ?? 0, 'Critical chance'),
        critDamage: nonnegative(stats?.critDamage ?? 0.5, 'Critical damage'),
        damageBoost: nonnegative(stats?.damageBoost ?? 0, 'Damage boost'),
        effectHit: nonnegative(stats?.effectHit ?? 0, 'Effect hit'),
        effectResist: nonnegative(stats?.effectResist ?? 0, 'Effect resistance'),
      },
      weaknesses: definition.weaknesses ?? [],
      resistances: definition.resistances ?? {},
      ...(definition.position === undefined ? {} : { position: finite(definition.position, 'Formation position') }),
      ...(energy === undefined ? {} : { energy: pool(energy, 'Energy') }),
      ...(entityBP === undefined ? {} : { entityBP: pool(entityBP, 'Entity BP') }),
      special: Object.fromEntries(Object.entries(definition.special ?? {}).map(([key, value]) => [key, pool(value, key)])),
      skills: definition.skills ?? [],
      ...(action === undefined ? {} : { action: {
        gauge: nonnegative(action.gauge, 'Action gauge'),
        remaining: nonnegative(action.initial ?? action.gauge, 'Initial action gauge'),
      } }),
    };
    if (entity.action?.gauge === 0) throw new RangeError('Action gauge must be positive');
    this.entities.set(id, entity);
    if (variables.size > 0) this.variables.set(id, variables);
    return entity;
  }

  remove(id: EntityId): boolean {
    const entity = this.get(id);
    if (entity.removed) return false;
    entity.removed = true;
    entity.alive = false;
    return true;
  }
}
