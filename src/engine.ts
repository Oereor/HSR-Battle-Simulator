import { CombatSystems, type DamageFormula, validateCosts } from './combat.js';
import type {
  AbilityDefinition, AbilityExecution, ActionInput, ActionRequest, BattleConfig, BattleEvent, BattleState, Call,
  EntityDefinition, EntityId, EntityInstance, EventIdentity, EventPayloads, EventType, ExecutionContext, Flag,
  HitDefinition, InsertOptions, ModifierDefinition, ModifierInstance, Outcome, ResourcePool, SkillDefinition, Stat,
  StepResult, Target, Task, TaskListTemplate, Team,
} from './model.js';
import {
  BattleError, Evaluators, finite, type Diagnostic, type RandomSource, type RuntimeContext, SeededRandom,
  TaskRegistry, variables,
} from './runtime.js';
import { BattleEventScheduler, type RequestKind, type SettlementWindow } from './scheduler.js';

export interface BattleOptions {
  readonly seed?: number;
  readonly rng?: RandomSource;
  readonly maxOperations?: number;
  readonly trace?: boolean;
  readonly observer?: (event: BattleEvent) => void;
  readonly damage?: DamageFormula;
}

interface Pending extends ActionRequest {
  readonly id: string;
  context: RuntimeContext;
}

interface ActionFrame {
  readonly kind: RequestKind;
  context: RuntimeContext;
  input?: ActionInput;
  gaugeReset?: true;
}

interface Listener {
  readonly modifier: ModifierInstance;
  readonly callback: ModifierInstance['callbacks'][number];
}

type Frame =
  | { readonly kind: 'tasks'; readonly context: RuntimeContext; readonly tasks: readonly Task[]; readonly cursor: number }
  | { readonly kind: 'event'; readonly context: RuntimeContext; readonly event: BattleEvent; readonly listeners: readonly Listener[]; readonly cursor: number }
  | { readonly kind: 'continuation'; readonly context: RuntimeContext; readonly resume: () => void };

function index<T extends { readonly id: string }>(definitions: readonly T[], label: string): Map<string, T> {
  const result = new Map<string, T>();
  for (const definition of definitions) {
    if (definition.id.length === 0 || result.has(definition.id)) throw new Error('Invalid or duplicate ' + label + ' ID ' + definition.id);
    result.set(definition.id, definition);
  }
  return result;
}

function defined<T>(definitions: ReadonlyMap<string, T>, id: string, label: string): T {
  const value = definitions.get(id);
  if (value === undefined) throw new Error('Unknown ' + label + ' ' + id);
  return value;
}

function nonnegative(value: number, label: string): number {
  if (finite(value, label) < 0) throw new RangeError(label + ' must be nonnegative');
  return value;
}

function pool(value: Readonly<ResourcePool>, label: string): ResourcePool {
  const { max } = value;
  const amount = nonnegative(value.value, label);
  if (amount > nonnegative(max, label)) throw new RangeError(label + ' exceeds its maximum');
  return { value: amount, max };
}

function context(actor: EntityId, targets: readonly EntityId[] = []): RuntimeContext {
  return { identity: { actor, targets } };
}

const progressing: StepResult = Object.freeze({ kind: 'progress' });

export class BattleEngine {
  private readonly entityDefinitions: Map<string, EntityDefinition>;
  private readonly abilityDefinitions: Map<string, AbilityDefinition>;
  private readonly skills: Map<string, SkillDefinition>;
  private readonly modifierDefinitions: Map<string, ModifierDefinition>;
  private readonly templates: Map<string, TaskListTemplate>;
  private readonly entities = new Map<EntityId, EntityInstance>();
  private readonly modifiers = new Map<string, ModifierInstance>();
  private readonly teamBP: Record<Team, ResourcePool>;
  private readonly scheduler = new BattleEventScheduler<Pending>();
  private readonly frames: Frame[] = [];
  private emissions: Frame[] = [];
  private readonly externalFrames: Frame[][] = [];
  private readonly events: BattleEvent[] = [];
  private readonly issues: Diagnostic[] = [];
  private readonly counters = new Map<string, number>();
  private readonly combat: CombatSystems;
  private readonly evaluators: Evaluators;
  private readonly tasks: TaskRegistry;
  private readonly random: RandomSource;
  private readonly options: BattleOptions;
  private readonly budget: number;
  private natural: ActionFrame | undefined;
  private clock = 0;
  private phase: string;
  private outcome: Outcome | undefined;
  private operation = 0;
  private busy = false;
  private processing = false;
  private failure: BattleError | undefined;

  constructor(configuration: BattleConfig, options: BattleOptions = {}) {
    const config = structuredClone(configuration);
    this.options = { ...options };
    this.random = options.rng ?? new SeededRandom(options.seed ?? 1);
    this.budget = options.maxOperations ?? 100_000;
    if (!Number.isSafeInteger(this.budget) || this.budget < 1) throw new RangeError('maxOperations must be a positive safe integer');
    this.entityDefinitions = index(config.entities, 'entity definition');
    this.abilityDefinitions = index(config.abilities, 'ability');
    this.skills = index(config.skills ?? [], 'skill');
    this.modifierDefinitions = index(config.modifiers ?? [], 'modifier');
    this.templates = index(config.templates ?? [], 'template');
    this.phase = config.phase ?? 'start';
    this.teamBP = {
      allies: pool(config.teamBP?.allies ?? { value: 0, max: 5 }, 'allies BP'),
      enemies: pool(config.teamBP?.enemies ?? { value: 0, max: 5 }, 'enemies BP'),
    };
    this.combat = new CombatSystems({
      getEntity: id => this.entity(id),
      stat: (id, stat) => this.stat(id, stat),
      teamBP: this.teamBP,
      ...(options.damage ? { damage: options.damage } : {}),
    });
    this.evaluators = new Evaluators({
      entities: () => this.entities.values(),
      entity: id => this.entity(id),
      stat: (id, stat) => this.stat(id, stat),
      resource: (id, resource) => this.combat.resource(id, resource),
      modifier: (id, definition) => this.owned(id).some(m => m.definitionId === definition),
      phase: () => this.phase,
      random: () => {
        const result = this.random.next();
        if (!(result >= 0 && result < 1)) throw new RangeError('RNG output must be in [0, 1)');
        return result;
      },
    });
    this.tasks = this.createTasks();
    for (const skill of this.skills.values()) {
      defined(this.abilityDefinitions, skill.ability, 'ability');
      validateCosts(skill.costs);
    }
    for (const definition of this.modifierDefinitions.values()) {
      for (const value of [definition.duration, definition.maxStacks]) {
        if (value !== undefined && (!Number.isSafeInteger(value) || value < 1)) {
          throw new RangeError('Modifier duration and stack cap must be positive integers');
        }
      }
      for (const callback of definition.callbacks ?? []) finite(callback.priority ?? 0, 'Callback priority');
      for (const value of Object.values(definition.stats ?? {})) finite(value, 'Modifier stat');
    }
    for (const id of config.initial) this.spawn(id);
  }

  snapshot(): BattleState {
    return structuredClone({
      clock: this.clock,
      phase: this.phase,
      ...(this.outcome === undefined ? {} : { outcome: this.outcome }),
      window: this.window(),
      entities: [...this.entities.values()],
      modifiers: [...this.modifiers.values()].map(modifier => ({
        ...modifier, variables: Object.fromEntries(modifier.variables),
      })),
      teamBP: this.teamBP,
      pendingRequests: this.scheduler.pending().map(request => request.id),
    });
  }

  trace(): readonly BattleEvent[] { return structuredClone(this.events); }
  diagnostics(): readonly Diagnostic[] { return structuredClone(this.issues); }

  step(): StepResult {
    this.checkAvailable();
    if (this.outcome !== undefined && this.frames.length === 0) return { kind: 'finished', outcome: this.outcome };
    if (this.frames.length === 0) this.frames.push(...(this.externalFrames.shift() ?? []));
    const frame = this.frames.pop();
    if (frame) {
      this.perform(frame.context, () => this.resume(frame));
      return progressing;
    }
    const pending = this.scheduler.take(this.window());
    if (pending) {
      this.perform(pending.context, () => this.activate(pending));
      return progressing;
    }
    const outcome = this.detectOutcome();
    if (this.natural) {
      const action = this.natural;
      if (outcome || !this.canTakeNaturalSkill(action.context.identity.actor)) {
        this.perform(action.context, () => this.endTurn(action));
        return progressing;
      }
      if (!action.input) return { kind: 'input', actor: action.context.identity.actor };
      const { input } = action;
      delete action.input;
      const error = this.skillError(action.context.identity.actor, input.skill, input.targets ?? [], 'natural');
      if (error) {
        this.issues.push(this.diagnostic('input', 'Reserved input invalidated: ' + error, action.context));
        return { kind: 'input', actor: action.context.identity.actor };
      }
      this.perform(action.context, () => this.startAction(action, input.targets ?? [], input.skill));
      return progressing;
    }
    if (outcome) {
      this.perform(undefined, () => {
        this.outcome = outcome;
        this.emit('battleEnded', { outcome });
      });
      return progressing;
    }
    if (!this.scheduler.canAdvance(this.window())) return { kind: 'stalled' };
    this.perform(undefined, () => this.reserveNatural());
    if (!this.natural) return { kind: 'stalled' };
    return progressing;
  }

  submit(input: ActionInput): void {
    this.checkAvailable();
    const action = this.natural;
    if (!action || this.frames.length || this.externalFrames.length || this.scheduler.peek('beforeSkill') || action.input) {
      throw new BattleError(this.diagnostic('input', 'No natural input window is open'));
    }
    const error = this.skillError(action.context.identity.actor, input.skill, input.targets ?? [], 'natural');
    if (error) throw new BattleError(this.diagnostic('input', error, action.context));
    action.input = structuredClone(input);
  }

  request(input: ActionRequest): string {
    this.checkAvailable();
    if (this.outcome) throw new BattleError(this.diagnostic('input', 'Battle has finished'));
    const draft = structuredClone(input);
    const ctx = context(draft.actor, draft.targets);
    const error = this.requestError(draft);
    if (error) throw new BattleError(this.diagnostic('input', error, ctx));
    return this.perform(ctx, () => this.enqueue(draft, ctx), true);
  }

  cancel(id: string): boolean {
    this.checkAvailable();
    const request = this.scheduler.pending().find(candidate => candidate.id === id);
    if (!request) return false;
    this.perform(request.context, () => {
      this.scheduler.cancel(id);
      this.cancelled(request, 'explicit');
    }, true);
    return true;
  }

  run(choose?: (state: BattleState, actor: EntityId) => ActionInput): StepResult {
    for (;;) {
      const result = this.step();
      if (result.kind === 'progress') continue;
      if (result.kind !== 'input' || !choose) return result;
      let input: ActionInput;
      this.busy = true;
      try {
        input = choose(this.snapshot(), result.actor);
      } finally {
        this.busy = false;
      }
      this.submit(input);
    }
  }

  private window(): SettlementWindow {
    if (this.processing || this.frames.length || this.externalFrames.length) return 'executing';
    return this.natural ? 'beforeSkill' : 'idle';
  }

  private checkAvailable(): void {
    if (this.busy) throw new BattleError(this.diagnostic('input', 'Reentrant engine mutation'));
    if (this.failure) throw this.failure;
  }

  private diagnostic(code: Diagnostic['code'], message: string, ctx?: RuntimeContext): Diagnostic {
    return { code, message, time: this.clock, operation: this.operation, ...(ctx ? { context: ctx.identity } : {}) };
  }

  private perform<T>(ctx: RuntimeContext | undefined, fn: () => T, external = false): T {
    const previousFrames = this.frames.length;
    this.busy = this.processing = true;
    this.operation++;
    try {
      if (this.operation > this.budget) throw new BattleError(this.diagnostic('budget', 'Battle execution budget exceeded', ctx));
      return fn();
    } catch (cause) {
      this.failure = cause instanceof BattleError ? cause : new BattleError(
        this.diagnostic('execution', cause instanceof Error ? cause.message : String(cause), ctx), { cause },
      );
      this.issues.push(this.failure.diagnostic);
      throw this.failure;
    } finally {
      for (let i = this.emissions.length - 1; i >= 0; i--) this.frames.push(this.emissions[i]!);
      this.emissions = [];
      if (external && this.frames.length > previousFrames) {
        this.externalFrames.push(this.frames.splice(previousFrames));
      }
      this.busy = this.processing = false;
    }
  }

  private nextId(prefix: string): string {
    const n = (this.counters.get(prefix) ?? 0) + 1;
    this.counters.set(prefix, n);
    return prefix + n;
  }

  private entity(id: EntityId): EntityInstance { return defined(this.entities, id, 'entity'); }

  private available(id: EntityId): boolean {
    const entity = this.entities.get(id);
    return entity?.alive === true && !entity.removed;
  }

  private owned(owner: EntityId): ModifierInstance[] {
    return [...this.modifiers.values()].filter(modifier => modifier.owner === owner);
  }

  private hasFlag(id: EntityId, flag: Flag): boolean { return this.owned(id).some(modifier => modifier.flags.includes(flag)); }

  private stat(id: EntityId, stat: Stat): number {
    let value = this.entity(id).baseStats[stat];
    for (const modifier of this.owned(id)) {
      const definition = defined(this.modifierDefinitions, modifier.definitionId, 'modifier');
      value += (definition.stats?.[stat] ?? 0) * modifier.stacks;
    }
    return Math.max(0, finite(value, 'Effective ' + stat));
  }

  private emit<K extends EventType>(type: K, data: EventPayloads[K], ctx?: RuntimeContext, extra?: Partial<EventIdentity>): BattleEvent {
    const id = this.nextId('ev');
    const identity = ctx?.identity;
    const event = {
      id, type, time: this.clock, data,
      ...(identity?.actor !== undefined ? { actor: identity.actor } : {}),
      ...(identity?.targets.length ? { targets: identity.targets } : {}),
      ...(identity?.actionId !== undefined ? { actionId: identity.actionId } : {}),
      ...(identity?.executionId !== undefined ? { executionId: identity.executionId } : {}),
      ...(identity?.skillId !== undefined ? { skillId: identity.skillId } : {}),
      ...(identity?.abilityId !== undefined ? { abilityId: identity.abilityId } : {}),
      ...(identity?.modifierId !== undefined ? { modifierId: identity.modifierId } : {}),
      ...(identity?.causeId !== undefined ? { causeId: identity.causeId } : {}),
      ...(ctx?.requestId !== undefined ? { requestId: ctx.requestId } : {}),
      ...(ctx?.attackId !== undefined ? { attackId: ctx.attackId } : {}),
      ...(ctx?.hitId !== undefined ? { hitId: ctx.hitId } : {}),
      ...extra,
    } as BattleEvent;
    if (this.options.trace !== false) this.events.push(event);
    const listeners: Listener[] = [];
    if (type !== 'battleEnded') {
      for (const modifier of this.modifiers.values()) {
        for (const callback of modifier.callbacks) {
          if (callback.event === type) listeners.push({ modifier, callback });
        }
      }
    }
    if (listeners.length) {
      listeners.sort((a, b) => (b.callback.priority ?? 0) - (a.callback.priority ?? 0));
      this.emissions.push({ kind: 'event', context: ctx ?? context(''), event, listeners, cursor: 0 });
    }
    if (this.options.observer) {
      try {
        this.options.observer(structuredClone(event));
      } catch (cause) {
        this.issues.push(this.diagnostic('observer', cause instanceof Error ? cause.message : String(cause), ctx));
      }
    }
    return event;
  }

  private caused(ctx: RuntimeContext, event: BattleEvent): RuntimeContext {
    return { ...ctx, identity: { ...ctx.identity, causeId: event.id } };
  }

  private later(ctx: RuntimeContext, resume: () => void): void {
    this.frames.push({ kind: 'continuation', context: ctx, resume });
  }

  private taskList(ctx: RuntimeContext, tasks: readonly Task[]): void {
    if (tasks.length) this.frames.push({ kind: 'tasks', context: ctx, tasks, cursor: 0 });
  }

  private resume(frame: Frame): void {
    const ctx = frame.context;
    switch (frame.kind) {
      case 'continuation': frame.resume(); break;
      case 'tasks': {
        const next = frame.cursor + 1;
        if (next < frame.tasks.length) this.frames.push({ ...frame, cursor: next });
        this.tasks.execute(frame.tasks[frame.cursor]!, ctx);
        break;
      }
      case 'event': {
        const next = frame.cursor + 1;
        if (next < frame.listeners.length) this.frames.push({ ...frame, cursor: next });
        const { modifier, callback } = frame.listeners[frame.cursor]!;
        if (!this.modifiers.has(modifier.id)) break;
        const callbackCtx: RuntimeContext = {
          ...ctx,
          modifier,
          identity: {
            ...ctx.identity, actor: modifier.owner, modifierId: modifier.id, event: frame.event, causeId: frame.event.id,
          },
        };
        if (!callback.when || this.evaluators.predicate(callback.when, callbackCtx)) {
          this.taskList(callbackCtx, callback.tasks);
        }
        break;
      }
    }
  }

  private spawn(definitionId: string, summoner?: EntityId, team?: Team, ctx?: RuntimeContext): EntityId {
    const definition = defined(this.entityDefinitions, definitionId, 'entity definition');
    const id = this.nextId('e');
    const { hp, toughness, action, energy, entityBP } = definition;
    if (hp !== undefined && nonnegative(hp, 'HP') === 0) throw new RangeError('Maximum HP must be positive');
    const entity: EntityInstance = {
      id, definitionId, kind: definition.kind, team: team ?? definition.team, alive: true, removed: false,
      ...(summoner === undefined ? {} : { summoner }),
      ...(hp === undefined ? {} : { health: { hp, max: hp, shield: 0 } }),
      ...(toughness === undefined ? {} : { toughness: pool({ value: toughness, max: toughness }, 'Toughness') }),
      baseStats: {
        attack: nonnegative(definition.stats?.attack ?? 0, 'Attack'),
        defense: nonnegative(definition.stats?.defense ?? 0, 'Defense'),
        speed: nonnegative(definition.stats?.speed ?? 0, 'Speed'),
      },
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
    for (const skill of entity.skills) defined(this.skills, skill, 'skill');
    for (const modifier of definition.modifiers ?? []) defined(this.modifierDefinitions, modifier, 'modifier');
    this.entities.set(id, entity);
    const ownCtx = context(id);
    const spawnEvent = ctx && this.emit('entitySpawned', { definitionId }, ctx, { target: id });
    for (const modifier of definition.modifiers ?? []) {
      this.addModifier(id, modifier, spawnEvent ? this.caused(ownCtx, spawnEvent) : ownCtx, ctx !== undefined);
    }
    return id;
  }

  private addModifier(owner: EntityId, id: string, ctx: RuntimeContext, notify = true): void {
    const definition = defined(this.modifierDefinitions, id, 'modifier');
    const source = ctx.identity.actor;
    const existing = definition.stacking === 'refresh' || definition.stacking === 'stack'
      ? this.owned(owner).find(m => m.definitionId === id && m.source === source)
      : undefined;
    if (existing) {
      if (definition.stacking === 'stack') existing.stacks = Math.min(definition.maxStacks ?? Number.MAX_SAFE_INTEGER, existing.stacks + 1);
      if (definition.duration !== undefined) existing.remaining = definition.duration;
      if (notify) this.emit('modifierRefreshed', { definitionId: id, stacks: existing.stacks }, ctx, { modifierId: existing.id, target: owner });
      return;
    }
    const modifier: ModifierInstance = {
      id: this.nextId('m'), definitionId: id, owner, source, stacks: 1,
      ...(ctx.identity.executionId === undefined ? {} : { sourceExecutionId: ctx.identity.executionId }),
      ...(definition.duration === undefined ? {} : { remaining: definition.duration }),
      flags: definition.flags ?? [],
      variables: new Map(Object.entries(definition.variables ?? {})),
      callbacks: definition.callbacks ?? [],
    };
    this.modifiers.set(modifier.id, modifier);
    if (notify) this.emit('modifierAdded', { definitionId: id, stacks: 1 }, ctx, { modifierId: modifier.id, target: owner });
  }

  private removeModifier(id: string, reason: EventPayloads['modifierRemoved']['reason'], ctx: RuntimeContext): void {
    const modifier = this.modifiers.get(id);
    if (!modifier) return;
    this.modifiers.delete(id);
    this.emit('modifierRemoved', { definitionId: modifier.definitionId, reason }, ctx, { modifierId: id, target: modifier.owner });
  }

  private detectOutcome(): Outcome | undefined {
    const contenders = [...this.entities.values()].filter(entity => entity.health && entity.alive && !entity.removed);
    const allies = contenders.some(entity => entity.team === 'allies');
    const enemies = contenders.some(entity => entity.team === 'enemies');
    if (allies && enemies) return undefined;
    if (allies) return 'allies';
    if (enemies) return 'enemies';
    return 'draw';
  }

  private reserveNatural(): void {
    const candidates = [...this.entities.values()].flatMap(entity => entity.action && this.available(entity.id)
      ? [{ id: entity.id, remaining: entity.action.remaining, speed: this.stat(entity.id, 'speed') }]
      : []);
    const next = this.scheduler.nextNatural(candidates);
    if (!next) return;
    const future = finite(this.clock + next.elapsed, 'Battle clock');
    if (next.elapsed > 0 && this.clock === future) throw new RangeError('Natural action time is below clock precision');
    this.clock = future;
    for (const candidate of candidates) {
      const action = this.entity(candidate.id).action!;
      const ready = candidate.remaining === 0 || (candidate.speed > 0 && candidate.remaining / candidate.speed === next.elapsed);
      action.remaining = ready ? 0 : Math.max(0, candidate.remaining - next.elapsed * candidate.speed);
    }
    const id = this.nextId('a');
    const ctx: RuntimeContext = { identity: { actor: next.id, targets: [], actionId: id } };
    const clockEvent = next.elapsed > 0 ? this.emit('clockAdvanced', { elapsed: next.elapsed }, ctx) : undefined;
    const turn = this.emit('turnStarted', { kind: 'natural' }, clockEvent ? this.caused(ctx, clockEvent) : ctx);
    this.natural = { kind: 'natural', context: this.caused(ctx, turn) };
  }

  private canTakeNaturalSkill(actor: EntityId): boolean {
    if (!this.available(actor) || this.hasFlag(actor, 'noAction')) return false;
    for (const id of this.entity(actor).skills) {
      const skill = defined(this.skills, id, 'skill');
      const targets = skill.target && skill.target !== 'none'
        ? [...this.entities.values()].filter(entity => this.targetEligible(actor, entity.id, skill.target!)).map(e => e.id).slice(0, 1)
        : [];
      if (!this.skillError(actor, id, targets, 'natural')) return true;
    }
    return false;
  }

  private targetEligible(actor: EntityId, target: EntityId, mode: NonNullable<SkillDefinition['target']>): boolean {
    if (!this.available(target) || mode === 'none') return false;
    return mode === 'any' || (this.entity(target).team === this.entity(actor).team) === (mode === 'ally');
  }

  private skillError(actor: EntityId, skillId: string, targets: readonly EntityId[], kind: RequestKind): string | undefined {
    if (!this.available(actor)) return 'Actor is unavailable';
    if (this.hasFlag(actor, 'noAction')) return 'Actor cannot act';
    const skill = this.skills.get(skillId);
    if (!skill || !this.entity(actor).skills.includes(skillId)) return 'Actor does not know skill ' + skillId;
    if (skill.kind === 'ultimate' && kind === 'natural') return 'Ultimate requires an insert request';
    if (skill.kind === 'ultimate' ? this.hasFlag(actor, 'noUltimate') : this.hasFlag(actor, 'noSkill')) return 'Skill is restricted';
    const mode = skill.target ?? 'none';
    if (new Set(targets).size !== targets.length || (mode === 'none' ? targets.length !== 0
      : targets.length === 0 || !targets.every(target => this.targetEligible(actor, target, mode)))) {
      return 'Illegal skill targets';
    }
    if (!this.combat.planPayment(actor, skill.costs)) return 'Skill is unaffordable';
    return undefined;
  }

  private requestError(draft: ActionRequest): string | undefined {
    if (!this.entities.has(draft.actor)) return 'Unknown request actor ' + draft.actor;
    if (draft.kind !== 'insertAction' && draft.kind !== 'insertAbility') return 'Unknown request kind';
    if (draft.kind === 'insertAction' ? !draft.skill || !!draft.ability : Boolean(draft.skill) === Boolean(draft.ability)) {
      return 'Invalid skill or ability for ' + draft.kind;
    }
    if (draft.ability && !this.abilityDefinitions.has(draft.ability)) return 'Unknown ability ' + draft.ability;
    if (draft.skill && !this.skills.has(draft.skill)) return 'Unknown skill ' + draft.skill;
    return undefined;
  }

  private enqueue(draft: ActionRequest, parent: RuntimeContext): string {
    const error = this.requestError(draft);
    if (error) throw new Error(error);
    const id = this.nextId('r');
    const ctx: RuntimeContext = {
      ...parent, requestId: id,
      identity: { ...parent.identity, actor: draft.actor, targets: draft.targets ?? [] },
    };
    const request: Pending = { ...draft, id, context: ctx };
    if (draft.precheck && !this.evaluators.predicate(draft.precheck, ctx)) {
      this.cancelled(request, 'precheck');
    } else {
      this.scheduler.enqueue(request);
      const queued = this.emit('requestQueued', { kind: request.kind }, ctx);
      request.context = this.caused(ctx, queued);
    }
    return id;
  }

  private cancelled(request: Pending, reason: string, by?: RuntimeContext): void {
    const event = this.emit('requestCancelled', { kind: request.kind, reason }, request.context,
      by?.identity.causeId === undefined ? undefined : { causeId: by.identity.causeId });
    this.taskList(this.caused(request.context, event), request.onCancel ?? []);
  }

  private activate(request: Pending): void {
    const ctx = request.context;
    const targets = request.targets ?? [];
    const illegal = request.skill && this.skillError(request.actor, request.skill, targets, request.kind);
    if (!this.available(request.actor) || this.hasFlag(request.actor, 'noAction') || illegal ||
      (request.activate && !this.evaluators.predicate(request.activate, ctx))) {
      this.cancelled(request, illegal || 'activation');
      return;
    }
    const id = this.nextId('a');
    const requestCtx: RuntimeContext = {
      requestId: request.id,
      identity: { actor: request.actor, targets, actionId: id, ...(ctx.identity.causeId ? { causeId: ctx.identity.causeId } : {}) },
    };
    const started = this.emit('requestStarted', { kind: request.kind }, requestCtx);
    const action: ActionFrame = { kind: request.kind, context: this.caused(requestCtx, started) };
    this.later(action.context, () => this.emit('requestCompleted', { kind: request.kind }, action.context));
    // Activation and payment share one operation. Events are dispatched only after the commit.
    this.startAction(action, targets, request.skill, request.ability);
  }

  private startAction(action: ActionFrame, targets: readonly EntityId[], skillId?: string, rawAbility?: string): void {
    const parent = action.context;
    const actor = parent.identity.actor;
    let ctx: RuntimeContext = {
      ...parent,
      identity: { ...parent.identity, targets, ...(skillId === undefined ? {} : { skillId }) },
    };
    const skill = skillId === undefined ? undefined : defined(this.skills, skillId, 'skill');
    const plan = this.combat.planPayment(actor, skill?.costs);
    if (!plan) throw new Error('Payment changed during activation');
    const paid = this.combat.pay(plan);
    this.resetNaturalGauge(action);
    if (action.kind === 'insertAction') ctx = this.caused(ctx, this.emit('turnStarted', { kind: 'insertAction' }, ctx));
    const started = this.emit('actionStarted', { kind: action.kind }, ctx);
    action.context = this.caused(ctx, started);
    for (const change of paid) this.emit('resourceChanged', { ...change, reason: 'payment' }, action.context, { target: actor });
    this.later(action.context, () => {
      const ended = this.emit('actionEnded', { kind: action.kind }, action.context);
      action.context = this.caused(action.context, ended);
      if (action.kind !== 'insertAbility') this.later(action.context, () => this.endTurn(action));
    });
    if (skill) {
      this.later(action.context, () => {
        const skillStarted = this.emit('skillStarted', {}, action.context);
        const skillCtx = this.caused(action.context, skillStarted);
        this.later(skillCtx, () => this.emit('skillEnded', {}, skillCtx));
        this.later(skillCtx, () => this.startAbility(skill.ability, actor, targets, skillCtx));
      });
    } else if (rawAbility) {
      this.later(action.context, () => this.startAbility(rawAbility, actor, targets, action.context));
    }
  }

  private resetNaturalGauge(action: ActionFrame): void {
    if (action.kind !== 'natural' || action.gaugeReset) return;
    const progress = this.entity(action.context.identity.actor).action!;
    progress.remaining = progress.gauge;
    action.gaugeReset = true;
  }

  private endTurn(action: ActionFrame): void {
    if (action.kind === 'insertAbility') throw new Error('Inserted ability has no turn');
    const ctx = action.context;
    const actor = ctx.identity.actor;
    if (action.kind === 'natural') {
      this.natural = undefined;
      this.resetNaturalGauge(action);
    }
    const ended = this.emit('turnEnded', { kind: action.kind }, ctx);
    const afterTurn = this.caused(ctx, ended);
    action.context = afterTurn;
    this.later(afterTurn, () => {
      for (const modifier of this.owned(actor)) {
        if (modifier.remaining === undefined) continue;
        modifier.remaining--;
        if (modifier.remaining === 0) this.removeModifier(modifier.id, 'expired', afterTurn);
      }
    });
  }

  private startAbility(id: string, actor: EntityId, targets: readonly EntityId[], parent: RuntimeContext): void {
    const ability = defined(this.abilityDefinitions, id, 'ability');
    const identity: AbilityExecution = {
      ...parent.identity, abilityId: id, executionId: this.nextId('x'), actor, targets,
    };
    const ctx: RuntimeContext = {
      identity,
      execution: new Map(Object.entries(ability.variables ?? {})),
      ...(parent.requestId === undefined ? {} : { requestId: parent.requestId }),
    };
    const event = this.emit('abilityStarted', {}, ctx);
    const abilityCtx = this.caused(ctx, event);
    this.later(abilityCtx, () => this.emit('abilityEnded', {}, abilityCtx));
    this.taskList(abilityCtx, ability.tasks);
  }

  private lifecycle(type: 'entityDied' | 'entityRemoved', target: EntityId, ctx: RuntimeContext): void {
    const event = this.emit(type, {}, ctx, { target });
    const next = this.caused(ctx, event);
    this.later(next, () => {
      for (const modifier of this.owned(target)) {
        this.removeModifier(modifier.id, type === 'entityDied' ? 'death' : 'removed', next);
      }
    });
  }

  private damageResult(
    target: EntityId,
    result: ReturnType<CombatSystems['damage']>,
    ctx: RuntimeContext,
  ): void {
    const { amount, absorbed, died } = result;
    const event = this.emit('damage', { amount, absorbed }, ctx, { target });
    if (died) this.lifecycle('entityDied', target, this.caused(ctx, event));
  }

  private toughness(target: EntityId, amount: number, ctx: RuntimeContext): void {
    const { delta, value, broken } = this.combat.toughness(target, amount);
    if (!delta) return;
    const event = this.emit('toughnessChanged', { delta, value }, ctx, { target });
    if (broken) this.emit('broken', {}, this.caused(ctx, event), { target });
  }

  private attack(target: Target, hits: readonly HitDefinition[], ctx: RuntimeContext): void {
    if (hits.length === 0) throw new Error('Attack must define at least one hit');
    const targets = this.evaluators.targets(target, ctx);
    if (!targets.length) return;
    const attackCtx = { ...ctx, attackId: this.nextId('atk') };
    const attackEvent = this.emit('attackStarted', { hits: hits.length }, attackCtx);
    const body = this.caused(attackCtx, attackEvent);
    this.later(body, () => this.emit('attackEnded', { hits: hits.length }, body));
    this.later(body, () => this.hit(hits, targets, 0, 0, body));
  }

  private hit(hits: readonly HitDefinition[], targets: readonly EntityId[], index: number, position: number, ctx: RuntimeContext): void {
    const hit = hits[index]!;
    const target = targets[position]!;
    if (position + 1 < targets.length) {
      this.later(ctx, () => this.hit(hits, targets, index, position + 1, ctx));
    } else if (index + 1 < hits.length) {
      this.later(ctx, () => this.hit(hits, targets, index + 1, 0, ctx));
    }
    if (!this.available(target)) return;
    const hitCtx = { ...ctx, hitId: this.nextId('hit'), identity: { ...ctx.identity, hitTarget: target } };
    const started = this.emit('hitStarted', { index }, hitCtx, { target });
    const body = this.caused(hitCtx, started);
    this.later(body, () => this.emit('hitEnded', { index }, body, { target }));
    if (hit.toughness !== undefined) {
      const toughness = hit.toughness;
      this.later(body, () => {
        if (this.available(target)) this.toughness(target, this.evaluators.number(toughness, body), body);
      });
    }
    this.later(body, () => {
      if (!this.available(target)) return;
      const result = this.combat.damage(body.identity.actor, target, this.evaluators.number(hit.power, body));
      this.damageResult(target, result, body);
    });
  }

  private eachTarget(ctx: RuntimeContext, target: Target, effect: (id: EntityId) => void, includeInactive = false): void {
    const targets = this.evaluators.targets(target, ctx, includeInactive);
    for (let index = targets.length - 1; index >= 0; index--) {
      const id = targets[index]!;
      this.later(ctx, () => {
        if (includeInactive || this.available(id)) effect(id);
      });
    }
  }

  private invoke(draft: Call, mode: 'triggerAbility' | ActionRequest['kind'], ctx: RuntimeContext, options?: InsertOptions & { readonly saveAs?: string }): void {
    const actor = draft.actor ? this.evaluators.single(draft.actor, ctx, true) : ctx.identity.actor;
    const targets = draft.targets ? this.evaluators.targets(draft.targets, ctx) : ctx.identity.targets.filter(id => this.available(id));
    if (mode === 'triggerAbility') {
      if (!draft.ability || draft.skill) throw new Error('TriggerAbility requires an ability');
      this.later(ctx, () => this.startAbility(draft.ability!, actor, targets, ctx));
      return;
    }
    const id = this.enqueue({
      kind: mode, actor, targets,
      ...(draft.ability === undefined ? {} : { ability: draft.ability }),
      ...(draft.skill === undefined ? {} : { skill: draft.skill }),
      ...(options?.precheck ? { precheck: options.precheck } : {}),
      ...(options?.activate ? { activate: options.activate } : {}),
      ...(options?.onCancel ? { onCancel: options.onCancel } : {}),
    }, ctx);
    if (options?.saveAs) this.storeId(ctx, options.saveAs, id);
  }

  private createTasks(): TaskRegistry {
    return new TaskRegistry({
      attack: (task, ctx) => this.attack(task.target, task.hits, ctx),
      damage: (task, ctx) => this.eachTarget(ctx, task.target, id => {
        const result = this.combat.directDamage(id, this.evaluators.number(task.amount, ctx));
        this.damageResult(id, result, ctx);
      }),
      heal: (task, ctx) => this.eachTarget(ctx, task.target, id => {
        const amount = this.combat.heal(id, this.evaluators.number(task.amount, ctx));
        if (amount) this.emit('healed', { amount }, ctx, { target: id });
      }),
      shield: (task, ctx) => this.eachTarget(ctx, task.target, id => {
        const result = this.combat.shield(id, this.evaluators.number(task.amount, ctx));
        if (result.delta) this.emit('shieldChanged', result, ctx, { target: id });
      }),
      toughness: (task, ctx) => this.eachTarget(ctx, task.target, id => {
        this.toughness(id, this.evaluators.number(task.amount, ctx), ctx);
      }),
      resource: (task, ctx) => this.eachTarget(ctx, task.target, id => {
        const change = this.combat.changeResource(id, task.resource, this.evaluators.number(task.delta, ctx));
        if (change) this.emit('resourceChanged', { ...change, reason: 'task' }, ctx, { target: id });
      }),
      advance: (task, ctx) => this.eachTarget(ctx, task.target, id => {
        const action = this.entity(id).action;
        if (!action) return;
        const fraction = this.evaluators.number(task.fraction, ctx);
        if (fraction < 0 || fraction > 1) throw new RangeError('Action advance fraction must be in [0, 1]');
        const previous = action.remaining;
        action.remaining = Math.max(0, previous - action.gauge * fraction);
        if (action.remaining !== previous) {
          this.emit('actionAdvanced', { remaining: action.remaining, delta: action.remaining - previous }, ctx, { target: id });
        }
      }),
      addModifier: (task, ctx) => this.eachTarget(ctx, task.target, id => this.addModifier(id, task.modifier, ctx)),
      removeModifier: (task, ctx) => this.eachTarget(ctx, task.target, id => {
        for (const modifier of this.owned(id)) {
          if (modifier.definitionId === task.modifier && (!task.onlyFromActor || modifier.source === ctx.identity.actor)) {
            this.removeModifier(modifier.id, 'task', ctx);
          }
        }
      }, true),
      removeSelfModifier: (_task, ctx) => {
        const id = ctx.identity.modifierId;
        if (!id || !ctx.modifier) throw new Error('No current modifier');
        this.removeModifier(id, 'task', ctx);
      },
      declare: (task, ctx) => this.assign(task, ctx, true),
      set: (task, ctx) => this.assign(task, ctx, false),
      if: (task, ctx) => this.taskList(ctx, this.evaluators.predicate(task.predicate, ctx) ? task.then : task.else ?? []),
      template: (task, ctx) => {
        const template = defined(this.templates, task.template, 'template');
        const args = new Map(Object.entries(task.args));
        if (template.parameters.length !== args.size || !template.parameters.every(name => args.has(name))) {
          throw new Error('Invalid arguments for template ' + template.id);
        }
        const scope = new Map(template.parameters.map(name => [name, this.evaluators.expression(args.get(name)!, ctx)]));
        this.taskList({ ...ctx, template: scope }, template.tasks);
      },
      triggerAbility: (task, ctx) => this.invoke(task, 'triggerAbility', ctx),
      insertAbility: (task, ctx) => this.invoke(task, 'insertAbility', ctx, task),
      insertAction: (task, ctx) => this.invoke(task, 'insertAction', ctx, task),
      cancelRequest: (task, ctx) => {
        const id = this.evaluators.expression(task.request, ctx);
        if (typeof id !== 'string') throw new TypeError('Expected request ID');
        const pending = this.scheduler.cancel(id);
        if (pending) this.cancelled(pending, 'explicit', ctx);
      },
      spawn: (task, ctx) => {
        const id = this.spawn(task.definition, ctx.identity.actor, task.team, ctx);
        if (task.saveAs) this.storeId(ctx, task.saveAs, id);
      },
      removeEntity: (task, ctx) => this.eachTarget(ctx, task.target, id => {
        const entity = this.entity(id);
        if (entity.removed) return;
        entity.removed = true;
        entity.alive = false;
        this.lifecycle('entityRemoved', id, ctx);
      }, true),
      setPhase: (task, ctx) => {
        if (task.phase === this.phase) return;
        const from = this.phase;
        this.phase = task.phase;
        this.emit('phaseChanged', { from, to: task.phase }, ctx);
      },
    });
  }

  private storeId(ctx: RuntimeContext, name: string, id: string): void {
    const store = variables('execution', ctx);
    const existing = store.get(name);
    if (existing !== undefined && typeof existing !== 'string') throw new TypeError('Cannot change variable type ' + name);
    store.set(name, id);
  }

  private assign(task: Extract<Task, { readonly type: 'declare' | 'set' }>, ctx: RuntimeContext, declaration: boolean): void {
    const store = variables(task.scope, ctx);
    const old = store.get(task.name);
    if (declaration === (old !== undefined)) throw new Error('Invalid variable write ' + task.scope + '.' + task.name);
    const value = this.evaluators.expression(task.value, ctx);
    if (old !== undefined && typeof old !== typeof value) throw new TypeError('Cannot change variable type ' + task.name);
    store.set(task.name, value);
  }
}
