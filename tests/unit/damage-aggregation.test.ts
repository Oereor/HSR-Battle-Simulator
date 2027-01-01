import { expect, it } from 'vitest';
import { compileRules } from '../../src/battle/dsl/rules.js';
import { settleDamageTerms } from '../../src/battle/damage-aggregation.js';
import { getDefense } from '../../src/battle/hit.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { BattleDamageTrace, BattleDefinition, EntityDefinition, ProfileBehavior, Step } from '../../src/battle/types.js';
import { evaluateStats } from '../../src/stat/evaluate.js';
import { add, ref, seed, split } from '../fixtures/stat-inputs.js';

const max = { group: 'shared', policy: 'max' } as const;
const sum = { group: 'stack', policy: 'sum' } as const;
const moduleOf = (value: unknown) => ({
  dslVersion: 2, id: 'example', constants: {}, entries: { main: 'effect' },
  templates: { effect: { params: [], steps: [{ yield: value }] } },
});

it('groups per channel, keeps independent fields and folds explicit sums before product mitigation', () => {
  const terms = [
    { vulnerabilities: 0.18, defenseIgnore: 0.4, reductions: 0.1, aggregation: { vulnerabilities: max, defenseIgnore: max, reductions: sum } },
    { vulnerabilities: 0.36, defenseIgnore: 0.1, reductions: 0.2, aggregation: { vulnerabilities: max, defenseIgnore: max, reductions: sum } },
    { vulnerabilities: 0.1, reductions: 0.4 },
  ];
  for (const order of [terms, terms.toReversed()]) {
    const out = settleDamageTerms(order);
    expect(out.reduce((total, t) => total + (t.vulnerabilities ?? 0), 0)).toBeCloseTo(0.46);
    expect(out.reduce((total, t) => total + (t.defenseIgnore ?? 0), 0)).toBe(0.4);
    expect(out.reduce((total, t) => total * (1 - (t.reductions ?? 0)), 1)).toBeCloseTo(0.42);
  }
  expect(() => settleDamageTerms([terms[0]!, { vulnerabilities: 0.1,
    aggregation: { vulnerabilities: { ...max, policy: 'sum' } } }])).toThrow(/conflicting/);
});

it('does not restore a suppressed white-ratio reduction as flat defense', () => {
  const entries = [-0.1, -0.25].map((value, i) => ({
    ...add(String(i), 't', 'def', value), operation: 'whiteRatio' as const,
    aggregation: { ...max, direction: 'decrease' as const },
  }));
  const detail = evaluateStats([seed('t', { def: split(1000, 0, 1000) })], entries).explain(ref('t', 'def'));
  expect(getDefense(detail)).toMatchObject({ base: 1000, reductions: [{ value: 0.25 }], flat: [] });
});

it.each([
  { vulnerabilities: 0.2, aggregation: { vulnerabilities: { group: ' ', policy: 'max' } } },
  { penetration: 0.3, aggregation: { vulnerabilities: max } },
  { penetration: 0.3, aggregation: { penetration: { ...max, policy: 'first' } } },
  { stat: 'spd', amount: 0.1, aggregation: { ...max, typo: 1 } },
])('rejects invalid declaration %j', value => {
  expect(() => compileRules(moduleOf(value))).toThrow(/aggregation/);
});

function fixture(policy: 'max' | 'sum'): BattleDefinition {
  const entities = ['a', 'b', 't'].map((id, index): EntityDefinition => ({
    id, name: id, profile: id, team: id === 't' ? 'enemy' : 'ally', slot: index + 1, level: 80,
    stats: { hp: split(50000, 0, 50000), spd: split(120 - index), def: split(1000, 0, 1000) },
  }));
  const grouping = { vulnerabilities: { ...max, policy } };
  const rules = compileRules(moduleOf({ id: 'source', hit: ['@rule', { params: [], steps: [
    { yield: { vulnerabilities: 0.18, aggregation: grouping, defenseIgnore: 0.15 } },
  ] }] }));
  const behavior = { ...rules.run<ProfileBehavior & { id: string }>('main'), inputKey: rules.bind() };
  const strike = (element: 'ice' | 'fire'): Step => ({ kind: 'attack', attack: {
    actor: 'a', category: 'skill', element, label: 'probe', hits: [{
      flat: 1000, targets: ['t'], crit: false, vulnerabilities: 0.12, aggregation: grouping,
    }],
  } });
  return {
    id: 'aggregation', version: '1', points: 1, pointLimit: 5, entities,
    profiles: entities.map(({ id }) => ({ id, behaviors: id === 'b' ? [behavior] : [],
      skills: [{ id: 'wait', name: 'Wait', category: 'basic', plan: () => [] }] })),
    opening: [
      { kind: 'modifier', modifier: { id: 'strong', source: 'a', holder: 't', key: 'x', name: 'X',
        damageTaken: { element: 'ice', vulnerabilities: 0.36, aggregation: grouping } } },
      { kind: 'modifier', modifier: { id: 'independent', source: 'b', holder: 't', key: 'y', name: 'Y',
        damageTaken: { vulnerabilities: 0.10 } } },
      strike('ice'), strike('fire'), { kind: 'removeModifier', id: 'strong', reason: 'dispelled' }, strike('ice'),
    ],
  };
}

it('combines a hit, a conditional target modifier and a DSL hook only when eligible, then strictly replays', () => {
  const runtime = new BattleRuntime(fixture('max'));
  expect(runtime.advance().status).toBe('waiting');
  const hits = runtime.history().filter(e => e.kind === 'damage').map(e => e.detail as BattleDamageTrace);
  expect(hits).toHaveLength(3);
  for (const [index, hit] of hits.entries()) {
    const vulnerability = index === 0 ? 0.46 : 0.28;
    expect(hit.result.vulnerability.sum).toBeCloseTo(vulnerability);
    expect(hit.result.defense.ignore).toBeCloseTo(0.15);
    expect(hit.result.damage).toBeCloseTo(1000 * (1 + vulnerability) / 1.85);
  }
  const replay = runtime.exportReplay();
  expect(BattleRuntime.replay(fixture('max'), replay).history()).toEqual(runtime.history());
  expect(() => BattleRuntime.replay(fixture('sum'), replay)).toThrow();
  expect(() => BattleRuntime.replay(fixture('max'), { ...replay, version: replay.version.replace('inputs-2-', 'inputs-1-') })).toThrow();
});
