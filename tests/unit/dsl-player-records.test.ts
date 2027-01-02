import { expect, it } from 'vitest';
import { compileRules } from '../../src/battle/dsl/rules.js';
import { aggregateContributions } from '../../src/stat/aggregation.js';

function compile(value: unknown) {
  return compileRules({
    dslVersion: 2, id: 'records', constants: {}, entries: { build: 'main' },
    templates: { main: { params: [], steps: [{ yield: value }] } },
  });
}

const empty = ['@rule', { params: [], steps: [{ yield: [] }] }];
const literals = [
  { kind: 'pointLimit', amount: 7 },
  { kind: 'setActionReady', targets: [{ entity: 'a' }] },
  { kind: 'temporarilyDepart', entity: 'a', key: 'state' },
  { kind: 'returnToBattle', entity: 'a', key: 'state' },
  { kind: 'associateAction', entity: 'a', partner: null },
  { kind: 'skillTargeting', actor: 'a', selection: { ability: 'hit', timing: 'beforeUse', primary: ['b'] } },
  { kind: 'extraToughness', entity: 'b', layer: null },
  { kind: 'breakDamage', actor: 'a', target: 'b', element: 'fire', ratio: 0.5 },
  { kind: 'call', label: 'nested', steps: [] },
  { kind: 'chance', label: 'roll', probability: ['@rule', { params: [], steps: [{ yield: 0.5 }] }], success: empty },
  { kind: 'compound', label: 'group', members: [{ actor: 'a', skill: 'hit' }], finish: empty },
];

it.each(literals)('checks the required fields of $kind before evaluation', record => {
  expect(compile(record).run('build')).toMatchObject({ kind: record.kind });
  for (const key of Object.keys(record).filter(k => k !== 'kind')) {
    const partial = Object.fromEntries(Object.entries(record).filter(([field]) => field !== key));
    expect(() => compile(partial)).toThrow(record.kind + ' 缺少 ' + key);
  }
});

it.each(['ability', 'extra', 'followUp', 'extraAction'])('checks the nested %s request', kind => {
  const request = { kind, actor: 'a', label: 'action', steps: [], onCancel: [{ kind: 'pointLimit', amount: 5 }] };
  const step = { kind: 'enqueue', request };
  expect(compile(step).run('build')).toEqual(step);
  expect(() => compile({ ...step, request: { kind, actor: 'a' } })).toThrow(/request.*缺少 label/);
  expect(() => compile({ ...step, request: { kind, label: 'action' } })).toThrow(/request.*缺少 actor/);
  expect(() => compile({ ...step, request: { ...request, onCancel: [{ kind: 'pointLimit' }] } }))
    .toThrow(/onCancel.*缺少 amount/);
});

it('accepts neutral inspection metadata and still rejects unknown record kinds', () => {
  const metadata = { inspection: { kind: 'other', recipients: ['b'] } };
  expect(compile(metadata).run('build')).toEqual(metadata);
  expect(() => compile({ kind: 'unknownAction' })).toThrow(/未知结算或事件/);
});

it('validates scalar contributions independently of damage channels', () => {
  const aggregation = { group: 'wave', policy: 'max' } as const;
  const values = [{ id: 'a', amount: 4, aggregation }, { id: 'b', amount: 8, aggregation }];
  expect(aggregateContributions(compile(values).run<typeof values>('build'))).toEqual([false, true]);
  expect(() => compile({ amount: 4, aggregation: { group: 'wave', policy: 'first' } }))
    .toThrow(/aggregation.policy/);
  expect(() => compile({ vulnerabilities: 0.2, aggregation })).toThrow(/未声明的伤害贡献/);
});
