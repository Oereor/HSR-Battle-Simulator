import { expect, it } from 'vitest';
import { compareObservations, type ObservationComparison, type SimulationPoint } from '../../src/battle/verification.js';
import { createScenarioDefinition } from '../../src/battle/scene.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { ElationDamageTrace, Fact } from '../../src/battle/types.js';

const from = { wave: 1, boundary: 'openingComplete' } as const;
const end = { wave: 1, boundary: 'actionCompleted' } as const;
const path = (a: number, b: number): SimulationPoint[] => [a,b].map((value, trace) => ({
  trace, revision: trace, anchor: trace ? end : from, metrics: [{ metric: 'score', value }],
}));
const check = (...list: ObservationComparison[]) => compareObservations([{
  anchor: end, id: 'test', evidence: { video: 'synthetic', pts: 1 },
  observations: list.map(comparison => ({ metric: 'score', comparison })),
}], path(101, 120.9), [path(150, 130.1)]);

it('keeps display candidates, relative changes and unknowns distinct on the same path', () => {
  const format = 'integerTruncated';
  const pattern = { kind: 'digitPattern', pattern: '1?0', format } as const;
  expect(check(pattern, { kind: 'oneOf', values: [120, 121], format },
    { kind: 'change', from, direction: 'increase' }, { kind: 'unknown', reason: 'blur' }).counts)
    .toMatchObject({ matched: 3, insufficientEvidence: 1 });
  for (const invalid of ['???', '1.*', '12', '12?0', '12.']) {
    expect(check({ ...pattern, pattern: invalid }).counts.mismatched).toBe(1);
  }
  expect(check({ kind: 'range', min: 120.9, max: 120.9 },
    { kind: 'change', from, direction: 'decrease' }).witnesses).toEqual([]);
  expect(check({ kind: 'change', from: end, direction: 'same' }).witnesses).toEqual([]);
});

it('supports the recorded field attack, supply and fixed opening performance', () => {
  const actor = 'silver-wolf-lv999';
  const def = createScenarioDefinition('elation-moc', { opening: {
    techniques: [{ actor }, { actor: 'pearl', target: actor }, { actor: 'aeon-aha' }, { actor: 'sparxie' }],
    initiation: { kind: 'attack', actor },
  } });
  const battle = new BattleRuntime(def);
  const state = battle.advance();
  expect(state.diagnostic).toBeUndefined();
  const events = battle.history().map(e => e.label);
  expect(events).toContain('头号补给盲盒');
  expect(events).toContain('阿哈时刻');
  const party = ['silver-wolf-lv999', 'sparxie', 'aeon-aha', 'pearl'];
  expect(party.map(id => Math.trunc(state.entities.find(e => e.definition.id === id)!.hp)))
    .toEqual([3517, 3882, 3879, 4176]);
  // 82.668% + 10% needs 19 whole points at 0.4% each to reach 100%.
  expect(state.modifiers.find(m => m.key === 'hidden-score')?.values?.crit).toBeCloseTo(19 * 0.0039999997, 8);
  expect(state.fieldResources?.['moc/30149/punchline']).toBe(16);
  expect(state.entities.find(e => e.definition.id === actor)?.counters['hidden-score']).toBe(51);
});

it('resolves the technique supply as beans with its own fixed damage input', () => {
  const actor = 'silver-wolf-lv999';
  const def = createScenarioDefinition('elation-moc', { opening: {
    techniques: [{ actor }], initiation: { kind: 'attack', actor },
  } });
  const battle = new BattleRuntime(def, { mode: 'observed' });
  let state = battle.advance();
  while (state.window?.kind === 'decision' && state.window.label.includes('暴击')) {
    battle.submit(state.window.id, state.window.options[0]!.id);
    state = battle.advance();
  }
  expect(state.window?.label).not.toBe('头号补给盲盒');
  const events = battle.history();
  const attack = events.find(e => e.kind === 'damage' && e.label === '头号补给盲盒');
  expect((attack?.detail as ElationDamageTrace).result.effectivePunchline).toBe(99);
  expect((attack?.detail as ElationDamageTrace).toughness.applied).toBe(30);
  const points = events.find(e => e.label === 'resourceChanged' && e.context.skill === 'technique' &&
    (e.detail as Fact).resource?.key === 'moc/30149/punchline');
  expect(points?.detail).toMatchObject({ actor, amount: 3 });
  expect(points!.sequence).toBeLessThan(attack!.sequence);
});
