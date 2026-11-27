import type { EntityId, ModifierDefinition, ModifierInstance, SkillKind } from './model.js';

export interface ModifierProvenance {
  readonly executionId?: string;
  readonly abilityId?: string;
  readonly parentId?: string;
}

export interface ModifierTick {
  readonly event: 'turnStarted' | 'turnEnded';
  readonly actor: EntityId;
  readonly turn: 'natural' | 'insertAction';
  readonly skill?: SkillKind;
}

export type ModifierApplication =
  | { readonly kind: 'created' | 'ignored'; readonly instance: ModifierInstance }
  | {
    readonly kind: 'stacked' | 'refreshed';
    readonly instance: ModifierInstance;
    readonly previousStacks: number;
    readonly previousRemaining?: number;
  };

const defaultTiming = { event: 'turnEnded', subject: 'owner', turn: 'any' } as const;

export function validateModifierDefinition(definition: ModifierDefinition): void {
  const description = `Modifier ${definition.id}`;
  const { stacking, duration, maxStacks, timing } = definition;
  if (stacking !== undefined && !['independent', 'refresh', 'stack', 'ignore', 'uniqueOwner'].includes(stacking)) {
    throw new RangeError(`${description} has an unsupported stacking policy: ${stacking}`);
  }
  for (const [name, value] of Object.entries({ duration, maxStacks })) {
    if (value !== undefined && (!Number.isSafeInteger(value) || value < 1)) {
      throw new RangeError(`${description} ${name} must be a positive safe integer`);
    }
  }
  if (timing !== undefined && (
    !['turnStarted', 'turnEnded'].includes(timing.event) ||
    !['owner', 'source'].includes(timing.subject) ||
    !['natural', 'insertAction', 'any'].includes(timing.turn) ||
    (timing.skill !== undefined && !['any', 'nonUltimate'].includes(timing.skill))
  )) {
    throw new RangeError(`${description} has an unsupported timing policy`);
  }
}

/** Owns membership, stacking and counters. The coordinator executes hooks and removes due instances. */
export class ModifierRuntime {
  private readonly installed = new Map<string, ModifierInstance>();
  private readonly issuedIds = new Set<string>();

  constructor(
    private readonly definitions: ReadonlyMap<string, ModifierDefinition>,
    private readonly nextId: () => string,
  ) {
    for (const definition of definitions.values()) validateModifierDefinition(definition);
  }

  add(definitionId: string, owner: EntityId, source: EntityId, provenance: ModifierProvenance = {}): ModifierApplication {
    const definition = this.definition(definitionId);
    if (provenance.parentId !== undefined && !this.active(provenance.parentId)) {
      throw new Error('Modifier parent is not installed: ' + provenance.parentId);
    }
    const policy = definition.stacking ?? 'independent';
    const existing = policy === 'independent' ? undefined
      : this.owned(owner).find(instance =>
        instance.definitionId === definitionId &&
        instance.parentId === provenance.parentId &&
        (policy === 'uniqueOwner' || instance.source === source),
      );
    if (existing) {
      if (policy === 'ignore' || policy === 'uniqueOwner') return { kind: 'ignored', instance: existing };
      const result = {
        instance: existing,
        previousStacks: existing.stacks,
        ...(existing.remaining === undefined ? {} : { previousRemaining: existing.remaining }),
      };
      if (definition.duration !== undefined) existing.remaining = definition.duration;
      if (policy === 'stack' && existing.stacks < (definition.maxStacks ?? Number.MAX_SAFE_INTEGER)) {
        existing.stacks++;
        return { ...result, kind: 'stacked' };
      }
      return { ...result, kind: 'refreshed' };
    }

    const id = this.nextId();
    if (id.length === 0 || this.issuedIds.has(id)) throw new Error('Invalid or reused Modifier instance ID: ' + id);
    const instance: ModifierInstance = {
      id, definitionId, owner, source,
      ...(provenance.executionId === undefined ? {} : { sourceExecutionId: provenance.executionId }),
      ...(provenance.abilityId === undefined ? {} : { sourceAbilityId: provenance.abilityId }),
      ...(provenance.parentId === undefined ? {} : { parentId: provenance.parentId }),
      ...(definition.duration === undefined ? {} : { remaining: definition.duration }),
      stacks: 1,
      categories: [...(definition.categories ?? [])],
      flags: [...(definition.flags ?? [])],
      variables: new Map(Object.entries(definition.variables ?? {})),
      callbacks: [...(definition.callbacks ?? [])],
    };
    this.issuedIds.add(id);
    this.installed.set(id, instance);
    return { instance, kind: 'created' };
  }

  get(id: string): ModifierInstance | undefined { return this.installed.get(id); }
  active(id: string): boolean { return this.installed.has(id); }
  values(): ModifierInstance[] { return [...this.installed.values()]; }

  owned(owner: EntityId): ModifierInstance[] {
    return this.values().filter(instance => instance.owner === owner);
  }

  children(parentId: string): ModifierInstance[] {
    return this.values().filter(instance => instance.parentId === parentId);
  }

  /** Detached state remains available to its own destruction hook. */
  remove(id: string): ModifierInstance | undefined {
    const instance = this.installed.get(id);
    if (instance !== undefined) this.installed.delete(id);
    return instance;
  }

  /** Returns due instances in installation order. Each counter transition to zero is reported once. */
  tick(boundary: ModifierTick): ModifierInstance[] {
    const due: ModifierInstance[] = [];
    for (const instance of this.installed.values()) {
      if (instance.remaining === undefined || instance.remaining === 0) continue;
      const timing = this.definition(instance.definitionId).timing ?? defaultTiming;
      const subject = timing.subject === 'owner' ? instance.owner : instance.source;
      if (timing.event !== boundary.event || subject !== boundary.actor) continue;
      if (timing.turn !== 'any' && timing.turn !== boundary.turn) continue;
      if ('skill' in timing && timing.skill === 'nonUltimate' && boundary.skill === 'ultimate') continue;
      instance.remaining--;
      if (instance.remaining === 0) due.push(instance);
    }
    return due;
  }

  private definition(id: string): ModifierDefinition {
    const definition = this.definitions.get(id);
    if (definition === undefined) throw new Error('Unknown modifier ' + id);
    return definition;
  }
}
