import { describe, expect, it } from 'vitest';
import { createEntityProfile } from '../../src/battle/dsl/adapter.js';
import type { DslProfile } from '../../src/battle/dsl/ast.js';
import { compileProfile } from '../../src/battle/dsl/validation.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { aggregateContributions, validateAggregation } from '../../src/stat/aggregation.js';
import { evaluateStats } from '../../src/stat/evaluate.js';
import type { LiveContribution, ResolvedContribution } from '../../src/stat/types.js';
import { continuePostActions } from '../fixtures/battle-input.js';
import { add, effect, ref, seed, split } from '../fixtures/stat-inputs.js';

const max = { group: 'shared', policy: 'max' } as const;
const sum = { group: 'stacking', policy: 'sum' } as const;

describe('numeric contribution selection', () => {
  it('retains independent contributions and breaks max ties by stable identity in either order', () => {
    const entries = [
      { id: 'small', amount: 18, aggregation: max },
      { id: 'b', amount: 36, aggregation: max },
      { id: 'a', amount: 36, aggregation: max },
      { id: 'independent', amount: 10 },
      { id: 'more', amount: 4, aggregation: sum },
      { id: 'less', amount: -1, aggregation: sum },
      { id: 'other', amount: 2, aggregation: { ...max, group: 'second' } },
    ];
    for (const order of [entries, entries.toReversed()]) {
      const mask = aggregateContributions(order);
      const used = order.filter((_, index) => mask[index]);
      expect(used.map(entry => entry.id).sort()).toEqual(['a', 'independent', 'less', 'more', 'other']);
      expect(used.reduce((total, entry) => total + entry.amount, 0)).toBe(51);
    }
    expect(aggregateContributions([])).toEqual([]);
  });

  it('compares signed reductions by strength only when requested', () => {
    const entries = [-10, -30, -20].map((amount, index) => ({ id: String(index), amount, aggregation: max }));
    expect(aggregateContributions(entries)).toEqual([true, false, false]);
    expect(aggregateContributions(entries.map(entry => ({
      ...entry, aggregation: { ...max, direction: 'decrease' },
    })))).toEqual([false, true, false]);
  });

  it.each([
    [null, 'rule'], [[], 'rule'], [{ ...max, group: ' ' }, 'rule.group'], [{ group: 'x' }, 'rule.policy'],
    [{ ...max, policy: 'replace' }, 'rule.policy'], [{ ...max, direction: 'increase' }, 'rule.direction'],
    [{ ...max, rank: 5 }, 'rule.rank'],
  ] as const)('rejects invalid aggregation %j', (input, path) => {
    expect(() => validateAggregation(input, 'rule')).toThrow(path);
  });

  it('diagnoses conflicting policies, directions and invalid numeric inputs', () => {
    const entry = { id: 'one', amount: 1, aggregation: max };
    for (const aggregation of [{ ...max, policy: 'sum' }, { ...max, direction: 'decrease' }] as const) {
      expect(() => aggregateContributions([entry, { id: 'two', amount: 2, aggregation }]))
        .toThrow('conflicting aggregation rules for group shared');
    }
    expect(() => aggregateContributions([entry, { id: 'bad', amount: NaN, aggregation: max }]))
      .toThrow('entries[1].amount');
  });
});

describe('stat aggregation boundaries', () => {
  const target = seed('target', { atk: split(100, 0, 100), spd: split(80) });
  it('compares absolute amounts after white scaling and preserves immutable attribution', () => {
    const aggregation = { ...max };
    const entries: ResolvedContribution[] = [
      { ...add('ratio', 'target', 'atk', 0.25), operation: 'whiteRatio', aggregation },
      { ...add('flat', 'target', 'atk', 20), aggregation },
      { ...add('sum', 'target', 'atk', 4), aggregation: sum },
      add('independent', 'target', 'atk', 2),
    ];
    const first = evaluateStats([target], entries).explain(ref('target', 'atk'));
    expect(first).toEqual(evaluateStats([target], entries.toReversed()).explain(ref('target', 'atk')));
    expect(first.value).toBe(131);
    expect(first.contributions).toMatchObject([
      { id: 'flat', amount: 0, suppressed: true, rawAmount: 20 },
      { id: 'independent', amount: 2 },
      { id: 'ratio', amount: 25, value: 0.25, rawAmount: 25 },
      { id: 'sum', amount: 4, rawAmount: 4 },
    ]);
    expect(first.contributions[1]).not.toHaveProperty('rawAmount');
    expect(first.contributions[2]).not.toHaveProperty('suppressed');
    expect(first.contributions[0]?.aggregation).not.toBe(aggregation);
    expect(Object.isFrozen(first.contributions[0]?.aggregation)).toBe(true);
    expect(evaluateStats([target], entries.slice(1)).read(ref('target', 'atk'))).toBe(126);
  });

  it('isolates targets, stats, layers and stages, and re-evaluates live winners on a new frame', () => {
    const resolved = [
      add('a', 'target', 'atk', 20), add('b', 'target', 'atk', 30), add('c', 'target', 'atk', 4, 'converted'),
      add('d', 'target', 'spd', 3), add('e', 'source', 'atk', 2),
    ].map(entry => ({ ...entry, aggregation: max }));
    const live: LiveContribution[] = [
      { ...effect('dynamic', 'target', 'atk'), aggregation: max, stage: 'conversion',
        reads: [ref('source', 'atk', 'convertible')], evaluate: ([amount = 0]) => amount },
      { ...effect('static', 'target', 'atk'), aggregation: max, stage: 'conversion', reads: [], evaluate: () => 10 },
      { ...effect('late', 'target', 'atk'), aggregation: max, stage: 'afterConversion', reads: [], evaluate: () => 1 },
      { ...effect('read', 'target', 'spd'), aggregation: max, stage: 'afterConversion',
        reads: [ref('target', 'atk', 'convertible')], evaluate: ([amount = 0]) => amount },
    ];
    const frame = (atk: number) => evaluateStats([target, seed('source', { atk: split(atk) })], resolved, live);
    const weak = frame(5);
    const strong = frame(15);
    expect(weak.read(ref('target', 'atk'))).toBe(145);
    expect(strong.read(ref('target', 'atk'))).toBe(152);
    expect(weak.read(ref('target', 'spd'))).toBe(213);
    expect(weak.explain(ref('target', 'atk', 'converted')).contributions).toMatchObject([
      { id: 'c', amount: 4 }, { id: 'dynamic', rawAmount: 7, amount: 0, suppressed: true, reads: [{ value: 7 }] },
      { id: 'static', amount: 10 }, { id: 'late', amount: 1 },
    ]);
    expect(strong.explain(ref('target', 'atk')).contributions.find(detail => detail.suppressed && detail.kind === 'live'))
      .toMatchObject({ id: 'static', amount: 0, rawAmount: 10 });
  });

  it('validates both contribution forms before evaluating any formula', () => {
    const aggregation = { ...max, group: '' };
    expect(() => evaluateStats([target], [{ ...add('bad', 'target', 'atk', 1), aggregation }]))
      .toThrow('resolved[0].aggregation.group');
    expect(() => evaluateStats([target], [], [{
      ...effect('bad', 'target', 'atk'), aggregation, reads: [], stage: 'conversion', evaluate: () => 0,
    }])).toThrow('live[0].aggregation.group');
  });
});

it.each([false, true])('keeps stacking, unrelated effects, expiry and removal independent (reverse %s)', reverse => {
  const targets = { kind: 'self' } as const;
  const apply = (key: string) => ({ kind: 'apply', key, targets } as const);
  const keys = reverse ? ['strong', 'weak'] : ['weak', 'strong'];
  const profile: DslProfile = {
    id: 'ally', dslVersion: 1,
    modifiers: {
      weak: { name: 'Weak', match: 'source', reapply: 'stack', maxStacks: 2,
        stats: [{ stat: 'spd', amount: 10, aggregation: max }, { stat: 'atk', amount: 7 }] },
      strong: { name: 'Strong', match: 'source', reapply: 'refresh',
        lifetime: { clock: 'source', turns: 1, first: 'next', boundary: 'end' },
        stats: [{ stat: 'spd', amount: 20, aggregation: max }] },
    },
    triggers: [{ timing: 'sync', event: 'battleStarted', tasks: keys.map(apply) }],
    skills: [{ id: 'stack', category: 'basic', name: 'Stack', ability: 'stack' },
      { id: 'clear', category: 'skill', name: 'Clear', ability: 'clear' }],
    abilities: { stack: { tasks: [apply('weak'), apply('weak')] },
      clear: { tasks: [{ kind: 'remove', key: 'weak', targets }] } },
  };
  const battle = new BattleRuntime({
    id: 'aggregation', version: '1', points: 3, pointLimit: 5, opening: [],
    entities: (['ally', 'enemy'] as const).map(team => ({
      id: team, name: team, profile: team, team, level: 80, slot: 1, natural: team === 'ally',
      stats: { hp: split(1000), atk: split(100), spd: split(100) },
    })),
    profiles: [createEntityProfile(compileProfile(profile)), { id: 'enemy', skills: [] }],
  });
  const read = (stat: 'atk' | 'spd') => battle.inspect('ally').find(row => row.effective.ref.stat === stat)!.effective;
  const first = continuePostActions(battle);
  expect(first.status, first.diagnostic).toBe('waiting');
  expect(first.modifiers).toHaveLength(2);
  expect(read('spd').value).toBe(120);
  expect(read('spd').contributions.find(entry => entry.suppressed)).toMatchObject({ amount: 0, rawAmount: 10 });
  expect(read('atk').value).toBe(107);
  const weak = first.modifiers.find(m => m.name === 'Weak')!;
  battle.submit(first.window!.id, 'stack');
  const second = continuePostActions(battle);
  expect(second.status, second.diagnostic).toBe('waiting');
  expect(second.modifiers).toMatchObject([{ id: weak.id, stacks: 2 }]);
  expect(read('spd').value).toBe(110);
  expect(read('atk').value).toBe(107);
  battle.submit(second.window!.id, 'clear');
  expect(continuePostActions(battle).modifiers).toEqual([]);
  expect(read('spd').value).toBe(100);
  expect(read('atk').value).toBe(100);
});
