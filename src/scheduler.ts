export type RequestKind = 'natural' | 'insertAction' | 'insertAbility';
export type SettlementWindow =
  | 'idle'
  | 'battleStart'
  | 'turnStart'
  | 'beforeSkill'
  | 'prepareAction'
  | 'actionStarted'
  | 'skill'
  | 'ability'
  | 'attack'
  | 'hit'
  | 'cleanup'
  | 'callback'
  | 'executing';

interface SchedulableRequest {
  readonly id: string;
  readonly kind: RequestKind;
  readonly priority?: number;
}

export interface ScheduledRequest<T> {
  readonly request: Readonly<T>;
  readonly id: string;
  readonly kind: Exclude<RequestKind, 'natural'>;
  readonly priority: number;
  readonly sequence: number;
}

export interface SchedulerStrategy<T> {
  /** Whether the request can be considered at this time. A false result retains it. */
  readonly eligible?: (candidate: ScheduledRequest<T>, window: SettlementWindow) => boolean;
  /** Whether this window permits the candidate to interrupt the current execution. */
  readonly canPreempt?: (candidate: ScheduledRequest<T>, window: SettlementWindow) => boolean;
  /** Effective priority within the candidate's kind, evaluated at selection time. */
  readonly priority?: (candidate: ScheduledRequest<T>, window: SettlementWindow) => number;
  /** A retained request blocks natural time by default. */
  readonly blocksAdvance?: (candidate: ScheduledRequest<T>) => boolean;
}

interface QueueEntry<T> {
  readonly request: T;
  readonly id: string;
  readonly kind: Exclude<RequestKind, 'natural'>;
  priority: number;
  readonly sequence: number;
}

interface NaturalCandidate {
  readonly id: string;
  readonly remaining: number;
  readonly speed: number;
}

interface NaturalSelection {
  readonly id: string;
  readonly elapsed: number;
}

function requirePriority(value: number): number {
  if (!Number.isFinite(value)) throw new RangeError('Request priority must be finite');
  return value;
}

function allowsInsert(window: SettlementWindow): boolean {
  return window === 'idle' || window === 'beforeSkill';
}

function rank(kind: Exclude<RequestKind, 'natural'>): number {
  return kind === 'insertAbility' ? 1 : 0;
}

/** Retain paused distance and collapse only sub-precision subtraction residue after travel. */
export function distanceAfterElapsed(remaining: number, gauge: number, speed: number, elapsed: number): number {
  if (remaining === 0 || (speed > 0 && remaining / speed === elapsed)) return 0;
  if (elapsed === 0 || speed === 0) return remaining;
  const travel = elapsed * speed;
  const residual = remaining - travel;
  const precision = Math.max(gauge, remaining, travel) * (8 * Number.EPSILON);
  return travel > 0 && residual <= precision ? 0 : Math.max(0, residual);
}

export class BattleEventScheduler<T extends SchedulableRequest> {
  private readonly entries = new Map<string, QueueEntry<T>>();
  private readonly strategy: SchedulerStrategy<T>;
  private sequence = 0;
  private reading = false;

  constructor(strategy: SchedulerStrategy<T> = {}) {
    this.strategy = { ...strategy };
  }

  enqueue(request: T, priority = request.priority ?? 0): void {
    this.assertMutable();
    const { id, kind } = request;
    if (kind !== 'insertAbility' && kind !== 'insertAction') {
      throw new RangeError(`Cannot enqueue request kind ${kind}: ${id}`);
    }
    if (this.entries.has(id)) throw new RangeError(`Duplicate pending request: ${id}`);
    requirePriority(priority);
    if (this.sequence === Number.MAX_SAFE_INTEGER) throw new RangeError('Request sequence exhausted');
    this.entries.set(id, { request, id, kind, priority, sequence: this.sequence++ });
  }

  updatePriority(id: string, priority: number): boolean {
    this.assertMutable();
    requirePriority(priority);
    const entry = this.entries.get(id);
    if (!entry) return false;
    entry.priority = priority;
    return true;
  }

  cancel(id: string): T | undefined {
    this.assertMutable();
    const entry = this.entries.get(id);
    if (!entry) return undefined;
    this.entries.delete(id);
    return this.request(entry);
  }

  peek(window: SettlementWindow): T | undefined {
    const selected = this.select(window);
    return selected && this.request(selected);
  }

  take(window: SettlementWindow): T | undefined {
    this.assertMutable();
    const selected = this.select(window);
    if (!selected) return undefined;
    this.entries.delete(selected.id);
    return this.request(selected);
  }

  pending(): readonly T[] {
    return this.ordered().map(entry => this.request(entry));
  }

  scheduled(): readonly ScheduledRequest<T>[] {
    return this.ordered().map(entry => this.candidate(entry));
  }

  canAdvance(window: SettlementWindow): boolean {
    if (window !== 'idle') return false;
    const policy = this.strategy.blocksAdvance;
    if (!policy) return this.entries.size === 0;
    return this.read(() => {
      for (const entry of this.entries.values()) {
        if (policy(this.candidate(entry))) return false;
      }
      return true;
    });
  }

  private ordered(): QueueEntry<T>[] {
    return [...this.entries.values()].sort((a, b) => rank(b.kind) - rank(a.kind)
      || b.priority - a.priority || a.sequence - b.sequence);
  }

  private request(entry: QueueEntry<T>): T {
    const { request, id, kind, priority } = entry;
    // Preserve object identity for legacy zero-priority requests and for
    // requests whose caller-owned metadata still matches the queue entry.
    const reportedPriority = request.priority === undefined && priority === 0 ? undefined : priority;
    if (request.id === id && request.kind === kind && request.priority === reportedPriority) return request;
    return { ...request, id, kind, ...(reportedPriority === undefined ? {} : { priority: reportedPriority }) };
  }

  private candidate(entry: QueueEntry<T>): ScheduledRequest<T> {
    const { id, kind, priority, sequence } = entry;
    const request = Object.freeze(structuredClone(this.request(entry)));
    return Object.freeze({ request, id, kind, priority, sequence });
  }

  private select(window: SettlementWindow): QueueEntry<T> | undefined {
    const { eligible, canPreempt, priority } = this.strategy;
    const open = allowsInsert(window);
    if (!open && !canPreempt) return undefined;
    return this.read(() => {
      let selected: QueueEntry<T> | undefined;
      let selectedPriority = 0;
      for (const entry of this.entries.values()) {
        const view = eligible || canPreempt || priority ? this.candidate(entry) : undefined;
        if (!(canPreempt ? canPreempt(view!, window) : open)) continue;
        if (eligible && !eligible(view!, window)) continue;
        const effective = priority ? requirePriority(priority(view!, window)) : entry.priority;
        if (selected === undefined || rank(entry.kind) > rank(selected.kind)
          || (entry.kind === selected.kind && effective > selectedPriority)) {
          selected = entry;
          selectedPriority = effective;
        }
      }
      return selected;
    });
  }

  private assertMutable(): void {
    if (this.reading) throw new Error('Scheduler strategy cannot reenter selection or mutate the queue');
  }

  private read<R>(fn: () => R): R {
    this.assertMutable();
    this.reading = true;
    try {
      return fn();
    } finally {
      this.reading = false;
    }
  }

  nextNatural(candidates: readonly NaturalCandidate[]): NaturalSelection | undefined {
    let next: NaturalSelection | undefined;
    // Candidates arrive in spawn order. Preserve it on exact ties.
    for (const { id, remaining, speed } of candidates) {
      if (!Number.isFinite(remaining) || remaining < 0 || !Number.isFinite(speed) || speed < 0) {
        throw new RangeError(`Invalid natural action progress or speed for entity ${id}`);
      }
      if (remaining > 0 && speed === 0) continue;
      const elapsed = remaining === 0 ? 0 : remaining / speed;
      if (!Number.isFinite(elapsed) || (remaining > 0 && elapsed === 0)) {
        throw new RangeError(`Natural action time is outside the numeric range for entity ${id}`);
      }
      if (next === undefined || elapsed < next.elapsed) next = { id, elapsed };
    }
    return next;
  }
}
