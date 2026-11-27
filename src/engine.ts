import { CombatResolution, type DamageContext, type DamageFormula } from './resolution.js';
import { statNames } from './model.js';
import type {
  AbilityDefinition, AbilityExecution, ActionInput, ActionRequest, BattleConfig, BattleEvent, BattleState, Call,
  EntityDefinition, EntityId, EntityInstance, EventIdentity, EventPayloads, EventType, ExecutionContext, Flag,
  InsertOptions, LegalAction, ModifierDefinition, Outcome, ResourcePool, Scalar, SkillDefinition, Stat,
  StepResult, Target, Task, TaskListTemplate, Team,
} from './model.js';
import {
  BattleError, Evaluators, finite, type Diagnostic, type RandomSource, type RuntimeContext, SeededRandom,
  TaskRegistry, variables,
} from './runtime.js';
import { BattleEventScheduler, distanceAfterElapsed, type RequestKind, type SchedulerStrategy, type SettlementWindow } from './scheduler.js';
import { frameWindow, type AbilityFrame, type ActionFrame, type AttackFrame, type AttackTask, type DetachedModifier, type Frame, type Instruction, type Pending, type PreparationFrame, type TargetedTask } from './execution.js';
import { ModifierRuntime } from './modifiers.js';
import { ActionRules, validateSkillDefinition } from './actions.js';
import { assertCallbackEvent, captureListeners, EventJournal } from './events.js';
import type { RuntimeExtensions } from './extensions.js';
import { defined, definitionIndex as index, EntityRegistry, pool } from './state.js';
import { ResourceLedger, type ResourceReceipt, validateResourceCosts } from './resources.js';

export interface BattleOptions {
  readonly seed?: number;
  readonly rng?: RandomSource;
  readonly maxOperations?: number;
  readonly trace?: boolean;
  readonly observer?: (event: BattleEvent) => void;
  readonly damage?: DamageFormula;
  readonly extensions?: RuntimeExtensions;
  readonly scheduler?: SchedulerStrategy<ActionRequest & { readonly id: string; readonly source: ExecutionContext }>;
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
  private readonly entities: EntityRegistry;
  private readonly modifiers: ModifierRuntime;
  private readonly teamBP: Record<Team, ResourcePool>;
  private readonly scheduler: BattleEventScheduler<Pending>;
  private readonly frames: Frame[] = [];
  private emissions: Frame[] = [];
  private readonly externalFrames: Frame[][] = [];
  private readonly journal: EventJournal;
  private readonly issues: Diagnostic[] = [];
  private readonly counters = new Map<string, number>();
  private readonly combat: CombatResolution;
  private readonly ledger: ResourceLedger;
  private readonly evaluators: Evaluators;
  private readonly actionRules: ActionRules;
  private readonly tasks: TaskRegistry;
  private readonly random: RandomSource;
  private readonly options: BattleOptions;
  private readonly budget: number;
  private natural: ActionFrame | undefined;
  private clock = 0;
  private phase: string;
  private wave: number;
  private outcome: Outcome | undefined;
  private operation = 0;
  private busy = false;
  private processing: SettlementWindow | undefined;
  private failure: BattleError | undefined;

  constructor(configuration: BattleConfig, options: BattleOptions = {}) {
    const config = structuredClone(configuration);
    this.options = { ...options };
    this.journal = new EventJournal(options.trace !== false);
    this.scheduler = new BattleEventScheduler(this.schedulerStrategy(options.scheduler));
    this.random = options.rng ?? new SeededRandom(options.seed ?? 1);
    this.budget = options.maxOperations ?? 100_000;
    if (!Number.isSafeInteger(this.budget) || this.budget < 1) throw new RangeError('maxOperations must be a positive safe integer');
    this.entityDefinitions = index(config.entities, 'entity definition');
    this.entities = new EntityRegistry(this.entityDefinitions, () => this.nextId('e'));
    this.abilityDefinitions = index(config.abilities, 'ability');
    this.skills = index(config.skills ?? [], 'skill');
    this.modifierDefinitions = index(config.modifiers ?? [], 'modifier');
    this.modifiers = new ModifierRuntime(this.modifierDefinitions, () => this.nextId('m'));
    this.templates = index(config.templates ?? [], 'template');
    this.phase = config.phase ?? 'start';
    this.wave = config.wave ?? 1;
    if (!Number.isSafeInteger(this.wave) || this.wave < 1) throw new RangeError('Wave must be a positive integer');
    this.teamBP = {
      allies: pool(config.teamBP?.allies ?? { value: 0, max: 5 }, 'allies BP'),
      enemies: pool(config.teamBP?.enemies ?? { value: 0, max: 5 }, 'enemies BP'),
    };
    this.ledger = new ResourceLedger({ getEntity: id => this.entity(id), teamBP: this.teamBP });
    this.combat = new CombatResolution({
      getEntity: id => this.entity(id),
      stat: (id, stat) => this.stat(id, stat),
      random: () => this.roll(),
      ...(options.damage ? { damage: options.damage } : {}),
    });
    const read: ConstructorParameters<typeof Evaluators>[0] = {
      entities: () => this.entities.values(),
      entity: id => this.entity(id),
      entityVariable: (id, name) => this.entities.variable(id, name),
      stat: (id, stat) => this.stat(id, stat),
      resource: (id, resource) => this.ledger.resource(id, resource),
      modifier: (id, definition) => this.owned(id).some(m => m.definitionId === definition),
      phase: () => this.phase,
      random: () => this.roll(),
    };
    const extensions = options.extensions;
    this.evaluators = new Evaluators(read, extensions && {
      ...(extensions.tasks && { tasks: { ...extensions.tasks } }),
      ...(extensions.targets && { targets: { ...extensions.targets } }),
      ...(extensions.expressions && { expressions: { ...extensions.expressions } }),
      ...(extensions.predicates && { predicates: { ...extensions.predicates } }),
    });
    this.actionRules = new ActionRules(this.skills, {
      entity: read.entity, entities: read.entities,
      available: id => this.available(id), flag: (id, flag) => this.hasFlag(id, flag),
    }, new Evaluators({ ...read, random: () => { throw new Error('Randomness is unavailable in skill eligibility and costs'); } }), this.ledger);
    this.tasks = this.createTasks();
    for (const skill of this.skills.values()) {
      defined(this.abilityDefinitions, skill.ability, 'ability');
      if (skill.prepareAbility !== undefined) defined(this.abilityDefinitions, skill.prepareAbility, 'preparation ability');
      validateSkillDefinition(skill);
      for (const costs of [skill.costs, ...(skill.costOverrides ?? []).map(rule => rule.costs)]) {
        validateResourceCosts(costs?.map(alternative => alternative.map(line => ({
          resource: line.resource, amount: typeof line.amount === 'number' ? line.amount : 0,
        }))));
      }
    }
    for (const ability of this.abilityDefinitions.values()) {
      if (ability.actorPolicy !== undefined && !['requiresActor', 'committed'].includes(ability.actorPolicy)) {
        throw new Error('Unsupported ability actor policy in ' + ability.id);
      }
      for (const value of [...Object.values(ability.parameters ?? {}), ...Object.values(ability.variables ?? {})]) {
        if (typeof value === 'number') finite(value, 'Ability variable');
        else if (typeof value !== 'string' && typeof value !== 'boolean') throw new Error('Unsupported scalar in ' + ability.id);
      }
    }
    for (const definition of this.modifierDefinitions.values()) {
      for (const flag of definition.flags ?? []) {
        if (!['noAction', 'noSkill', 'noUltimate'].includes(flag)) throw new Error('Unsupported modifier flag ' + flag);
      }
      for (const callback of definition.callbacks ?? []) {
        assertCallbackEvent(callback.event);
        finite(callback.priority ?? 0, 'Callback priority');
      }
      for (const hook of definition.damageHooks ?? []) {
        finite(hook.priority ?? 0, 'Damage hook priority');
        if (!['attacker', 'defender'].includes(hook.as) || !['multiply', 'add', 'prevent'].includes(hook.adjustment.kind)) {
          throw new Error('Unsupported damage hook in modifier ' + definition.id);
        }
      }
      for (const value of Object.values(definition.stats ?? {})) finite(value, 'Modifier stat');
    }
    for (const template of this.templates.values()) {
      if (!Array.isArray(template.parameters) || Array.from(template.parameters)
        .some(name => typeof name !== 'string' || !name.trim())) {
        throw new Error('Invalid parameters in template ' + template.id);
      }
      if (new Set(template.parameters).size !== template.parameters.length) throw new Error('Duplicate parameters in template ' + template.id);
    }
    this.later(context(''), { op: 'battleStart' });
    const initial = config.initial.map(id => this.spawn(id));
    for (let i = initial.length - 1; i >= 0; i--) {
      const entity = this.entity(initial[i]!);
      this.installInitialModifiers(entity.id, defined(this.entityDefinitions, entity.definitionId, 'entity definition'));
    }
  }

  snapshot(): BattleState {
    const entityVariables = this.entities.variableSnapshot();
    return structuredClone({
      clock: this.clock,
      phase: this.phase,
      wave: this.wave,
      ...(this.outcome === undefined ? {} : { outcome: this.outcome }),
      window: this.window(),
      entities: [...this.entities.values()],
      ...(entityVariables === undefined ? {} : { entityVariables }),
      modifiers: [...this.modifiers.values()].map(modifier => ({
        ...modifier, variables: Object.fromEntries(modifier.variables),
      })),
      teamBP: this.teamBP,
      pendingRequests: this.scheduler.pending().map(request => request.id),
      shields: Object.fromEntries([...this.entities.values()].map(entity => [entity.id, this.combat.shields(entity.id)])),
    });
  }

  trace(): readonly BattleEvent[] { return this.journal.trace(); }
  diagnostics(): readonly Diagnostic[] { return structuredClone(this.issues); }

  step(): StepResult {
    this.checkAvailable();
    if (this.outcome !== undefined && this.frames.length === 0) return { kind: 'finished', outcome: this.outcome };
    if (this.frames.length === 0) this.frames.push(...(this.externalFrames.shift() ?? []));
    const window = this.window();
    const pending = this.selectPending(window);
    if (pending) {
      this.perform(pending.context, () => this.activate(pending), false, window);
      return progressing;
    }
    const frame = this.frames.at(-1);
    if (frame) {
      const sourceRef = frame.kind === 'tasks' ? frame.tasks[frame.cursor]?.sourceRef : undefined;
      const diagnosticContext = sourceRef ? { ...frame.context, identity: { ...frame.context.identity, sourceRef } } : frame.context;
      this.perform(diagnosticContext, () => {
        this.frames.pop();
        this.resume(frame);
      }, false, window);
      return progressing;
    }
    const outcome = this.detectOutcome();
    if (this.natural) {
      const action = this.natural;
      if (outcome || !this.guardedRule(() => this.actionRules.hasLegal(action.context.identity.actor, 'natural'), action.context)) {
        this.perform(action.context, () => this.endTurn(action));
        return progressing;
      }
      if (!action.input) return { kind: 'input', actor: action.context.identity.actor };
      const { input } = action;
      const error = this.guardedRule(() => this.actionRules.error(action.context.identity.actor, input.skill, input.targets ?? [], 'natural'), action.context);
      if (error) {
        delete action.input;
        this.issues.push(this.diagnostic('input', 'Reserved input invalidated: ' + error, action.context));
        return { kind: 'input', actor: action.context.identity.actor };
      }
      this.perform(action.context, () => {
        delete action.input;
        this.prepareAction(action, input.targets ?? [], input.skill);
      }, false, 'prepareAction');
      return progressing;
    }
    if (outcome) {
      const retained = this.scheduler.pending()[0];
      if (retained) {
        this.perform(retained.context, () => {
          this.scheduler.cancel(retained.id);
          this.cancelled(retained, 'battle-ended');
        }, false, 'cleanup');
        return progressing;
      }
      this.perform(undefined, () => {
        this.outcome = outcome;
        this.emit('battleEnded', { outcome });
      });
      return progressing;
    }
    if (!this.guardedRule(() => this.scheduler.canAdvance(this.window()))) return { kind: 'stalled' };
    this.perform(undefined, () => this.reserveNatural());
    if (!this.natural) return { kind: 'stalled' };
    return progressing;
  }

  submit(input: ActionInput): void {
    this.checkAvailable();
    const action = this.natural;
    if (!action || this.frames.length || this.externalFrames.length || this.selectPending('beforeSkill') || action.input) {
      throw new BattleError(this.diagnostic('input', 'No natural input window is open'));
    }
    const error = this.guardedRule(() => this.actionRules.error(action.context.identity.actor, input.skill, input.targets ?? [], 'natural'), action.context);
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
    if (this.processing) return this.processing;
    const frame = this.frames.at(-1) ?? this.externalFrames[0]?.at(-1);
    if (frame) return frameWindow(frame);
    return this.natural ? 'beforeSkill' : 'idle';
  }

  private checkAvailable(): void {
    if (this.busy) throw new BattleError(this.diagnostic('input', 'Reentrant engine mutation'));
    if (this.failure) throw this.failure;
  }

  private diagnostic(code: Diagnostic['code'], message: string, ctx?: RuntimeContext): Diagnostic {
    return { code, message, time: this.clock, operation: this.operation, ...(ctx ? { context: structuredClone(ctx.identity) } : {}), ...(ctx?.requestId === undefined ? {} : { requestId: ctx.requestId }) };
  }

  private perform<T>(ctx: RuntimeContext | undefined, fn: () => T, external = false, window = this.window()): T {
    const previousFrames = this.frames.length;
    this.busy = true;
    this.processing = window;
    this.operation++;
    try {
      if (this.operation > this.budget) throw new BattleError(this.diagnostic('budget', 'Battle execution budget exceeded', ctx));
      return fn();
    } catch (cause) {
      this.failure = cause instanceof BattleError ? cause : new BattleError(
        this.diagnostic('execution', cause instanceof Error ? cause.message : String(cause), ctx), { cause },
      );
      this.issues.push(structuredClone(this.failure.diagnostic));
      throw this.failure;
    } finally {
      for (let i = this.emissions.length - 1; i >= 0; i--) this.frames.push(this.emissions[i]!);
      this.emissions = [];
      if (external && this.frames.length > previousFrames) {
        this.externalFrames.push(this.frames.splice(previousFrames));
      }
      this.busy = false;
      this.processing = undefined;
    }
  }

  private roll(): number {
    const value = this.random.next();
    if (!(value >= 0 && value < 1)) throw new RangeError('RNG output must be in [0, 1)');
    return value;
  }

  private nextId(prefix: string): string {
    const n = (this.counters.get(prefix) ?? 0) + 1;
    this.counters.set(prefix, n);
    return prefix + n;
  }

  private entity(id: EntityId): EntityInstance { return this.entities.get(id); }

  private available(id: EntityId): boolean {
    return this.entities.available(id);
  }

  private owned(owner: EntityId) { return this.modifiers.owned(owner); }

  private hasFlag(id: EntityId, flag: Flag): boolean { return this.owned(id).some(modifier => modifier.flags.includes(flag)); }

  private stat(id: EntityId, stat: Stat): number {
    if (!statNames.includes(stat)) throw new Error('Unsupported battle stat ' + stat);
    let value = this.entity(id).baseStats[stat] ?? 0;
    for (const modifier of this.owned(id)) {
      const definition = defined(this.modifierDefinitions, modifier.definitionId, 'modifier');
      value += (definition.stats?.[stat] ?? 0) * modifier.stacks;
    }
    return Math.max(0, finite(value, 'Effective ' + stat));
  }

  private emit<K extends EventType>(type: K, data: EventPayloads[K], ctx?: RuntimeContext, extra?: Partial<EventIdentity>): BattleEvent {
    const event = this.journal.publish(this.nextId('ev'), this.clock, type, data, ctx, extra);
    const listeners = captureListeners(type, this.modifiers.values());
    if (listeners.length) {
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

  private deferEmissions(start: number): void {
    for (const frame of this.emissions.splice(start).reverse()) this.frames.push(frame);
  }

  private caused(ctx: RuntimeContext, event: BattleEvent): RuntimeContext {
    return { ...ctx, identity: { ...ctx.identity, causeId: event.id } };
  }

  inspectExecution() {
    const describe = (frame: Frame) => structuredClone({ ...frame, window: frameWindow(frame) });
    return {
      window: this.window(),
      frames: this.frames.map(describe).reverse(),
      queuedInputFrames: this.externalFrames.map(batch => batch.map(describe).reverse()),
      natural: structuredClone(this.natural),
      pending: this.scheduler.scheduled().map(({ request, ...order }) => ({
        ...order, actor: request.actor, source: request.source, targets: request.targets ?? [],
        ...(request.ability ? { ability: request.ability } : {}),
        ...(request.skill ? { skill: request.skill } : {}),
      })),
    };
  }

  private schedulerStrategy(strategy: BattleOptions['scheduler']): SchedulerStrategy<Pending> {
    if (!strategy) return {};
    const safe = ({ request: { context: _context, ...request }, ...meta }: Parameters<NonNullable<SchedulerStrategy<Pending>['eligible']>>[0]) =>
      Object.freeze({ ...meta, request: Object.freeze(structuredClone(request)) });
    const { eligible, canPreempt, priority, blocksAdvance } = strategy;
    return {
      ...(eligible && { eligible: (candidate, window) => eligible(safe(candidate), window) }),
      ...(canPreempt && { canPreempt: (candidate, window) => canPreempt(safe(candidate), window) }),
      ...(priority && { priority: (candidate, window) => priority(safe(candidate), window) }),
      ...(blocksAdvance && { blocksAdvance: candidate => blocksAdvance(safe(candidate)) }),
    };
  }

  private guardedRule<T>(read: () => T, ctx?: RuntimeContext): T {
    const prior = this.busy;
    this.busy = true;
    try {
      return read();
    } catch (cause) {
      return this.perform(ctx, () => { throw cause; });
    } finally {
      this.busy = prior;
    }
  }

  private selectPending(window: SettlementWindow): Pending | undefined {
    return this.guardedRule(() => this.scheduler.peek(window));
  }

  updateRequestPriority(id: string, priority: number): boolean {
    this.checkAvailable();
    if (!Number.isFinite(priority)) throw new BattleError(this.diagnostic('input', 'Invalid request priority'));
    return this.scheduler.updatePriority(id, priority);
  }

  private later(context: RuntimeContext, instruction: Instruction): void {
    this.frames.push({ kind: 'instruction', context, instruction });
  }

  private taskList(ctx: RuntimeContext, tasks: readonly Task[], ability = ctx.activeAbility): void {
    if (tasks.length) this.frames.push({ kind: 'tasks', context: ctx, tasks, cursor: 0, window: ctx.window ?? 'ability', ...(ability && { ability }) });
  }

  private resume(frame: Frame): void {
    const ctx = frame.context;
    switch (frame.kind) {
      case 'instruction':
        this.executeInstruction(frame.instruction, ctx);
        break;
      case 'tasks': {
        if (frame.ability && !this.abilityCanRun(frame.ability, ctx)) break;
        const next = frame.cursor + 1;
        if (next < frame.tasks.length) this.frames.push({ ...frame, cursor: next });
        const task = frame.tasks[frame.cursor]!;
        const taskContext = task.sourceRef ? { ...ctx, identity: { ...ctx.identity, sourceRef: task.sourceRef } } : ctx;
        this.tasks.execute(task, taskContext);
        break;
      }
      case 'event': {
        const next = frame.cursor + 1;
        if (next < frame.listeners.length) this.frames.push({ ...frame, cursor: next });
        const callbackRef = frame.listeners[frame.cursor]!;
        const modifier = this.modifiers.get(callbackRef.modifierId);
        if (!modifier) break;
        const callback = modifier.callbacks[callbackRef.index]!;
        const { attacker: _currentAttacker, ...publisher } = ctx.identity;
        const callbackCtx: RuntimeContext = {
          window: 'callback', modifier,
          callback: new Map(Object.entries(callback.variables ?? {})),
          scopeOwners: { callback: modifier.owner },
          identity: {
            ...publisher, actor: modifier.owner, modifierId: modifier.id,
            callbackId: this.nextId('cb'), callbackOwner: modifier.owner, callbackSource: modifier.source,
            event: frame.event, causeId: frame.event.id,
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
    for (const skill of definition.skills ?? []) defined(this.skills, skill, 'skill');
    for (const modifier of definition.modifiers ?? []) defined(this.modifierDefinitions, modifier, 'modifier');
    const { id } = this.entities.spawn(definitionId, summoner, team);
    if (ctx) {
      const spawnEvent = this.emit('entitySpawned', { definitionId }, ctx, { target: id });
      this.installInitialModifiers(id, definition, spawnEvent);
    }
    return id;
  }

  private installInitialModifiers(id: EntityId, definition: EntityDefinition, cause?: BattleEvent): void {
    const ctx = { ...(cause ? this.caused(context(id), cause) : context(id)), window: 'battleStart' as const };
    for (const modifier of [...(definition.modifiers ?? [])].reverse()) this.later(ctx, { op: 'addInitialModifier', modifier });
  }

  private modifierContext(ctx: RuntimeContext, modifier: NonNullable<ReturnType<ModifierRuntime['get']>>, event: BattleEvent): RuntimeContext {
    const { attacker, ...identity } = ctx.identity;
    return {
      window: event.type === 'modifierRemoved' ? 'cleanup' : ctx.window ?? 'ability',
      modifier,
      identity: {
        ...identity, actor: modifier.owner, modifierId: modifier.id,
        ...(event.type === 'damageProposed' && attacker !== undefined && { attacker }),
        callbackOwner: modifier.owner, callbackSource: modifier.source,
        event, causeId: event.id,
      },
    };
  }

  private addModifier(owner: EntityId, id: string, ctx: RuntimeContext, owned = false, source = ctx.identity.actor): void {
    const definition = defined(this.modifierDefinitions, id, 'modifier');
    if (owned && !ctx.modifier) throw new Error('No enclosing modifier for owned status');
    const { instance, kind } = this.modifiers.add(id, owner, source, {
      ...(ctx.identity.executionId === undefined ? {} : { executionId: ctx.identity.executionId }),
      ...(ctx.identity.abilityId === undefined ? {} : { abilityId: ctx.identity.abilityId }),
      ...(owned ? { parentId: ctx.modifier!.id } : {}),
    });
    if (kind === 'ignored') return;
    const notifications = this.emissions.length;
    const data = { definitionId: id, stacks: instance.stacks };
    const target = { modifierId: instance.id, target: owner };
    if (kind === 'stacked') this.emit('modifierStacked', data, ctx, target);
    const event = this.emit(kind === 'created' ? 'modifierAdded' : 'modifierRefreshed', data, ctx, target);
    const hook = kind === 'created' ? definition.onCreate : kind === 'stacked' ? definition.onStack : definition.onRefresh;
    this.deferEmissions(notifications);
    this.taskList(this.modifierContext(ctx, instance, event), hook ?? []);
  }

  private removeModifier(id: string, reason: EventPayloads['modifierRemoved']['reason'], ctx: RuntimeContext): void {
    const detach = (node: string): DetachedModifier | undefined => {
      const instance = this.modifiers.remove(node);
      if (!instance) return undefined;
      return { instance, changes: this.combat.clearOwnedShields(node), children: [] };
    };
    const root = detach(id);
    if (!root) return;
    const pending = [root];
    while (pending.length) {
      const parent = pending.pop()!;
      for (const child of this.modifiers.children(parent.instance.id)) {
        const detached = detach(child.id)!;
        parent.children.push(detached);
        pending.push(detached);
      }
    }
    this.announceDisposal(root, reason, ctx);
  }

  private announceDisposal(detached: DetachedModifier, reason: EventPayloads['modifierRemoved']['reason'], ctx: RuntimeContext): void {
    const { instance, changes, children } = detached;
    const { id, owner, definitionId } = instance;
    const notifications = this.emissions.length;
    const event = this.emit('modifierRemoved', { definitionId, reason }, ctx, { modifierId: id, target: owner });
    for (const { target, ...change } of changes) {
      this.emit('shieldChanged', { ...change, ownerId: id }, this.caused(ctx, event), { target, modifierId: id });
    }
    const next = this.modifierContext(ctx, instance, event);
    for (const child of [...children].reverse()) this.later(next, { op: 'disposeModifier', detached: child });
    this.deferEmissions(notifications);
    this.taskList(next, defined(this.modifierDefinitions, definitionId, 'modifier').onDestroy ?? []);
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
      action.remaining = distanceAfterElapsed(candidate.remaining, action.gauge, candidate.speed, next.elapsed);
    }
    const id = this.nextId('a');
    const ctx: RuntimeContext = { identity: { actor: next.id, targets: [], actionId: id } };
    const clockEvent = next.elapsed > 0 ? this.emit('clockAdvanced', { elapsed: next.elapsed }, ctx) : undefined;
    const turn = this.emit('turnStarted', { kind: 'natural' }, clockEvent ? this.caused(ctx, clockEvent) : ctx);
    this.natural = { kind: 'natural', context: this.caused(ctx, turn), status: 'completed' };
    this.later(this.natural.context, { op: 'tick', event: 'turnStarted', action: this.natural });
  }

  legalActions(actor: EntityId, kind: RequestKind = 'natural'): readonly LegalAction[] {
    return this.actionRules.legal(actor, kind);
  }

  validateAction(actor: EntityId, input: ActionInput, kind: RequestKind = 'natural'): string | undefined {
    return this.actionRules.error(actor, input.skill, input.targets ?? [], kind);
  }

  private requestError(draft: ActionRequest): string | undefined {
    if (!this.entities.has(draft.actor)) return 'Unknown request actor ' + draft.actor;
    if (draft.kind !== 'insertAction' && draft.kind !== 'insertAbility') return 'Unknown request kind';
    if (draft.kind === 'insertAction' ? !draft.skill || !!draft.ability : Boolean(draft.skill) === Boolean(draft.ability)) {
      return 'Invalid skill or ability for ' + draft.kind;
    }
    if (draft.ability && !this.abilityDefinitions.has(draft.ability)) return 'Unknown ability ' + draft.ability;
    if (draft.skill && !this.skills.has(draft.skill)) return 'Unknown skill ' + draft.skill;
    if (draft.priority !== undefined && !Number.isFinite(draft.priority)) return 'Invalid request priority';
    const ability = draft.ability ?? (draft.skill ? this.skills.get(draft.skill)?.ability : undefined);
    if (ability) {
      try { this.parameters(ability, draft.args ?? {}); }
      catch (cause) { return cause instanceof Error ? cause.message : String(cause); }
    }
    return undefined;
  }

  private enqueue(draft: ActionRequest, parent: RuntimeContext): string {
    const error = this.requestError(draft);
    if (error) throw new Error(error);
    const id = this.nextId('r');
    const { activeAbility: _guard, ...issuingScope } = parent;
    const ctx: RuntimeContext = {
      ...issuingScope, requestId: id,
      identity: { ...parent.identity, actor: draft.actor, targets: draft.targets ?? [] },
    };
    const request: Pending = { ...draft, id, context: ctx, source: parent.identity };
    if (draft.precheck && !this.evaluators.predicate(draft.precheck, ctx)) {
      this.cancelled(request, 'precheck');
    } else {
      this.scheduler.enqueue(request);
      const queued = this.emit('requestQueued', { kind: request.kind }, ctx);
      request.context = this.caused(ctx, queued);
    }
    return id;
  }

  private cancelled(request: Pending, reason: string, causeId?: string, actionId?: string): void {
    const event = this.emit('requestCancelled', { kind: request.kind, reason }, request.context, {
      ...(causeId === undefined ? {} : { causeId }),
      ...(actionId === undefined ? {} : { actionId }),
    });
    this.taskList({ ...this.caused(request.context, event), window: 'cleanup' }, request.onCancel ?? []);
  }

  private activate(request: Pending): void {
    const ctx = request.context;
    const targets = request.targets ?? [];
    const illegal = request.skill && this.actionRules.error(request.actor, request.skill, targets, request.kind);
    const rejected = !this.available(request.actor) || this.hasFlag(request.actor, 'noAction') || illegal ||
      (request.activate && !this.evaluators.predicate(request.activate, ctx));
    this.scheduler.cancel(request.id);
    if (rejected) {
      this.cancelled(request, illegal || 'activation');
      return;
    }
    const requestCtx: RuntimeContext = {
      requestId: request.id,
      identity: {
        actor: request.actor, targets, actionId: this.nextId('a'),
        ...(ctx.identity.causeId ? { causeId: ctx.identity.causeId } : {}),
      },
    };
    const action: ActionFrame = { kind: request.kind, context: requestCtx, request, status: 'completed' };
    this.prepareAction(action, targets, request.skill, request.ability);
  }

  private prepareAction(action: ActionFrame, targets: readonly EntityId[], skill?: string, ability?: string): void {
    const parent = action.context;
    let ctx: RuntimeContext = {
      ...parent,
      identity: { ...parent.identity, targets: skill ? this.actionRules.normalize(targets) : targets, ...(skill === undefined ? {} : { skillId: skill }) },
    };
    if (skill) ctx = this.caused(ctx, this.emit('skillTargetsSelected', {}, ctx));
    action.context = this.caused(ctx, this.emit('actionPreparing', { kind: action.kind }, ctx));
    if (skill !== undefined) {
      const preparation = defined(this.skills, skill, 'skill').prepareAbility;
      if (preparation !== undefined) {
        this.later(action.context, { op: 'startPreparation', preparation: { action, skill, ability: preparation } });
        return;
      }
    }
    this.later(action.context, { op: 'commitAction', action, ...(skill ? { skill } : {}), ...(ability ? { ability } : {}) });
  }

  private startPreparation(preparation: PreparationFrame): void {
    const { action, skill, ability } = preparation;
    const { actor, targets } = action.context.identity;
    const invalid = this.actionRules.error(actor, skill, targets, action.kind);
    if (invalid) {
      this.rejectUncommittedAction(action, invalid);
      return;
    }
    let ctx: RuntimeContext = { ...action.context, identity: { ...action.context.identity, abilityStage: 'preparation' } };
    ctx = this.caused(ctx, this.emit('skillPreparationStarted', { ability }, ctx));
    this.later(ctx, { op: 'finishPreparation', preparation });
    this.later(ctx, { op: 'beginAbility', actor, targets, ability, preparation });
  }

  private finishPreparation(preparation: PreparationFrame): void {
    const { action, skill, ability, result } = preparation;
    if (!result) throw new Error('Preparation finished before its ability settled');
    const ctx: RuntimeContext = { ...action.context,
      identity: { ...action.context.identity, abilityStage: 'preparation', causeId: result.eventId },
    };
    const status = result.reason === undefined ? 'completed' : 'interrupted';
    const ended = this.emit('skillPreparationEnded', { ability, status }, ctx);
    action.context = this.caused(action.context, ended);
    if (result.reason !== undefined) {
      this.later(action.context, { op: 'rejectPreparation', action, reason: result.reason });
      return;
    }
    this.later(action.context, { op: 'commitAction', action, skill });
  }

  private rejectUncommittedAction(action: ActionFrame, reason: string): void {
    const { actionId, causeId } = action.context.identity;
    if (action.request) this.cancelled(action.request, reason, causeId, actionId);
    else {
      this.interrupt(action, reason);
      this.later(action.context, { op: 'endTurn', action });
    }
  }

  private commitAction(action: ActionFrame, skillId?: string, rawAbility?: string): void {
    let ctx = action.context;
    const { actor, targets } = ctx.identity;
    const invalid = skillId ? this.actionRules.error(actor, skillId, targets, action.kind)
      : this.available(actor) && !this.hasFlag(actor, 'noAction') ? undefined : 'Actor cannot act';
    if (invalid) {
      this.rejectUncommittedAction(action, invalid);
      return;
    }
    const skill = skillId === undefined ? undefined : defined(this.skills, skillId, 'skill');
    const abilityId = skill?.ability ?? rawAbility;
    if (abilityId) this.parameters(abilityId, action.request?.args ?? {});
    const plan = this.ledger.planPayment(actor, skill ? this.actionRules.costs(skill, actor, targets) : undefined);
    if (!plan) throw new Error('Payment changed during activation');
    const paid = this.ledger.pay(plan);
    this.resetNaturalGauge(action);
    if (action.request) ctx = this.caused(ctx, this.emit('requestStarted', { kind: action.request.kind }, ctx));
    if (action.kind === 'insertAction') {
      ctx = this.caused(ctx, this.emit('turnStarted', { kind: 'insertAction' }, ctx));
    }
    action.context = this.caused(ctx, this.emit('actionStarted', { kind: action.kind }, ctx));
    for (const change of paid) this.resourceChanged(change, 'payment', action.context);
    if (action.request) this.later(action.context, { op: 'finishRequest', action });
    this.later(action.context, { op: 'finishAction', action });
    this.later(action.context, { op: 'startActionEffects', action,
      ...(skill ? { skill: skill.id } : {}),
      ...(rawAbility ? { ability: rawAbility } : {}),
    });
    if (action.kind === 'insertAction') this.later(ctx, { op: 'tick', event: 'turnStarted', action });
  }

  private startActionEffects(action: ActionFrame, skill?: string, ability?: string): void {
    if (skill) {
      this.later(action.context, { op: 'beginSkill', action, skill });
    } else if (ability) {
      const { actor, targets } = action.context.identity;
      this.later(action.context, {
        op: 'beginAbility', ability, actor, targets, action,
        ...(action.request?.args ? { args: action.request.args } : {}),
      });
    }
  }

  private interrupt(action: ActionFrame, reason: string): void {
    if (action.status === 'interrupted') return;
    action.status = 'interrupted';
    this.emit('actionInterrupted', { reason }, action.context);
  }

  private beginSkill(action: ActionFrame, skillId: string): void {
    const { actor, targets } = action.context.identity;
    const invalid = this.actionRules.error(actor, skillId, targets, action.kind, false);
    if (invalid) {
      this.interrupt(action, invalid);
      return;
    }
    const skill = defined(this.skills, skillId, 'skill');
    const ctx = this.caused(action.context, this.emit('skillStarted', {}, action.context));
    this.later(ctx, { op: 'finishSkill', action });
    this.later(ctx, {
      op: 'beginAbility', ability: skill.ability, actor, targets, action,
      ...(action.request?.args ? { args: action.request.args } : {}),
    });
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
    this.later(afterTurn, { op: 'tick', event: 'turnEnded', action });
  }

  private parameters(id: string, provided: Readonly<Record<string, Scalar>>): Map<string, Scalar> {
    const ability = defined(this.abilityDefinitions, id, 'ability');
    const values = new Map(Object.entries(ability.parameters ?? {}));
    for (const [name, value] of Object.entries(provided)) {
      if (!values.has(name) || typeof values.get(name) !== typeof value || (typeof value === 'number' && !Number.isFinite(value))) {
        throw new Error('Invalid parameter ' + name + ' for ability ' + id);
      }
      values.set(name, value);
    }
    return values;
  }

  private startAbility(id: string, actor: EntityId, targets: readonly EntityId[], parent: RuntimeContext,
    args: Readonly<Record<string, Scalar>> = {}, action?: ActionFrame, preparation?: PreparationFrame): void {
    const definition = defined(this.abilityDefinitions, id, 'ability');
    const { attacker: _currentAttacker, ...parentIdentity } = parent.identity;
    const identity: AbilityExecution = {
      ...parentIdentity, abilityId: id, executionId: this.nextId('x'), actor, targets,
      ...(definition.sourceRef === undefined ? {} : { sourceRef: definition.sourceRef }),
      ...(parent.identity.executionId !== undefined ? { parentExecutionId: parent.identity.executionId } : {}),
    };
    const ctx: RuntimeContext = {
      identity, window: 'ability',
      execution: new Map(Object.entries(definition.variables ?? {})),
      parameter: this.parameters(id, args),
      scopeOwners: { execution: actor, parameter: actor },
      ...(parent.requestId === undefined ? {} : { requestId: parent.requestId }),
      ...(parent.attackId === undefined ? {} : { attackId: parent.attackId }),
      ...(parent.hitId === undefined ? {} : { hitId: parent.hitId }),
    };
    const ability: AbilityFrame = { id, origin: ctx, committed: definition.actorPolicy === 'committed', cancelled: false,
      ...(action && { action }), ...(preparation && { preparation }),
    };
    if (!this.abilityCanRun(ability, ctx)) return;
    const abilityCtx: RuntimeContext = { ...this.caused(ctx, this.emit('abilityStarted', {}, ctx)), activeAbility: ability };
    this.later(abilityCtx, { op: 'finishAbility', ability });
    this.later(abilityCtx, { op: 'abilityBody', ability });
    this.taskList(abilityCtx, definition.onEnter ?? [], ability);
  }

  private abilityCanRun(ability: AbilityFrame, ctx: RuntimeContext): boolean {
    if (ability.cancelled) return false;
    const origin = ability.origin;
    if (ability.committed || this.available(origin.identity.actor)) return true;
    ability.cancelled = true;
    const reason = 'Actor is unavailable';
    const { causeId, template } = ctx.identity;
    const event = this.emit('abilityCancelled', { reason }, origin, {
      ...(causeId !== undefined && { causeId }), ...(template && { template }),
    });
    if (ability.preparation) ability.preparation.result = { eventId: event.id, reason };
    if (ability.action) this.interrupt(ability.action, reason);
    this.taskList({ ...this.caused(origin, event), window: 'cleanup' }, defined(this.abilityDefinitions, ability.id, 'ability').onCancel ?? []);
    return false;
  }

  private lifecycle(type: 'entityDied' | 'entityRemoved', target: EntityId, ctx: RuntimeContext): void {
    this.entities.clearVariables(target);
    const event = this.emit(type, {}, ctx, { target });
    this.later(this.caused(ctx, event), { op: 'entityCleanup', entity: target, reason: type === 'entityDied' ? 'death' : 'removed' });
  }

  private damageResult(
    target: EntityId,
    result: ReturnType<CombatResolution['directDamage']>,
    ctx: RuntimeContext,
    hit?: DamageContext,
  ): void {
    const { amount, absorbed, died } = result;
    const event = this.emit('damage', { amount, absorbed,
      ...(hit ? { critical: hit.critical } : {}), ...(hit?.element ? { element: hit.element } : {}),
    }, ctx, { target });
    if (died) this.lifecycle('entityDied', target, this.caused(ctx, event));
  }

  private toughness(target: EntityId, amount: number, ctx: RuntimeContext): void {
    const { delta, value, broken } = this.combat.toughness(target, amount);
    if (!delta) return;
    const event = this.emit('toughnessChanged', { delta, value }, ctx, { target });
    if (broken) this.emit('broken', {}, this.caused(ctx, event), { target });
  }

  private executeInstruction(instruction: Instruction, ctx: RuntimeContext): void {
    switch (instruction.op) {
      case 'battleStart': this.emit('battleStarted', {}); break;
      case 'addInitialModifier': {
        const owner = ctx.identity.actor;
        if (this.available(owner)) this.addModifier(owner, instruction.modifier, ctx);
        break;
      }
      case 'startPreparation': this.startPreparation(instruction.preparation); break;
      case 'finishPreparation': this.finishPreparation(instruction.preparation); break;
      case 'rejectPreparation': this.rejectUncommittedAction(instruction.action, instruction.reason); break;
      case 'commitAction': this.commitAction(instruction.action, instruction.skill, instruction.ability); break;
      case 'startActionEffects': this.startActionEffects(instruction.action, instruction.skill, instruction.ability); break;
      case 'beginSkill': this.beginSkill(instruction.action, instruction.skill); break;
      case 'finishSkill': this.emit('skillEnded', { status: instruction.action.status }, ctx); break;
      case 'finishAction': {
        const { action } = instruction;
        const ended = this.emit('actionEnded', { kind: action.kind, status: action.status }, action.context);
        action.context = this.caused(action.context, ended);
        if (action.kind !== 'insertAbility') this.later(action.context, { op: 'endTurn', action });
        break;
      }
      case 'endTurn': this.endTurn(instruction.action); break;
      case 'tick': {
        const { action, event } = instruction;
        if (action.kind === 'insertAbility') break;
        const skillId = action.context.identity.skillId;
        const skill = skillId === undefined ? undefined : this.skills.get(skillId)?.kind;
        for (const modifier of this.modifiers.tick({
          actor: action.context.identity.actor, turn: action.kind, event, ...(skill && { skill }),
        })) {
          this.removeModifier(modifier.id, 'expired', ctx);
        }
        break;
      }
      case 'finishRequest': {
        const { action } = instruction;
        this.emit('requestCompleted', { kind: action.request!.kind, status: action.status }, action.context);
        break;
      }
      case 'beginAbility':
        this.startAbility(instruction.ability, instruction.actor, instruction.targets, ctx,
          instruction.args, instruction.action, instruction.preparation);
        break;
      case 'abilityBody': {
        const ability = instruction.ability;
        if (this.abilityCanRun(ability, ctx)) {
          this.taskList(ctx, defined(this.abilityDefinitions, ability.id, 'ability').tasks, ability);
        }
        break;
      }
      case 'finishAbility': {
        const ability = instruction.ability;
        if (!this.abilityCanRun(ability, ctx)) break;
        this.later(ctx, { op: 'emitAbilityEnd', ...(ability.preparation && { preparation: ability.preparation }) });
        const { activeAbility: _guard, ...cleanup } = ctx;
        this.taskList({ ...cleanup, window: 'cleanup' }, defined(this.abilityDefinitions, ability.id, 'ability').onComplete ?? []);
        break;
      }
      case 'emitAbilityEnd': {
        const event = this.emit('abilityEnded', {}, ctx);
        if (instruction.preparation) instruction.preparation.result = { eventId: event.id };
        break;
      }
      case 'entityCleanup':
        for (const modifier of this.owned(instruction.entity)) this.removeModifier(modifier.id, instruction.reason, ctx);
        break;
      case 'disposeModifier': this.announceDisposal(instruction.detached, 'parentRemoved', ctx); break;
      case 'attackNext':
        this.hit(instruction.attack, instruction.index, instruction.position, ctx);
        break;
      case 'attackEnd': {
        const { attack } = instruction;
        const event = this.emit('attackEnded', { hits: attack.task.hits.length }, ctx, { targets: attack.targets });
        for (const [target, hits] of attack.contacted) {
          this.emit('receivedAttack', { hits, ...(attack.task.element ? { element: attack.task.element } : {}) },
            this.caused(ctx, event), { target, targets: attack.targets });
        }
        break;
      }
      case 'hitDamage': this.prepareDamage(instruction, ctx); break;
      case 'commitDamage': {
        const { damage, proposed, attack } = instruction;
        if (!this.available(damage.target)) break;
        const amount = this.adjustDamage(damage, proposed, ctx);
        const result = this.combat.directDamage(damage.target, amount);
        attack.contacted.set(damage.target, (attack.contacted.get(damage.target) ?? 0) + 1);
        this.damageResult(damage.target, result, ctx, damage);
        break;
      }
      case 'hitToughness': {
        const { target, hit, attack } = instruction;
        const element = attack.task.element;
        if (this.available(target) && hit.toughness &&
            (element === undefined || this.entity(target).weaknesses?.includes(element))) {
          this.toughness(target, this.evaluators.number(hit.toughness, ctx), ctx);
        }
        break;
      }
      case 'hitEnd': this.emit('hitEnded', { index: instruction.index }, ctx, { target: instruction.target }); break;
      case 'targetEffect': this.targetEffect(instruction.task, instruction.target, ctx); break;
    }
  }

  private attack(task: AttackTask, ctx: RuntimeContext): void {
    if (task.hits.length === 0) throw new Error('Attack must define at least one hit');
    const attacker = task.attacker === undefined ? ctx.identity.actor : this.evaluators.single(task.attacker, ctx);
    const targets = this.evaluators.targets(task.target, { ...ctx, identity: { ...ctx.identity, attacker } });
    if (!targets.length) return;
    const attack: AttackFrame = { task, attacker, targets, contacted: new Map() };
    const { hitId: _previousHit, ...parent } = ctx;
    const { hitTarget: _previousTarget, ...identity } = ctx.identity;
    const attackCtx = { ...parent, attackId: this.nextId('atk'), identity: { ...identity, attacker } };
    const attackEvent = this.emit('attackStarted', { hits: task.hits.length }, attackCtx, { targets });
    const body = this.caused(attackCtx, attackEvent);
    this.later(body, { op: 'attackEnd', attack });
    this.later(body, { op: 'attackNext', attack, index: 0, position: 0 });
  }

  private hit(attack: AttackFrame, index: number, position: number, ctx: RuntimeContext): void {
    const { task: { hits }, targets } = attack;
    const hit = hits[index]!;
    const target = targets[position]!;
    if (position + 1 < targets.length) {
      this.later(ctx, { op: 'attackNext', attack, index, position: position + 1 });
    } else if (index + 1 < hits.length) {
      this.later(ctx, { op: 'attackNext', attack, index: index + 1, position: 0 });
    }
    if (!this.available(target)) return;
    const hitCtx = { ...ctx, hitId: this.nextId('hit'), identity: { ...ctx.identity, hitTarget: target } };
    const started = this.emit('hitStarted', { index }, hitCtx, { target });
    const body = this.caused(hitCtx, started);
    this.later(body, { op: 'hitEnd', target, index });
    if (hit.toughness !== undefined) this.later(body, { op: 'hitToughness', target, hit, attack });
    this.later(body, { op: 'hitDamage', target, hit, attack });
  }

  private prepareDamage(instruction: Extract<Instruction, { readonly op: 'hitDamage' | 'hitToughness' }>, ctx: RuntimeContext): void {
    const { target, hit, attack } = instruction;
    if (!this.available(target)) return;
    const { identity: { skillId, actionId, executionId }, hitId, attackId } = ctx;
    const actor = attack.attacker;
    const { element, category } = attack.task;
    const skillKind = skillId === undefined ? undefined : this.skills.get(skillId)?.kind;
    const resistance = element && Object.hasOwn(this.entity(target).resistances ?? {}, element)
      ? this.entity(target).resistances?.[element] ?? 0 : 0;
    const damage = this.combat.prepareAttack({
      actor, target, power: this.evaluators.number(hit.power, ctx), resistance,
      critChance: Math.min(1, this.stat(actor, 'critChance')), critDamage: this.stat(actor, 'critDamage'),
      damageBoost: this.stat(actor, 'damageBoost'),
      ...(element === undefined ? {} : { element }),
      ...(category === undefined ? {} : { kind: category }),
      ...(skillId === undefined ? {} : { skillId }),
      ...(skillKind === undefined ? {} : { skillKind }),
      ...(actionId === undefined ? {} : { actionId }),
      ...(executionId === undefined ? {} : { executionId }),
      ...(hitId === undefined ? {} : { hitId }),
      ...(attackId === undefined ? {} : { attackId }),
      ...(hit.critical === undefined ? {} : { critical: hit.critical }),
      ...(hit.multiplier === undefined ? {} : { multiplier: this.evaluators.number(hit.multiplier, ctx) }),
      ...(hit.penetration === undefined ? {} : { penetration: this.evaluators.number(hit.penetration, ctx) }),
    });
    if (!damage) return;
    const proposed = this.combat.attackDamage(damage);
    const event = this.emit('damageProposed', { amount: proposed, power: damage.power, critical: damage.critical,
      ...(element === undefined ? {} : { element }),
    }, ctx, { target });
    this.later({ ...this.caused(ctx, event), identity: { ...ctx.identity, causeId: event.id, event } },
      { op: 'commitDamage', damage, proposed, attack });
  }

  private adjustDamage(context: DamageContext, proposed: number, ctx: RuntimeContext): number {
    const modifiers = this.modifiers.values();
    const hooks = modifiers.flatMap(modifier =>
      (defined(this.modifierDefinitions, modifier.definitionId, 'modifier').damageHooks ?? [])
        .filter(hook => modifier.owner === (hook.as === 'attacker' ? context.actor : context.target))
        .map(hook => ({ modifier, hook })),
    ).sort((a, b) => (b.hook.priority ?? 0) - (a.hook.priority ?? 0));
    let result = proposed;
    for (const { modifier, hook } of hooks) {
      const frame = this.modifierContext(ctx, modifier, ctx.identity.event!);
      if (hook.when && !this.evaluators.predicate(hook.when, frame)) continue;
      if (hook.adjustment.kind === 'prevent') return 0;
      const value = this.evaluators.number(hook.adjustment.value, frame);
      result = finite(hook.adjustment.kind === 'add' ? result + value : result * value, 'Adjusted damage');
    }
    return Math.max(0, result);
  }

  private eachTarget(ctx: RuntimeContext, task: TargetedTask): void {
    const includeInactive = task.type === 'removeModifier' || task.type === 'removeEntity';
    const targets = this.evaluators.targets(task.target, ctx, includeInactive);
    for (const target of [...targets].reverse()) this.later(ctx, { op: 'targetEffect', task, target });
  }

  private targetEffect(task: TargetedTask, id: EntityId, ctx: RuntimeContext): void {
    if (!this.available(id) && task.type !== 'removeModifier' && task.type !== 'removeEntity') return;
    switch (task.type) {
      case 'damage': {
        const result = this.combat.directDamage(id, this.evaluators.number(task.amount, ctx));
        this.damageResult(id, result, ctx);
        break;
      }
      case 'heal': {
        const amount = this.combat.heal(id, this.evaluators.number(task.amount, ctx));
        if (amount) this.emit('healed', { amount }, ctx, { target: id });
        break;
      }
      case 'shield': {
        const ownerId = task.ownedByModifier ? ctx.modifier?.id : undefined;
        if (task.ownedByModifier && (!ownerId || !this.modifiers.active(ownerId))) throw new Error('Owned shield needs an installed modifier');
        const result = this.combat.shield(id, this.evaluators.number(task.amount, ctx), ownerId);
        if (result.delta) this.emit('shieldChanged', { ...result, ...(ownerId === undefined ? {} : { ownerId }) }, ctx, { target: id });
        break;
      }
      case 'applyStatus': {
        const chance = this.evaluators.number(task.chance, ctx);
        if (chance < 0 || chance > 1) throw new RangeError('Base status chance must be in [0, 1]');
        const probability = Math.min(1, chance * (1 + this.stat(ctx.identity.actor, 'effectHit'))
          * Math.max(0, 1 - this.stat(id, 'effectResist')));
        const landed = probability === 1 || (probability > 0 && this.roll() < probability);
        const event = this.emit('statusAttempted', { definitionId: task.modifier, landed, probability }, ctx, { target: id });
        if (landed) this.addModifier(id, task.modifier, this.caused(ctx, event));
        break;
      }
      case 'toughness': this.toughness(id, this.evaluators.number(task.amount, ctx), ctx); break;
      case 'resource': throw new Error('Resource must resolve its own pool batch');
      case 'resizeResource': throw new Error('Capacity change must resolve its own pool batch');
      case 'advance': {
        const action = this.entity(id).action;
        if (!action) break;
        const fraction = this.evaluators.number(task.fraction, ctx);
        if (fraction < 0 || fraction > 1) throw new RangeError('Action advance fraction must be in [0, 1]');
        const previous = action.remaining;
        action.remaining = Math.max(0, previous - action.gauge * fraction);
        if (action.remaining !== previous) {
          this.emit('actionAdvanced', { remaining: action.remaining, delta: action.remaining - previous }, ctx, { target: id });
        }
        break;
      }
      case 'addModifier':
        this.addModifier(id, task.modifier, ctx, task.ownedByModifier,
          task.source ? this.evaluators.single(task.source, ctx, true) : ctx.identity.actor);
        break;
      case 'removeModifier':
        for (const modifier of this.owned(id)) {
          if (modifier.definitionId === task.modifier && (!task.onlyFromActor || modifier.source === ctx.identity.actor)) {
            this.removeModifier(modifier.id, task.dispel ? 'dispelled' : 'task', ctx);
          }
        }
        break;
      case 'removeEntity': {
        if (this.entities.remove(id)) this.lifecycle('entityRemoved', id, ctx);
        break;
      }
      case 'attack': throw new Error('Attack must resolve its own target list');
    }
  }

  private invoke(draft: Call, mode: 'triggerAbility' | ActionRequest['kind'], ctx: RuntimeContext, options?: InsertOptions & { readonly saveAs?: string }): void {
    const actor = draft.actor ? this.evaluators.single(draft.actor, ctx, true) : ctx.identity.actor;
    const targets = draft.targets ? this.evaluators.targets(draft.targets, ctx) : ctx.identity.targets.filter(id => this.available(id));
    const args = Object.fromEntries(Object.entries(draft.args ?? {}).map(([name, expression]) => [name, this.evaluators.expression(expression, ctx)]));
    if (mode === 'triggerAbility') {
      if (!draft.ability || draft.skill) throw new Error('TriggerAbility requires an ability');
      this.later(ctx, { op: 'beginAbility', ability: draft.ability, actor, targets, args });
      return;
    }
    const store = options?.saveAs ? this.prepareIdStore(ctx, options.saveAs) : undefined;
    const id = this.enqueue({
      kind: mode, actor, targets,
      ...(draft.ability === undefined ? {} : { ability: draft.ability }),
      ...(draft.skill === undefined ? {} : { skill: draft.skill }),
      args,
      ...(options?.priority === undefined ? {} : { priority: options.priority }),
      ...(options?.precheck ? { precheck: options.precheck } : {}),
      ...(options?.activate ? { activate: options.activate } : {}),
      ...(options?.onCancel ? { onCancel: options.onCancel } : {}),
    }, ctx);
    if (store && options?.saveAs) store.set(options.saveAs, id);
  }

  private createTasks(): TaskRegistry {
    return new TaskRegistry({
      extension: (task, ctx) => this.taskList(ctx, this.evaluators.extensionTasks(task, ctx)),
      attack: (task, ctx) => this.attack(task, ctx),
      damage: (task, ctx) => this.eachTarget(ctx, task),
      heal: (task, ctx) => this.eachTarget(ctx, task),
      shield: (task, ctx) => this.eachTarget(ctx, task),
      applyStatus: (task, ctx) => {
        defined(this.modifierDefinitions, task.modifier, 'modifier');
        this.eachTarget(ctx, task);
      },
      toughness: (task, ctx) => this.eachTarget(ctx, task),
      resource: (task, ctx) => this.changeResources(task, ctx),
      exchangeResources: (task, ctx) => {
        const entries = task.changes.flatMap(change => {
          const targets = this.evaluators.targets(change.target, ctx);
          if (targets.length === 0) return [];
          const delta = this.evaluators.number(change.delta, ctx);
          const seen = new Set<string>();
          return targets.flatMap(target => {
            const key = this.ledger.key(target, change.resource);
            if (seen.has(key)) return [];
            seen.add(key);
            return [{ target, resource: change.resource, delta }];
          });
        });
        for (const change of this.ledger.exchange(entries)) this.resourceChanged(change, 'exchange', ctx);
      },
      resizeResource: (task, ctx) => {
        const targets = this.evaluators.targets(task.target, ctx);
        if (targets.length === 0) return;
        const capacity = this.evaluators.number(task.capacity, ctx);
        for (const change of this.ledger.resizeBatch(targets.map(target => ({ target, resource: task.resource, capacity })))) {
          this.resourceChanged(change, 'resize', ctx);
        }
      },
      advance: (task, ctx) => this.eachTarget(ctx, task),
      addModifier: (task, ctx) => {
        defined(this.modifierDefinitions, task.modifier, 'modifier');
        this.eachTarget(ctx, task);
      },
      removeModifier: (task, ctx) => this.eachTarget(ctx, task),
      removeSelfModifier: (_task, ctx) => {
        const id = ctx.identity.modifierId;
        if (!id || !ctx.modifier) throw new Error('No current modifier');
        this.removeModifier(id, 'task', ctx);
      },
      declare: (task, ctx) => this.assign(task, ctx, true),
      set: (task, ctx) => this.assign(task, ctx, false),
      declareEntityVariable: (task, ctx) => this.assignEntityVariable(task, ctx),
      setEntityVariable: (task, ctx) => this.assignEntityVariable(task, ctx),
      if: (task, ctx) => this.taskList(ctx, this.evaluators.predicate(task.predicate, ctx) ? task.then : task.else ?? []),
      template: (task, ctx) => {
        const template = defined(this.templates, task.template, 'template');
        const args = new Map(Object.entries(task.args));
        if (template.parameters.length !== args.size || !template.parameters.every(name => args.has(name))) {
          throw new Error('Invalid arguments for template ' + template.id);
        }
        const scope = new Map(template.parameters.map(name => [name, task.argumentType === 'number'
          ? this.evaluators.number(args.get(name)!, ctx) : this.evaluators.expression(args.get(name)!, ctx)]));
        const targets = task.targets === undefined ? ctx.identity.targets : this.evaluators.targets(task.targets, ctx);
        const identity: ExecutionContext = {
          ...ctx.identity, targets, ...(template.sourceRef && { sourceRef: template.sourceRef }),
          template: {
            id: this.nextId('t'), templateId: template.id,
            ...(ctx.identity.template && { parentId: ctx.identity.template.id }),
            ...(task.sourceRef && { call: task.sourceRef }),
            ...(template.sourceRef && { definition: template.sourceRef }),
          },
        };
        this.taskList({ ...ctx, identity, template: scope, scopeOwners: { ...ctx.scopeOwners, template: identity.actor } }, template.tasks);
      },
      triggerAbility: (task, ctx) => this.invoke(task, 'triggerAbility', ctx),
      insertAbility: (task, ctx) => this.invoke(task, 'insertAbility', ctx, task),
      insertAction: (task, ctx) => this.invoke(task, 'insertAction', ctx, task),
      cancelRequest: (task, ctx) => {
        const id = this.evaluators.expression(task.request, ctx);
        if (typeof id !== 'string') throw new TypeError('Expected request ID');
        const pending = this.scheduler.cancel(id);
        if (pending) this.cancelled(pending, 'explicit', ctx.identity.causeId);
      },
      setRequestPriority: (task, ctx) => {
        const id = this.evaluators.expression(task.request, ctx);
        if (typeof id !== 'string') throw new TypeError('Expected request ID');
        if (!this.scheduler.updatePriority(id, this.evaluators.number(task.priority, ctx))) throw new Error('Request is not pending: ' + id);
      },
      spawn: (task, ctx) => {
        const store = task.saveAs ? this.prepareIdStore(ctx, task.saveAs) : undefined;
        const id = this.spawn(task.definition, ctx.identity.actor, task.team, ctx);
        if (store && task.saveAs) store.set(task.saveAs, id);
      },
      removeEntity: (task, ctx) => this.eachTarget(ctx, task),
      setPhase: (task, ctx) => {
        if (task.phase === this.phase) return;
        const from = this.phase;
        this.phase = task.phase;
        this.emit('phaseChanged', { from, to: task.phase }, ctx);
      },
      setWave: (task, ctx) => {
        if (!Number.isSafeInteger(task.wave) || task.wave < 1) throw new RangeError('Wave must be a positive integer');
        if (task.wave === this.wave) return;
        const from = this.wave;
        this.wave = task.wave;
        this.emit('waveChanged', { from, to: task.wave }, ctx);
      },
    });
  }

  private changeResources(task: TargetedTask & { readonly type: 'resource' }, ctx: RuntimeContext): void {
    const targets = this.evaluators.targets(task.target, ctx);
    if (targets.length === 0) return;
    const delta = this.evaluators.number(task.delta, ctx);
    for (const receipt of this.ledger.changeBatch(targets.map(target => ({ target, resource: task.resource, delta })))) {
      if (receipt.delta !== 0) this.resourceChanged(receipt, 'task', ctx);
    }
  }

  private resourceChanged(change: ResourceReceipt, reason: EventPayloads['resourceChanged']['reason'], ctx: RuntimeContext): void {
    const { target, ...data } = change;
    this.emit('resourceChanged', { ...data, reason }, ctx, { target });
  }

  private prepareIdStore(ctx: RuntimeContext, name: string): Map<string, Scalar> {
    const store = variables('execution', ctx);
    const existing = store.get(name);
    if (existing !== undefined && typeof existing !== 'string') throw new TypeError('Cannot change variable type ' + name);
    return store;
  }

  private assign(task: Extract<Task, { readonly type: 'declare' | 'set' }>, ctx: RuntimeContext, declaration: boolean): void {
    const store = variables(task.scope, ctx);
    const old = store.get(task.name);
    if (declaration === (old !== undefined)) throw new Error('Invalid variable write ' + task.scope + '.' + task.name);
    if (task.scopeTarget !== undefined) this.evaluators.requireScopeTarget(task.scope, task.scopeTarget, ctx);
    const value = task.valueType === 'number' ? this.evaluators.number(task.value, ctx) : this.evaluators.expression(task.value, ctx);
    if (old !== undefined && typeof old !== typeof value) throw new TypeError('Cannot change variable type ' + task.name);
    store.set(task.name, value);
  }

  private assignEntityVariable(task: Extract<Task, { readonly type: 'declareEntityVariable' | 'setEntityVariable' }>,
    ctx: RuntimeContext): void {
    if (!task.name.trim()) throw new Error('Entity variable name must be nonempty');
    const targets = this.evaluators.targets(task.target, ctx);
    if (targets.length === 0) return;
    const declaration = task.type === 'declareEntityVariable';
    const previous = targets.map(id => {
      const old = this.entities.variable(id, task.name);
      if (declaration === (old !== undefined)) throw new Error('Invalid entity variable write ' + id + '.' + task.name);
      return old;
    });
    const value = task.valueType === 'number' ? this.evaluators.number(task.value, ctx) : this.evaluators.expression(task.value, ctx);
    if (previous.some(old => old !== undefined && typeof old !== typeof value)) throw new TypeError('Cannot change variable type ' + task.name);
    for (const id of targets) this.entities.writeVariable(id, task.name, value);
  }
}
