import { expect, it } from 'vitest';
import { calculateElationDamage as elation, calculateSuperBreakDamage as convert, calculateBreakDamage,
  matchesDamageCategory as matches } from '../../src/index.js';

const common = { attackerLevel: 80, element: 'fire', defense: { base: 0 }, resistance: { base: 0 }, toughness: 'broken' } as const;
const sb = { ...common, kind: 'super-break', eligibleToughnessReduction: 180, conversionMultiplier: 1.5, breakEffect: 3 } as const;
const joy = { ...common, kind: 'elation', skillMultiplier: 1, elation: 0, merrymake: 0, effectivePunchline: 0,
  critical: { mode: 'disabled' } } as const;

it('区分击破类别、延迟伤害与普通 DoT', () => {
  expect(matches('super-break', 'break')).toBe(true);
  expect(matches('break', 'super-break')).toBe(false);
  expect(matches('break-dot', 'dot')).toBe(true);
  expect(matches('dot', 'break')).toBe(false);
  expect(matches('entanglement', 'delayed-break')).toBe(true);
  expect(matches('frozen', 'break')).toBe(true);
  expect(matches('elation', 'break')).toBe(false);
});
it('两类增伤独立乘算，原始削韧 180 等价于显示 60', () => {
  const breakBoosts = [{ value: 0.32 }];
  const superBreakBoosts = [{ value: 0.4 }];
  expect(convert({ ...sb, breakBoosts, superBreakBoosts }).damage).toBeCloseTo(250647.799248, 8);
  expect(convert({ ...sb, breakBoosts }).damage).toBeCloseTo(3767.5535 * 6 * 1.5 * 4 * 1.32, 8);
  expect(convert({ ...sb, superBreakBoosts }).damage).toBeCloseTo(3767.5535 * 36 * 1.4, 8);
  expect(convert({ ...sb, conversionMultiplier: 0 }).damage).toBe(0);
  expect(convert({ ...sb, eligibleToughnessReduction: 0 }).damage).toBe(0);
  expect(convert({ ...sb, attackerLevel: 1, element: 'quantum', toughness: 'unbroken', resistance: { base: 0.25 } }).damage)
    .toBeCloseTo(54 * 36 * 0.75 * 0.9, 10);
  expect(calculateBreakDamage({ kind: 'direct', layer: 'extra', element: 'fire', maxToughness: 120,
    attackerLevel: 80, breakEffect: 0, defense: common.defense, resistance: common.resistance }).damage).toBeCloseTo(3767.5535 * 3);
});
it.each([[0, 1], [20, 1.3846153846], [30, 1.5555555556], [40, 1.7142857143], [240, 3.5], [Number.MAX_VALUE, 6]] as const)
  ('有效笑点 %s', (effectivePunchline, expected) => {
    expect(elation({ ...joy, effectivePunchline }).punchlineMultiplier).toBeCloseTo(expected, 9);
  });
it('独立欢愉等级表、暴击与目标乘区', () => {
  expect(elation(joy).damage).toBe(7535.107);
  expect(elation({ ...joy, attackerLevel: 120 }).damage).toBe(10282.023);
  expect(elation({ ...joy, attackerLevel: 95, elation: 0.25, merrymake: 0.2, skillMultiplier: 3,
    critical: { mode: 'normal', didCrit: true, critDamage: 1 }, defense: { base: 1150 },
    resistance: { base: 0.2 }, vulnerabilities: [{ value: 0.3 }], toughness: 'unbroken' }).damage)
    .toBeCloseTo(9398.516 * 3 * 1.25 * 1.2 * 2 * 0.5 * 0.8 * 1.3 * 0.9, 8);
});
it('拒绝越界、乘区污染与缺失等级', () => {
  for (const extra of [{ critical: joy.critical }, { boosts: [] }, { maxToughness: 20 }, { conversionMultiplier: -1 },
    { eligibleToughnessReduction: NaN }, { attackerLevel: 119 }]) expect(() => convert({ ...sb, ...extra })).toThrow();
  for (const extra of [{ breakBoosts: [] }, { boosts: [] }, { effectivePunchline: -1 }, { attackerLevel: 101 }])
    expect(() => elation({ ...joy, ...extra })).toThrow();
});

it('applies original damage factors to Elation independently of boosts', () => {
  expect(elation({ ...joy, original: [{ value: 1.3 }, { value: 1.1 }] }).damage).toBeCloseTo(7535.107 * 1.43);
  expect(() => elation({ ...joy, original: [{ value: NaN }] })).toThrow();
});
