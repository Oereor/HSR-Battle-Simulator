import type {
  EntityId, EntityInstance, ExecutionContext, Expression, Predicate, Resource, Scalar, Scope, Stat, Target, Task,
} from './model.js';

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
  readonly execution?: Map<string, Scalar>;
  readonly template?: Map<string, Scalar>;
  readonly modifier?: { readonly owner: EntityId; readonly source: EntityId; readonly variables: Map<string, Scalar> };
  readonly requestId?: string;
  readonly attackId?: string;
  readonly hitId?: string;
}

export interface RuntimeRead {
  entities(): Iterable<EntityInstance>;
  entity(id: EntityId): EntityInstance;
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

export function variables(scope: Scope, context: RuntimeContext): Map<string, Scalar> {
  const store = scope === 'modifier' ? context.modifier?.variables : context[scope];
  if (!store) throw new Error('Unavailable variable scope ' + scope);
  return store;
}

export class Evaluators {
  constructor(private readonly read: RuntimeRead) {}

  targets(expr: Target, ctx: RuntimeContext, includeInactive = false): EntityId[] {
    const { actor, targets, event } = ctx.identity;
    let ids: readonly (EntityId | undefined)[];
    switch (expr.kind) {
      case 'self': ids = [actor]; break;
      case 'selected': ids = targets; break;
      case 'modifierOwner': ids = [ctx.modifier?.owner]; break;
      case 'modifierSource': ids = [ctx.modifier?.source]; break;
      case 'eventActor': ids = [event?.actor]; break;
      case 'eventTarget': ids = [event?.target]; break;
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
      case 'random': {
        const pool = this.targets(expr.from, ctx, includeInactive);
        return pool.length ? [pool[Math.floor(this.read.random() * pool.length)]!] : [];
      }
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

  expression(expr: Expression, ctx: RuntimeContext): Scalar {
    switch (expr.kind) {
      case 'literal': return typeof expr.value === 'number' ? finite(expr.value, 'Literal') : expr.value;
      case 'var': {
        const result = variables(expr.scope, ctx).get(expr.name);
        if (result === undefined) throw new Error('Undeclared variable ' + expr.scope + '.' + expr.name);
        return result;
      }
      case 'stat': return this.read.stat(this.single(expr.target, ctx), expr.stat);
      case 'resource': return this.read.resource(this.single(expr.target, ctx), expr.resource);
      case 'count': return this.targets(expr.target, ctx).length;
      case 'random': return this.read.random();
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
        }
      }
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
        const left = this.expression(expr.left, ctx);
        const right = this.expression(expr.right, ctx);
        if (expr.op === 'eq') return left === right;
        const a = numeric(left);
        const b = numeric(right);
        switch (expr.op) {
          case 'lt': return a < b;
          case 'lte': return a <= b;
          case 'gt': return a > b;
          case 'gte': return a >= b;
        }
      }
    }
  }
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
    const handler = this.handlers[task.type] as ((task: Task, context: RuntimeContext) => void) | undefined;
    if (!handler) throw new Error('Unknown task type ' + task.type);
    handler(task, context);
  }
}
