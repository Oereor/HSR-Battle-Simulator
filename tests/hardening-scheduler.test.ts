import { describe, expect, it } from 'vitest';
import { BattleEventScheduler, type RequestKind } from '../src/scheduler.js';

type InsertKind = Exclude<RequestKind, 'natural'>;

interface TestRequest {
  id: string;
  kind: InsertKind;
  priority: number;
}

const windows = ['idle', 'beforeSkill', 'prepareAction', 'turnStart', 'skill', 'hit', 'callback', 'cleanup'] as const;
type CheckWindow = typeof windows[number];

type Command =
  | { type: 'add'; id: string; kind: InsertKind; priority: number }
  | { type: 'update'; id: string; priority: number }
  | { type: 'wait'; id: string }
  | { type: 'cancel'; id: string }
  | { type: 'peek' | 'take'; window: CheckWindow };

/** Independent seeded generator using a Park–Miller recurrence. */
function randomInteger(seed: number): (limit: number) => number {
  let state = seed;
  return limit => {
    state = (state * 48271) % 2147483647;
    return state % limit;
  };
}

function commands(seed: number, count: number): Command[] {
  const integer = randomInteger(seed);
  return Array.from({ length: count }, () => {
    const id = String(integer(12));
    const priority = integer(7) - 3;
    const window = windows[integer(windows.length)]!;
    switch (integer(7)) {
      case 0: return { type: 'peek', window };
      case 1: return { type: 'take', window };
      case 2: return { type: 'update', id, priority };
      case 3: return { type: 'wait', id };
      case 4: return { type: 'cancel', id };
      case 5: return { type: 'add', id, kind: 'insertAction', priority };
      default: return { type: 'add', id, kind: 'insertAbility', priority };
    }
  });
}

function matchesModel(sequence: readonly Command[]): void {
  const waiting = new Set<string>();
  const pending: TestRequest[] = [];
  const scheduler = new BattleEventScheduler<TestRequest>({
    eligible: candidate => !waiting.has(candidate.id),
    canPreempt: (candidate, window) => (
      ['idle', 'beforeSkill', 'prepareAction'].includes(window) ||
      (window === 'hit' && candidate.kind === 'insertAbility' && candidate.priority >= 2)
    ),
    priority: ({ id, priority }, window) => priority + (window === 'prepareAction' && id === '0' ? 4 : 0),
    blocksAdvance: candidate => !waiting.has(candidate.id),
  });

  // The reference list retains insertion order. Pick a category, then the
  // highest admissible priority, then the first index with that priority.
  function expectedRequest(window: CheckWindow): TestRequest | undefined {
    let ready = pending.filter(entry => !waiting.has(entry.id));
    switch (window) {
      case 'idle':
      case 'beforeSkill':
      case 'prepareAction': break;
      case 'hit': ready = ready.filter(entry => entry.kind === 'insertAbility' && entry.priority > 1); break;
      default: return undefined;
    }
    const abilities = ready.filter(entry => entry.kind === 'insertAbility');
    const eligible = abilities.length ? abilities : ready;
    const scores = eligible.map(({ id, priority }) => window === 'prepareAction' && id === '0' ? priority + 4 : priority);
    return eligible[scores.indexOf(Math.max(...scores))];
  }

  for (const command of sequence) {
    switch (command.type) {
      case 'add': {
        const entry = { id: command.id, kind: command.kind, priority: command.priority };
        if (pending.some(x => x.id === entry.id)) {
          expect(() => scheduler.enqueue(entry)).toThrow(/Duplicate pending request/);
        } else {
          pending.push({ ...entry });
          scheduler.enqueue(entry);
        }
        break;
      }
      case 'peek':
      case 'take': {
        const expected = expectedRequest(command.window);
        const chosen = scheduler[command.type](command.window);
        expect(chosen?.id).toBe(expected?.id);
        if (command.type === 'take' && expected) pending.splice(pending.indexOf(expected), 1);
        break;
      }
      case 'update': {
        const expected = pending.find(x => x.id === command.id);
        expect(scheduler.updatePriority(command.id, command.priority)).toBe(expected !== undefined);
        if (expected) expected.priority = command.priority;
        break;
      }
      case 'wait':
        if (waiting.has(command.id)) waiting.delete(command.id);
        else waiting.add(command.id);
        break;
      case 'cancel': {
        const at = pending.findIndex(entry => entry.id === command.id);
        const cancelled = scheduler.cancel(command.id);
        expect(cancelled?.id).toBe(at === -1 ? undefined : pending.splice(at, 1)[0]?.id);
        break;
      }
    }
    expect(scheduler.scheduled().map(x => [x.id, x.kind, x.priority]).sort())
      .toEqual(pending.map(x => [x.id, x.kind, x.priority]).sort());
    expect(scheduler.canAdvance('idle')).toBe(pending.every(entry => waiting.has(entry.id)));
    expect(scheduler.canAdvance('attack')).toBe(false);
  }
}

/** Remove chunks while the model failure persists, down to single commands. */
function minimizeFailure<T>(input: readonly T[], fails: (trace: readonly T[]) => boolean): readonly T[] {
  let remaining = input;
  let chunk = Math.floor(input.length / 2);
  while (chunk > 0) {
    let reduced = false;
    for (let index = 0; index < remaining.length; index += chunk) {
      const attempt = [...remaining.slice(0, index), ...remaining.slice(index + chunk)];
      if (!fails(attempt)) continue;
      remaining = attempt;
      reduced = true;
      break;
    }
    if (!reduced) chunk = Math.floor(chunk / 2);
  }
  return remaining;
}

describe('hardening scheduler contracts', () => {
  it('sorts each kind by mutable priority, breaking priority ties by original enqueue order', () => {
    const scheduler = new BattleEventScheduler<TestRequest>();
    scheduler.enqueue({ id: 'first', kind: 'insertAbility', priority: -1 });
    scheduler.enqueue({ id: 'later', kind: 'insertAbility', priority: 2 });
    scheduler.enqueue({ id: 'action', kind: 'insertAction', priority: 500 });

    expect(scheduler.peek('idle')?.id).toBe('later');
    expect(scheduler.updatePriority('first', 2)).toBe(true);
    expect(scheduler.updatePriority('missing', 10)).toBe(false);
    expect(() => scheduler.updatePriority('first', Infinity)).toThrow(RangeError);
    expect(scheduler.scheduled().map(({ id, sequence, priority }) => [id, sequence, priority]))
      .toEqual([['first', 0, 2], ['later', 1, 2], ['action', 2, 500]]);
    expect(scheduler.take('prepareAction')).toBeUndefined();
    expect(scheduler.take('beforeSkill')?.id).toBe('first');
    expect(scheduler.take('idle')?.id).toBe('later');
    expect(scheduler.take('idle')?.id).toBe('action');
    expect(scheduler.updatePriority('first', 20)).toBe(false);
  });

  it('distinguishes waiting from eligible requests and permits preemption only at configured stages', () => {
    let ready = false;
    const scheduler = new BattleEventScheduler<TestRequest>({
      eligible: ({ id }) => id !== 'blocked' || ready,
      canPreempt: ({ kind }, window) => window === 'idle' || (window === 'hit' && kind === 'insertAbility'),
      blocksAdvance: ({ id }) => id !== 'blocked' || ready,
    });
    scheduler.enqueue({ id: 'blocked', kind: 'insertAbility', priority: 3 });
    scheduler.enqueue({ id: 'now', kind: 'insertAction', priority: 1 });

    expect(scheduler.take('hit')).toBeUndefined();
    expect(scheduler.take('idle')?.id).toBe('now');
    expect(scheduler.canAdvance('idle')).toBe(true);
    expect(scheduler.canAdvance('hit')).toBe(false);
    expect(scheduler.pending().map(entry => entry.id)).toEqual(['blocked']);

    ready = true;
    expect(scheduler.take('skill')).toBeUndefined();
    expect(scheduler.take('hit')?.id).toBe('blocked');
  });

  it('keeps order and identity stable after the caller rewrites its queue inputs', () => {
    const scheduler = new BattleEventScheduler<TestRequest>();
    const request: TestRequest = { id: 'original', kind: 'insertAbility', priority: 7 };
    scheduler.enqueue(request);
    scheduler.enqueue({ id: 'other', kind: 'insertAbility', priority: 6 });

    request.id = 'other';
    request.kind = 'insertAction';
    request.priority = -9;

    expect(scheduler.scheduled().map(({ id, kind, priority }) => [id, kind, priority]))
      .toEqual([['original', 'insertAbility', 7], ['other', 'insertAbility', 6]]);
    expect(scheduler.take('idle')).toMatchObject({ id: 'original', kind: 'insertAbility', priority: 7 });
    expect(scheduler.cancel('other')).toMatchObject({ id: 'other' });
    expect(scheduler.canAdvance('idle')).toBe(true);
  });

  it('retains all queue entries if a selection policy returns an invalid priority or tries to modify the queue', () => {
    let reenter = false;
    const scheduler = new BattleEventScheduler<TestRequest>({
      priority: ({ id }) => {
        if (reenter) scheduler.cancel(id);
        return NaN;
      },
    });
    const first = { id: 'a', kind: 'insertAbility', priority: 0 } as const;
    scheduler.enqueue(first);
    expect(() => scheduler.take('idle')).toThrow(RangeError);
    expect(scheduler.pending()).toEqual([first]);
    reenter = true;
    expect(() => scheduler.take('idle')).toThrow(/cannot reenter/);
    expect(scheduler.pending()).toEqual([first]);
    expect(scheduler.cancel('a')).toBe(first);
  });

  it('matches the independent queue model on 24 seeds and 150 commands per seed', () => {
    for (let seed = 1; seed <= 24; seed++) {
      const sequence = commands(seed, 150);
      try {
        matchesModel(sequence);
      } catch (error) {
        const minimum = minimizeFailure(sequence, trace => {
          try {
            matchesModel(trace);
            return false;
          } catch {
            return true;
          }
        });
        throw new Error(`Scheduler model mismatch (seed ${seed}, ${minimum.length} commands)\n${JSON.stringify(minimum)}`, { cause: error });
      }
    }
  });

  it('selects natural timing by an independent rational distance oracle over varied distances and speeds', () => {
    const scheduler = new BattleEventScheduler<TestRequest>();
    const integer = randomInteger(731);
    for (let trial = 0; trial < 400; trial++) {
      const candidates = Array.from({ length: integer(8) + 1 }, (_, i) => ({
        id: String(i), remaining: integer(1024), speed: integer(32),
      }));
      const ready = candidates.find(candidate => candidate.remaining === 0);
      const moving = candidates.filter(candidate => candidate.speed > 0);
      const expected = ready ?? moving.find(a => moving.every(b => a.remaining * b.speed <= b.remaining * a.speed));
      const selected = scheduler.nextNatural(candidates);
      if (!expected) {
        expect(selected).toBeUndefined();
        continue;
      }
      expect(selected).toEqual({ id: expected.id, elapsed: expected.remaining === 0 ? 0 : expected.remaining / expected.speed });
      for (const candidate of moving) {
        expect(candidate.remaining - selected!.elapsed * candidate.speed).toBeGreaterThanOrEqual(-1e-10);
      }
    }
  });

  it('re-evaluates speed against the retained distance without resetting either entity', () => {
    const scheduler = new BattleEventScheduler<TestRequest>();
    const start = [
      { id: 'a', remaining: 20, speed: 5 },
      { id: 'b', remaining: 30, speed: 5 },
    ];
    expect(scheduler.nextNatural(start)).toEqual({ id: 'a', elapsed: 4 });
    const afterTwo = [
      { id: 'a', remaining: 10, speed: 1 },
      { id: 'b', remaining: 20, speed: 10 },
    ];
    expect(scheduler.nextNatural(afterTwo)).toEqual({ id: 'b', elapsed: 2 });
    expect(scheduler.nextNatural([{ ...afterTwo[0]!, remaining: 8 }, { ...afterTwo[1]!, remaining: 0 }]))
      .toEqual({ id: 'b', elapsed: 0 });
  });
});
