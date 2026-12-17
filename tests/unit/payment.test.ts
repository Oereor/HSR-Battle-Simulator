import { describe, expect, it } from 'vitest';
import { quotePayment } from '../../src/battle/payment.js';
import { applyEffect, BattleState } from '../../src/battle/state.js';
import type { Effect } from '../../src/battle/types.js';

function setup(points: number, balance: number) {
  const stat = { mode: 'total' as const, effective: 100 };
  const store = new BattleState({ id: 'payment', version: '1', points, pointLimit: 5, profiles: [], opening: [],
    entities: [{ id: 'a', profile: 'a', team: 'ally', name: 'A', slot: 1, level: 80, stats: { hp: stat, spd: stat } }] });
  const run = (effect: Effect) => store.commit('test', (state, publish) => applyEffect(state, effect, 'test', publish));
  run({ kind: 'counter', entity: 'a', key: 'alternative', amount: balance });
  const quote = (cost: number, priority: 'first' | 'last' = 'first') =>
    quotePayment(store.view(), 'a', cost, 'alternative', priority);
  return { store, run, quote };
}

describe('substitutable skill point costs', () => {
  it.each([
    [3, 2, 2, 'first', 0, 2], [3, 2, 2, 'last', 2, 0],
    [1, 1, 2, 'first', 1, 1], [0, 3, 2, 'last', 0, 2],
  ] as const)('splits %i + %i for cost %i using %s', (points, balance, cost, priority, ordinary, substituted) => {
    const { run, store, quote } = setup(points, balance);
    const facts = run(quote(cost, priority)!);
    expect(facts.map(f => f.kind)).toEqual(substituted ? ['resourceChanged', 'pointsSpent'] : ['pointsSpent']);
    expect(facts.at(-1)).toMatchObject({ actor: 'a', amount: cost, payment: { ordinary, substituted, sequence: 1 } });
    expect(store.view().points).toBe(points - ordinary);
    expect(store.view().entities[0]!.counters.alternative).toBe(balance - substituted);
  });

  it('rejects duplicate and invalid requests without mutating the committed state', () => {
    const { run, store, quote } = setup(2, 2);
    for (const cost of [0, -1, 0.5, Infinity, 5]) expect(quote(cost)).toBeUndefined();
    const first = quote(1)!;
    run(first);
    const before = store.current();
    expect(() => run(first)).toThrow();
    expect(store.current()).toBe(before);
    expect(run(quote(1)!).at(-1)?.payment?.sequence).toBe(2);
    expect(run({ kind: 'points', amount: 1, actor: 'a' }).map(f => f.kind)).toEqual(['pointsGained']);
  });

  it('revalidates an outstanding quote when a balance changes', () => {
    const { run, store, quote } = setup(1, 1);
    const pending = quote(2)!;
    run({ kind: 'points', amount: -1, actor: 'a' });
    const before = store.current();
    expect(() => run(pending)).toThrow();
    expect(store.current()).toBe(before);
  });
});
