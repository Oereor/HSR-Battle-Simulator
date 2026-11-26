import { describe, expect, it } from 'vitest';
import { BattleEventScheduler, type RequestKind } from '../src/scheduler.js';

interface TestRequest {
  readonly id: string;
  readonly kind: RequestKind;
}

describe('BattleEventScheduler', () => {
  it('takes abilities before actions and keeps FIFO within each priority', () => {
    const scheduler = new BattleEventScheduler<TestRequest>();
    scheduler.enqueue({ id: 'action-1', kind: 'insertAction' });
    scheduler.enqueue({ id: 'ability-1', kind: 'insertAbility' });
    scheduler.enqueue({ id: 'action-2', kind: 'insertAction' });
    scheduler.enqueue({ id: 'ability-2', kind: 'insertAbility' });

    expect(scheduler.pending().map(({ id }) => id)).toEqual(['ability-1', 'ability-2', 'action-1', 'action-2']);
    expect(scheduler.peek('beforeSkill')?.id).toBe('ability-1');
    expect(scheduler.take('beforeSkill')?.id).toBe('ability-1');
    expect(scheduler.take('idle')?.id).toBe('ability-2');
    expect(scheduler.take('idle')?.id).toBe('action-1');
    expect(scheduler.take('idle')?.id).toBe('action-2');
    expect(scheduler.take('idle')).toBeUndefined();
  });

  it('gates time advance by window and blocks inserts during execution', () => {
    const scheduler = new BattleEventScheduler<TestRequest>();
    expect(scheduler.canAdvance('idle')).toBe(true);
    expect(scheduler.canAdvance('beforeSkill')).toBe(false);
    expect(scheduler.canAdvance('executing')).toBe(false);

    const ability = { id: 'ability', kind: 'insertAbility' } as const;
    scheduler.enqueue(ability);
    expect(scheduler.canAdvance('idle')).toBe(false);
    expect(scheduler.peek('executing')).toBeUndefined();
    expect(scheduler.take('executing')).toBeUndefined();
    expect(scheduler.take('beforeSkill')).toBe(ability);
    expect(scheduler.canAdvance('idle')).toBe(true);
  });

  it('cancels a pending insert once and preserves the order of other requests', () => {
    const scheduler = new BattleEventScheduler<TestRequest>();
    const action = { id: 'action', kind: 'insertAction' } as const;
    const ability = { id: 'ability', kind: 'insertAbility' } as const;
    scheduler.enqueue(ability);
    scheduler.enqueue(action);
    scheduler.enqueue({ id: 'later-action', kind: 'insertAction' });

    const snapshot = scheduler.pending();
    expect(scheduler.cancel('action')).toBe(action);
    expect(scheduler.cancel('action')).toBeUndefined();
    expect(scheduler.cancel('unknown')).toBeUndefined();
    expect(scheduler.pending().map(({ id }) => id)).toEqual(['ability', 'later-action']);
    expect(snapshot.map(({ id }) => id)).toEqual(['ability', 'action', 'later-action']);
    expect(scheduler.take('idle')).toBe(ability);
    expect(scheduler.cancel(ability.id)).toBeUndefined();
  });

  it('rejects natural and duplicate requests without altering pending entries', () => {
    const scheduler = new BattleEventScheduler<TestRequest>();
    const ability = { id: 'request', kind: 'insertAbility' } as const;
    scheduler.enqueue(ability);

    expect(() => scheduler.enqueue({ id: 'natural', kind: 'natural' })).toThrow(RangeError);
    expect(() => scheduler.enqueue({ id: 'request', kind: 'insertAction' })).toThrow(RangeError);
    expect(scheduler.pending()).toEqual([ability]);
  });

  it('selects the earliest natural action with stable spawn order for equal times', () => {
    const scheduler = new BattleEventScheduler<TestRequest>();
    expect(scheduler.nextNatural([
      { id: 'later', remaining: 2, speed: 1 },
      { id: 'spawned-first', remaining: 4, speed: 4 },
      { id: 'spawned-second', remaining: 2, speed: 2 },
    ])).toEqual({ id: 'spawned-first', elapsed: 1 });
  });

  it('pauses positive progress at zero speed and still allows a ready entity', () => {
    const scheduler = new BattleEventScheduler<TestRequest>();
    const paused = { id: 'paused', remaining: 5, speed: 0 };
    expect(scheduler.nextNatural([])).toBeUndefined();
    expect(scheduler.nextNatural([paused])).toBeUndefined();
    expect(scheduler.nextNatural([
      paused,
      { id: 'ready', remaining: 0, speed: 0 },
      { id: 'moving', remaining: 1, speed: 1 },
    ])).toEqual({ id: 'ready', elapsed: 0 });
  });

  it.each([
    { remaining: -1, speed: 1 },
    { remaining: NaN, speed: 1 },
    { remaining: 1, speed: -1 },
    { remaining: 1, speed: Infinity },
    { remaining: Number.MAX_VALUE, speed: Number.MIN_VALUE },
    { remaining: Number.MIN_VALUE, speed: Number.MAX_VALUE },
  ])('rejects invalid natural action timing $remaining / $speed', (candidate) => {
    const scheduler = new BattleEventScheduler<TestRequest>();
    expect(() => scheduler.nextNatural([{ id: 'invalid', ...candidate }])).toThrow(RangeError);
  });
});
