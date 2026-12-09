import { describe, expect, it } from 'vitest';
import { evaluateStats } from '../../src/index.js';
import type { LiveContribution, ResolvedContribution, StatFrame } from '../../src/index.js';
import { add, effect, ref, seed, split } from '../fixtures/stat-inputs.js';

// The relationships below are game observations. Numeric inputs are controlled test values.
describe('实测支持的属性关系', () => {
  it.each([
    ['停云上限', 1600, 400, 2475],
    ['受益者白值上限', 2200, 500, 2500],
  ])('停云赐福按%s分支求值，军功读取可转化 ATK 并即时更新', (
    _branch, tingyunAttack, expectedBlessing, expectedArcher,
  ) => {
    const seeds = [
      seed('tingyun', { atk: split(tingyunAttack) }),
      seed('cerydra', { atk: split(1500, 120, 1000) }),
      seed('archer', { atk: split(2000) }),
    ];
    const merit: LiveContribution = {
      ...effect('military-merit', 'archer', 'atk', 'cerydra'),
      stage: 'conversion',
      reads: [ref('cerydra', 'atk', 'convertible')],
      evaluate: ([attack = 0]) => attack * 0.25,
    };
    const before = evaluateStats(seeds, [], [merit]);
    expect(before.read(ref('archer', 'atk'))).toBe(2375);

    const beneficiaryWhite = before.read(ref('cerydra', 'atk', 'white'));
    const providerAttack = before.read(ref('tingyun', 'atk'));
    const blessing = Math.min(beneficiaryWhite * 0.5, providerAttack * 0.25);
    expect(blessing).toBe(expectedBlessing);
    const resolved: ResolvedContribution = {
      ...effect('benediction', 'cerydra', 'atk', 'tingyun'),
      layer: 'convertible', operation: 'add', value: blessing,
    };
    const after = evaluateStats(seeds, [resolved], [merit]);
    expect(after.read(ref('cerydra', 'atk', 'convertible'))).toBe(1500 + expectedBlessing);
    expect(after.read(ref('cerydra', 'atk', 'converted'))).toBe(120);
    expect(after.read(ref('archer', 'atk'))).toBe(expectedArcher);
    expect(before.read(ref('archer', 'atk'))).toBe(2375);
    expect(after.explain(ref('archer', 'atk', 'converted')).contributions).toMatchObject([
      { id: 'military-merit', reads: [{ entity: 'cerydra', stat: 'atk', view: 'convertible', value: 1500 + expectedBlessing }] },
    ]);
  });

  it('星期日六魂读取包含万敌转化所得的实际暴率', () => {
    const seeds = [seed('mydei', { hp: split(5000, 1000, 1300), crit_rate: split(0.95), crit_dmg: split(1) })];
    const mydei: LiveContribution = {
      ...effect('hp-to-crit', 'mydei', 'crit_rate', 'mydei'),
      stage: 'conversion',
      reads: [ref('mydei', 'hp', 'convertible')],
      evaluate: ([hp = 0]) => Math.max(0, hp - 4000) / 1000 * 0.1,
    };
    const sunday: LiveContribution = {
      ...effect('sunday-overflow', 'mydei', 'crit_dmg', 'sunday'),
      stage: 'afterConversion',
      reads: [ref('mydei', 'crit_rate')],
      evaluate: ([rate = 0]) => Math.max(0, rate - 1) * 2,
    };
    const withoutConvertedRate = evaluateStats(seeds, [], [sunday]);
    expect(withoutConvertedRate.read(ref('mydei', 'crit_dmg'))).toBe(1);
    const frame = evaluateStats(seeds, [], [sunday, mydei]);
    expect(frame.read(ref('mydei', 'crit_rate', 'convertible'))).toBe(0.95);
    expect(frame.read(ref('mydei', 'crit_rate'))).toBeCloseTo(1.05, 12);
    expect(frame.read(ref('mydei', 'crit_dmg', 'converted'))).toBeCloseTo(0.1, 12);
    expect(frame.explain(ref('mydei', 'crit_dmg')).contributions[0]).toMatchObject({
      stage: 'afterConversion', reads: [{ entity: 'mydei', view: 'effective', value: expect.closeTo(1.05, 12) }],
    });
  });

  it('星期日增加花火暴伤后，旧快照保持原值，刷新才替换，移除后恢复', () => {
    const seeds = [seed('sparkle', { crit_dmg: split(1.5) }), seed('archer', { crit_dmg: split(0.5) })];
    const blessing = add('sunday-ultimate', 'sparkle', 'crit_dmg', 0.5, 'converted');
    const sparkleCrit = ref('sparkle', 'crit_dmg');

    function capture(frame: StatFrame, revision: number): ResolvedContribution {
      const value = frame.read(sparkleCrit);
      return {
        ...effect('sparkle-skill', 'archer', 'crit_dmg', 'sparkle'),
        operation: 'add', layer: 'converted', value: value * 0.24 + 0.45,
        snapshot: { revision, reads: [{ ...sparkleCrit, value }] },
      };
    }

    const snapshot = capture(evaluateStats(seeds), 1);
    const before = evaluateStats(seeds, [snapshot]);
    expect(before.read(ref('archer', 'crit_dmg'))).toBeCloseTo(1.31, 12);
    const intervening = evaluateStats(seeds, [snapshot, blessing]);
    expect(intervening.read(sparkleCrit)).toBe(2);
    expect(intervening.read(ref('archer', 'crit_dmg'))).toBeCloseTo(1.31, 12);
    expect(intervening.explain(ref('archer', 'crit_dmg')).contributions[0]).toMatchObject({
      id: 'sparkle-skill', snapshot: { revision: 1, reads: [{ value: 1.5 }] },
    });

    const refreshed = evaluateStats(seeds, [capture(intervening, 3), blessing]);
    expect(refreshed.read(ref('archer', 'crit_dmg'))).toBeCloseTo(1.43, 12);
    expect(refreshed.explain(ref('archer', 'crit_dmg')).contributions).toMatchObject([{
      id: 'sparkle-skill', snapshot: { revision: 3, reads: [{ value: 2 }] },
    }]);
    expect(evaluateStats(seeds, [blessing]).read(ref('archer', 'crit_dmg'))).toBe(0.5);
    expect(before.read(ref('archer', 'crit_dmg'))).toBeCloseTo(1.31, 12);
  });
});
