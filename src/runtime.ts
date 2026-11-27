import type {
  EntityId, EntityInstance, EntityValueField, ExecutionContext, Expression, Predicate, Resource, Scalar, Scope, Stat, Target, Task,
} from './model.js';
import type { ExtensionCall, ExtensionHandler, RuntimeExtensions } from './extensions.js';
import type { AbilityFrame } from './execution.js';
import type { SettlementWindow } from './scheduler.js';

export interface RandomSource { next(): number }

/** Mulberry32, with one 32-bit state and a reproducible [0, 1) output. */
export class SeededRandom implements RandomSource {
  private state: number;

  constructor(seed: number) {
    if (!Number.isSafeInteger(seed)) throw new RangeError('Seed must be a safe integer');
    this.state = seed >>> 0;
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let bits = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    bits ^= bits + Math.imul(bits ^ (bits >>> 7), 61 | bits);
    return ((bits ^ (bits >>> 14)) >>> 0) / 0x100000000;
  }
}

export interface Diagnostic {
  readonly code: 'budget' | 'execution' | 'input' | 'observer';
  readonly message: string;
  readonly time: number;
  readonly operation: number;
  readonly requestId?: string;
  readonly context?: ExecutionContext;
}

export class BattleError extends Error {
  constructor(readonly diagnostic: Diagnostic, options?: ErrorOptions) {
    super(diagnostic.message, options);
    this.name = 'BattleError';
  }
}

export interface RuntimeContext {
  readonly identity: ExecutionContext;
  readonly window?: SettlementWindow;
  readonly activeAbility?: AbilityFrame;
  readonly execution?: Map<string, Scalar>;
  readonly template?: Map<string, Scalar>;
  readonly callback?: Map<string, Scalar>;
  readonly parameter?: Map<string, Scalar>;
  readonly scopeOwners?: Readonly<Partial<Record<Exclude<Scope, 'modifier'>, EntityId>>>;
  readonly modifier?: { readonly id: string; readonly owner: EntityId; readonly source: EntityId; readonly variables: Map<string, Scalar> };
  readonly requestId?: string;
  readonly attackId?: string;
  readonly hitId?: string;
}

export interface RuntimeRead {
  entities(): Iterable<EntityInstance>;
  entity(id: EntityId): EntityInstance;
  entityVariable(id: EntityId, name: string): Scalar | undefined;
  stat(id: EntityId, stat: Stat): number;
  resource(id: EntityId, resource: Resource): number;
  modifier(id: EntityId, definition: string): boolean;
  phase(): string;
  random(): number;
}

export function finite(value: number, label: string): number {
  if (!Number.isFinite(value)) throw new RangeError(label + ' must be finite');
  return value === 0 ? 0 : value;
}

export function numeric(value: Scalar): number {
  if (typeof value !== 'number') throw new TypeError('Expected numeric expression');
  return finite(value, 'Expression result');
}

function entityValue(entity: EntityInstance, field: EntityValueField): number {
  let value: number | undefined;
  switch (field) {
    case 'hp': value = entity.health?.hp; break;
    case 'maxHp': value = entity.health?.max; break;
    case 'toughness': value = entity.toughness?.value; break;
    case 'maxToughness': value = entity.toughness?.max; break;
    case 'shield': value = entity.health?.shield; break;
    default: return unsupported('entity value field', field);
  }
  if (value === undefined) throw new Error('Entity ' + entity.id + ' has no ' + field + ' value');
  return finite(value, field);
}

export function variables(scope: Scope, context: RuntimeContext): Map<string, Scalar> {
  const store = scope === 'modifier' ? context.modifier?.variables : context[scope];
  if (!store) throw new Error('Unavailable variable scope ' + scope);
  return store;
}

export class Evaluators {
  constructor(private readonly read: RuntimeRead, private readonly extensions: RuntimeExtensions = {}) {}

  targets(expr: Target, ctx: RuntimeContext, includeInactive = false): EntityId[] {
    const { actor, targets, event } = ctx.identity;
    let ids: readonly (EntityId | undefined)[];
    switch (expr.kind) {
      case 'self': ids = [actor]; break;
      case 'selected': ids = targets; break;
      case 'primary': ids = [targets[0]]; break;
      case 'modifierOwner': ids = [ctx.modifier?.owner]; break;
      case 'modifierSource': ids = [ctx.modifier?.source]; break;
      case 'eventActor': ids = [event?.actor]; break;
      case 'attacker': ids = [ctx.identity.attacker]; break;
      case 'eventAttacker': ids = [event?.attacker]; break;
      case 'eventTarget': ids = [event?.target]; break;
      case 'eventTargets': ids = event?.targets ?? (event?.target ? [event.target] : []); break;
      case 'hitTarget': ids = [ctx.identity.hitTarget]; break;
      case 'entity': ids = [expr.id]; break;
      case 'allies':
      case 'enemies': {
        const team = this.read.entity(actor).team;
        ids = [...this.read.entities()]
          .filter(entity => (entity.team === team) === (expr.kind === 'allies'))
          .filter(entity => entity.id !== actor || expr.includeSelf === true)
          .map(entity => entity.id);
        break;
      }
      case 'extension': {
        const result = this.evaluateExtension(this.extensions.targets, expr, ctx);
        if (!Array.isArray(result) || !result.every(id => typeof id === 'string')) throw new TypeError('Target extension must return entity IDs');
        ids = result;
        break;
      }
      case 'union': ids = expr.from.flatMap(target => this.targets(target, ctx, includeInactive)); break;
      case 'filter': return this.targets(expr.from, ctx, includeInactive).filter(id =>
        (expr.entityKind === undefined || this.read.entity(id).kind === expr.entityKind) &&
        (expr.modifier === undefined || this.read.modifier(id, expr.modifier)) &&
        (expr.stat === undefined || this.read.stat(id, expr.stat.key) >= finite(expr.stat.minimum, 'Stat filter')),
      );
      case 'order': {
        const order = expr.descending ? -1 : 1;
        return this.targets(expr.from, ctx, includeInactive).map(id => ({ id, value: this.read.stat(id, expr.stat) }))
          .sort((a, b) => (a.value - b.value) * order).map(item => item.id);
      }
      case 'limit':
        if (!Number.isSafeInteger(expr.count) || expr.count < 0) throw new RangeError('Target limit must be a nonnegative integer');
        return this.targets(expr.from, ctx, includeInactive).slice(0, expr.count);
      case 'adjacent': {
        const distance = expr.distance ?? 1;
        if (!Number.isSafeInteger(distance) || distance < 0) throw new RangeError('Target distance must be a nonnegative integer');
        const origins = this.targets(expr.to, ctx, includeInactive);
        const entities = [...this.read.entities()].filter(entity => !entity.removed);
        ids = origins.flatMap(id => {
          const line = entities.filter(entity => entity.team === this.read.entity(id).team)
            .map((entity, index) => ({ entity, order: entity.position ?? index }))
            .sort((a, b) => a.order - b.order).map(({ entity }) => entity);
          const index = line.findIndex(entity => entity.id === id);
          return index < 0 ? [] : line.slice(Math.max(0, index - distance), index + distance + 1)
            .filter(entity => entity.id !== id).map(entity => entity.id);
        });
        break;
      }
      case 'random': {
        const pool = this.targets(expr.from, ctx, includeInactive);
        return pool.length ? [pool[Math.floor(this.read.random() * pool.length)]!] : [];
      }
      default: return unsupported('target', expr);
    }
    const eligible = new Set([...this.read.entities()]
      .filter(entity => includeInactive || (entity.alive && !entity.removed))
      .map(entity => entity.id));
    return [...new Set(ids.filter((id): id is string => id !== undefined && eligible.has(id)))];
  }

  single(expr: Target, ctx: RuntimeContext, includeInactive = false): EntityId {
    const matches = this.targets(expr, ctx, includeInactive);
    if (matches.length !== 1) throw new Error('Expected exactly one target, got ' + matches.length);
    return matches[0]!;
  }

  requireScopeTarget(scope: Scope, target: Target, ctx: RuntimeContext): void {
    const entity = this.single(target, ctx);
    const owner = scope === 'modifier' ? ctx.modifier?.owner : ctx.scopeOwners?.[scope];
    if (entity !== owner) throw new Error('Variable target does not match ' + scope + ' scope owner');
  }

  expression(expr: Expression, ctx: RuntimeContext): Scalar {
    switch (expr.kind) {
      case 'literal': return scalar(expr.value, 'Literal');
      case 'extension': return scalar(this.evaluateExtension(this.extensions.expressions, expr, ctx), 'Expression extension');
      case 'eventValue': {
        const event = ctx.identity.event;
        if (!event || event.type !== expr.event) throw new Error('Expected event ' + expr.event + ' in scope');
        let value: unknown = event.data;
        for (const part of expr.field.split('.')) {
          if (typeof value !== 'object' || value === null || !Object.hasOwn(value, part)) {
            throw new Error('Unavailable event field ' + expr.field);
          }
          value = Reflect.get(value, part);
        }
        return scalar(value, 'Event field ' + expr.field);
      }
      case 'var': {
        const result = variables(expr.scope, ctx).get(expr.name);
        if (result === undefined) throw new Error('Undeclared variable ' + expr.scope + '.' + expr.name);
        if (expr.scopeTarget !== undefined) this.requireScopeTarget(expr.scope, expr.scopeTarget, ctx);
        return result;
      }
      case 'entityVariable': {
        const id = this.single(expr.target, ctx);
        const result = this.read.entityVariable(id, expr.name);
        if (result === undefined) throw new Error('Undeclared entity variable ' + id + '.' + expr.name);
        return result;
      }
      case 'stat': return this.read.stat(this.single(expr.target, ctx), expr.stat);
      case 'entityValue': return entityValue(this.read.entity(this.single(expr.target, ctx)), expr.field);
      case 'resource': return this.read.resource(this.single(expr.target, ctx), expr.resource);
      case 'count': return this.targets(expr.target, ctx).length;
      case 'random': return this.read.random();
      case 'negate': return finite(-this.number(expr.value, ctx), 'Negation');
      case 'binary': {
        const a = numeric(this.expression(expr.left, ctx));
        const b = numeric(this.expression(expr.right, ctx));
        switch (expr.op) {
          case '+': return finite(a + b, 'Addition');
          case '-': return finite(a - b, 'Subtraction');
          case '*': return finite(a * b, 'Multiplication');
          case '/': return finite(a / b, 'Division');
          case 'min': return Math.min(a, b);
          case 'max': return Math.max(a, b);
          default: return unsupported('arithmetic operator', expr.op);
        }
      }
      default: return unsupported('expression', expr);
    }
  }

  number(expr: Expression, ctx: RuntimeContext): number {
    return numeric(this.expression(expr, ctx));
  }

  predicate(expr: Predicate, ctx: RuntimeContext): boolean {
    switch (expr.kind) {
      case 'hasTarget': return this.targets(expr.target, ctx).length > 0;
      case 'hasModifier': return this.targets(expr.target, ctx).some(id => this.read.modifier(id, expr.modifier));
      case 'phase': return this.read.phase() === expr.phase;
      case 'extension': {
        const result = this.evaluateExtension(this.extensions.predicates, expr, ctx);
        if (typeof result !== 'boolean') throw new TypeError('Predicate extension must return a boolean');
        return result;
      }
      case 'eventType': return ctx.identity.event?.type === expr.event;
      case 'event': {
        const event = ctx.identity.event;
        return event !== undefined && Object.entries(expr.ids)
          .every(([key, value]) => event[key as keyof typeof expr.ids] === value);
      }
      case 'isEventActor': return this.targets(expr.target, ctx, true).some(id => id === ctx.identity.event?.actor);
      case 'isEventTarget': return this.targets(expr.target, ctx, true).some(id => id === ctx.identity.event?.target);
      case 'all': return expr.predicates.every(p => this.predicate(p, ctx));
      case 'any': return expr.predicates.some(p => this.predicate(p, ctx));
      case 'not': return !this.predicate(expr.predicate, ctx);
      case 'compare': {
        const left = expr.valueType === 'number' ? this.number(expr.left, ctx) : this.expression(expr.left, ctx);
        const right = expr.valueType === 'number' ? this.number(expr.right, ctx) : this.expression(expr.right, ctx);
        if (expr.op === 'eq') return left === right;
        if (expr.op === 'ne') return left !== right;
        const a = numeric(left);
        const b = numeric(right);
        switch (expr.op) {
          case 'lt': return a < b;
          case 'lte': return a <= b;
          case 'gt': return a > b;
          case 'gte': return a >= b;
          default: return unsupported('comparison operator', expr.op);
        }
      }
      default: return unsupported('predicate', expr);
    }
  }
  extensionTasks(call: ExtensionCall, ctx: RuntimeContext): readonly Task[] {
    const tasks = this.evaluateExtension(this.extensions.tasks, call, ctx);
    if (!Array.isArray(tasks)) throw new TypeError('Task extension must return a task array');
    return structuredClone(tasks);
  }

  private evaluateExtension<T>(group: Readonly<Record<string, ExtensionHandler<T>>> | undefined,
    call: ExtensionCall, ctx: RuntimeContext): T {
    const handler = group && Object.hasOwn(group, call.name) ? group[call.name] : undefined;
    if (!handler) throw new Error('Unsupported runtime extension ' + call.name);
    const args = Object.freeze(Object.fromEntries(Object.entries(call.arguments ?? {})
      .map(([key, expression]) => [key, this.expression(expression, ctx)])));
    return handler(args, {
      context: structuredClone(ctx.identity),
      entities: () => structuredClone([...this.read.entities()]),
      stat: (id, stat) => this.read.stat(id, stat),
      resource: (id, resource) => this.read.resource(id, resource),
    });
  }

}

export function scalar(value: unknown, label: string): Scalar {
  if (typeof value === 'number') return finite(value, label);
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  throw new TypeError(label + ' must be a scalar');
}

function unsupported(label: string, value: unknown): never {
  const detail = typeof value === 'object' && value !== null ? Reflect.get(value, 'kind') : value;
  throw new TypeError('Unsupported ' + label + ' ' + String(detail));
}

type TaskType = Task['type'];
type TaskOf<K extends TaskType> = Task extends infer T
  ? T extends { readonly type: TaskType }
    ? K extends T['type'] ? Omit<T, 'type'> & { readonly type: K } : never
    : never
  : never;
export type TaskHandlers = { [K in TaskType]: (task: TaskOf<K>, context: RuntimeContext) => void };

export class TaskRegistry {
  constructor(private readonly handlers: TaskHandlers) {}

  execute(task: Task, context: RuntimeContext): void {
    // The lookup key is the same discriminant carried by the task.
    if (!Object.hasOwn(this.handlers, task.type)) throw new Error('Unsupported task type ' + task.type);
    const handler = this.handlers[task.type] as ((task: Task, context: RuntimeContext) => void) | undefined;
    if (!handler) throw new Error('Unknown task type ' + task.type);
    handler(task, context);
  }
}
