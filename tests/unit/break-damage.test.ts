import { describe, expect, it } from 'vitest';
import { calculateBreakDamage, DamageError } from '../../src/index.js';
import type { BreakDamageRequest } from '../../src/index.js';

const neutral = {
  attackerLevel: 80, maxToughness: 480, breakEffect: 0, defense: { base: 0 }, resistance: { base: 0 },
} as const;
const direct = { ...neutral, kind: 'direct', element: 'quantum' } as const;
const entanglement = { ...neutral, kind: 'entanglement', element: 'quantum', stacks: 5, toughness: 'broken' } as const;

describe('Weakness Break damage', () => {
  it.each([
    ['physical', 2], ['fire', 2], ['ice', 1], ['thunder', 1], ['wind', 1.5], ['quantum', 0.5], ['imaginary', 0.5],
  ] as const)('uses the %s direct multiplier %s and pre-break mitigation', (element, multiplier) => {
    const result = calculateBreakDamage({ ...direct, element });
    expect(result).toMatchObject({ kind: 'direct', element, levelBase: 3767.5535, elementMultiplier: multiplier,
      maxToughnessMultiplier: 4.5, mitigation: { toughness: 'unbroken', toughnessMultiplier: 0.9 } });
    expect(result.baseDamage).toBeCloseTo(3767.5535 * 4.5 * multiplier, 10);
    expect(result.damage).toBeCloseTo(result.baseDamage * 0.9, 10);
  });

  it.each([[1, 54], [70, 2659.6406], [95, 7494.3716], [100, 9261.387], [120, 9261.387]])(
    'looks up the exact pinned level %s value', (attackerLevel, levelBase) => {
      expect(calculateBreakDamage({ ...direct, attackerLevel }).levelBase).toBe(levelBase);
    },
  );

  it('uses raw maximum toughness and retains full floating-point precision', () => {
    const result = calculateBreakDamage({ ...direct, defense: { base: 1000 } });
    expect(result.maxToughnessMultiplier).toBe(0.5 + 160 / 40);
    expect(result.damage).toBeCloseTo(3814.64791875, 10);
    expect(calculateBreakDamage({ ...direct, maxToughness: 90 }).maxToughnessMultiplier).toBe(1.25);
    expect(calculateBreakDamage({ ...direct, breakEffect: 1, defense: { base: 1000 } }).damage)
      .toBeCloseTo(2 * result.damage, 10);
  });

  it('caps Bleed base damage before the multipliers and distinguishes enemy rank', () => {
    const physical = { ...neutral, kind: 'dot', element: 'physical', toughness: 'broken', elite: true } as const;
    const result = calculateBreakDamage({ ...physical, targetMaxHp: 1_000_000, breakEffect: 1 });
    expect(result.baseDamage).toBeCloseTo(33907.9815, 10);
    expect(result.damage).toBeCloseTo(67815.963, 10);
    expect(calculateBreakDamage({ ...physical, targetMaxHp: 100_000 }).baseDamage).toBeCloseTo(7_000, 10);
    expect(calculateBreakDamage({ ...physical, targetMaxHp: 100_000, elite: false }).baseDamage).toBe(16_000);
  });

  it('uses the correct bases for Burn, Shock, Wind Shear, and thaw damage', () => {
    const burn = { ...neutral, kind: 'dot', element: 'fire', toughness: 'broken' } as const;
    expect(calculateBreakDamage(burn).baseDamage).toBe(3767.5535);
    expect(calculateBreakDamage({ ...burn, element: 'thunder' }).baseDamage).toBe(7535.107);
    expect(calculateBreakDamage({ ...burn, element: 'wind', stacks: 3 }).baseDamage).toBeCloseTo(11302.6605, 10);
    expect(calculateBreakDamage({ ...burn, element: 'wind', stacks: 5 }).baseDamage).toBeCloseTo(18837.7675, 10);
    expect(calculateBreakDamage({ ...neutral, kind: 'frozen', element: 'ice', toughness: 'broken' }).baseDamage)
      .toBe(3767.5535);
  });

  it('reads the delayed hit toughness state and scales Entanglement by active stacks', () => {
    const result = calculateBreakDamage({ ...entanglement, defense: { base: 1000 } });
    expect(result.damage).toBeCloseTo(25430.986125, 10);
    expect(result.mitigation.toughnessMultiplier).toBe(1);
    expect(calculateBreakDamage({ ...entanglement, defense: { base: 1000 }, toughness: 'unbroken' }).damage)
      .toBeCloseTo(result.damage * 0.9, 10);
    expect(calculateBreakDamage({ ...entanglement, defense: { base: 1000 }, stacks: 1 }).damage)
      .toBeCloseTo(result.damage / 5, 10);
  });

  it('applies target DEF, target RES and distinct break and vulnerability adjustments', () => {
    const result = calculateBreakDamage({ ...entanglement,
      defense: { base: 1000, boosts: [{ value: 0.2 }], reductions: [{ value: 0.3 }], flat: [{ value: -100 }] },
      resistance: { base: 0.2, boosts: [{ value: 0.05 }], reductions: [{ value: 0.15 }] },
      breakBoosts: [{ value: 0.2 }], vulnerabilities: [{ value: 0.15 }],
    });
    expect(result.defense.effective).toBeCloseTo(800, 12);
    expect(result.defense.ignore).toBe(0);
    expect(result.defense.multiplier).toBeCloseTo(1000 / 1800, 12);
    expect(result.resistance.effective).toBeCloseTo(0.1, 12);
    expect(result.resistance.penetration).toBe(0);
    expect(result.damage).toBeCloseTo(result.baseDamage * (1000 / 1800) * 0.9 * 1.2 * 1.15, 10);
  });

  it('applies eligible defense ignore and resistance penetration to direct break', () => {
    const result = calculateBreakDamage({
      ...direct, breakEffect: 0.10368, defense: { base: 1149.9999, ignores: [{ value: 0.2 }] },
      resistance: { base: 0, penetrations: [{ value: 0.1 }] }, vulnerabilities: [{ value: 0.3 }],
    });
    expect(result.breakEffectMultiplier).toBe(1.10368);
    expect(result.defense.ignore).toBe(0.2);
    expect(result.resistance.penetration).toBe(0.1);
    expect(result.damage).toBeCloseTo(6271.37044818, 7);
  });

  it('uses Netherwing’s direct break factors from the third chain against the griffin', () => {
    const result = calculateBreakDamage({ ...direct, breakEffect: 0.15552,
      defense: { base: 1149.9999, ignores: [{ value: 0.3 }, { value: 0.2 }] },
      resistance: { base: 0, reductions: [{ value: 0.2 }] },
      vulnerabilities: [{ value: 0.18 }, { value: 0.3 }],
      original: [{ value: 1.3 }],
    });
    expect(result.defense.ignore).toBe(0.5);
    expect(result.original?.multiplier).toBe(1.3);
    expect(result.damage).toBeCloseTo(12923.12936561713, 7);
  });

  it('shares the defense, resistance and combined mitigation bounds', () => {
    const result = calculateBreakDamage({ ...direct, defense: { base: 100, reductions: [{ value: 2 }] },
      resistance: { base: -2 }, reductions: [{ value: 0.989 }],
    });
    expect(result.defense.effective).toBe(0);
    expect(result.resistance.effective).toBe(-1);
    expect(result.mitigation).toMatchObject({ floorApplied: true, multiplier: 0.01 });
    expect(result.mitigation.raw).toBeCloseTo(0.0099, 12);
    expect(calculateBreakDamage({ ...direct, resistance: { base: 2 } }).resistance.effective).toBe(0.9);
  });

  it.each([
    [{ ...direct, attackerLevel: 101 }, 'request.attackerLevel'],
    [{ ...entanglement, defense: { base: 1000, ignores: [{ value: 0.5 }] } }, 'request.defense.ignores'],
    [{ ...entanglement, resistance: { base: 0.2, penetrations: [{ value: 0.3 }] } }, 'request.resistance.penetrations'],
    [{ ...entanglement, stacks: 6 }, 'request.stacks'],
    [{ ...entanglement, element: 'ice' }, 'request.element'],
    [{ ...direct, toughness: 'broken' }, 'request.toughness'],
    [{ ...direct, maxToughness: -1 }, 'request.maxToughness'],
    [{ ...direct, breakEffect: Infinity }, 'request.breakEffect'],
  ] as const)('rejects unsupported or invalid inputs at %s', (candidate, path) => {
    expect(() => calculateBreakDamage(candidate as BreakDamageRequest)).toThrow(DamageError);
    expect(() => calculateBreakDamage(candidate as BreakDamageRequest)).toThrow(path);
  });
});
