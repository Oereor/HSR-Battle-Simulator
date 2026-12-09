import { describe, expect, it } from 'vitest';
import { selectCriticalMultiplier } from '../../src/damage/critical.js';
import { assertDamageRequest, calculateDamage, DamageError, ordinaryEnemyBaseDefense } from '../../src/index.js';
import type { DamageRequest } from '../../src/index.js';
import { completeExample, neutral } from '../fixtures/requests.js';

describe('设计文档的理论用例', () => {
  it('分别求值 ATK 和 HP，再加固定伤害，得到 6100', () => {
    const result = calculateDamage(neutral({
      base: {
        mode: 'components',
        components: [
          { referenceValue: 3000, baseMultiplier: 1.2, name: 'ATK' },
          { referenceValue: 5000, baseMultiplier: 0.4, name: 'HP' },
        ],
        flat: [{ value: 500 }],
      },
    }));
    expect(result.base).toMatchObject({
      damage: 6100, flatTotal: 500, componentTotal: 5600,
      components: [{ name: 'ATK', damage: 3600 }, { name: 'HP', damage: 2000 }],
    });
    expect(result.damage).toBe(6100);
  });

  it('接收裂伤上限表达式的已求值伤害 1690', () => {
    // min(10000 × 0.24, 500 × 3.38) = 1690，表达式由调用者求值。
    const result = calculateDamage(neutral({ kind: 'dot', base: { mode: 'evaluated', value: 1690, name: '裂伤' } }));
    expect(result.base).toEqual({ mode: 'evaluated', damage: 1690, name: '裂伤' });
    expect(result.damage).toBe(1690);
  });

  it('原伤害 150% 和 110% 独立乘算', () => {
    const result = calculateDamage(neutral({ original: [{ value: 1.5 }, { value: 1.1 }] }));
    expect(result.original.multiplier).toBeCloseTo(1.65, 12);
    expect(result.boost.multiplier).toBe(1);
  });

  it('接收最新虚弱 20% 的已解析结果', () => {
    expect(calculateDamage(neutral({ effectiveWeaken: 0.2 })).weaken.multiplier).toBe(0.8);
  });

  it('过量减防抵消固定 DEF', () => {
    const result = calculateDamage(neutral({
      defense: { base: 1000, flat: [{ value: 500 }], reductions: [{ value: 1.2 }], ignores: [{ value: 0.2 }] },
    }));
    expect(result.defense.percentFactor).toBeCloseTo(-0.4, 12);
    expect(result.defense.effective).toBeCloseTo(100, 12);
  });

  it('只在普通敌人基础 DEF 辅助计算中限制等级', () => {
    expect(ordinaryEnemyBaseDefense(110)).toBe(1200);
    const result = calculateDamage(neutral({ attackerLevel: 110, defense: { base: 1200 } }));
    expect(result.defense.levelTerm).toBe(1300);
    expect(result.defense.multiplier).toBe(0.52);
  });

  it('在抗性低于 -100% 时返回截断前后数值', () => {
    const result = calculateDamage(neutral({
      resistance: { base: 0.2, reductions: [{ value: 1.5 }], penetrations: [{ value: 0.2 }] },
    }));
    expect(result.resistance).toMatchObject({ raw: -1.5, effective: -1, multiplier: 2 });
  });

  it('所有抗性修正完成后才截断', () => {
    const result = calculateDamage(neutral({
      resistance: { base: 0.2, boosts: [{ value: 1 }], penetrations: [{ value: 0.4 }] },
    }));
    expect(result.resistance.raw).toBeCloseTo(0.8, 12);
    expect(result.resistance.effective).toBeCloseTo(0.8, 12);
    expect(result.resistance.multiplier).toBeCloseTo(0.2, 12);
  });

  it('普通 DoT 使用独立且恒为 1 的暴击区', () => {
    const result = calculateDamage(neutral({
      kind: 'dot', critical: { mode: 'normal', didCrit: true, critDamage: 2, critRate: 1 },
    }));
    expect(result.critical).toMatchObject({ ordinaryMultiplier: 3, dotMultiplier: 1, selected: 'dot', multiplier: 1 });
    expect(result.damage).toBe(100);
  });

  it('DoT 系数扩展契约只选择独立乘区，常规接口拒绝特殊系数', () => {
    expect(selectCriticalMultiplier('dot', 3, 1.5)).toEqual({ selected: 'dot', multiplier: 1.5 });
    expect(selectCriticalMultiplier('skill', 3, 1.5)).toEqual({ selected: 'ordinary', multiplier: 3 });
    expect(() => assertDamageRequest({ ...neutral({ kind: 'dot' }), dotCritMultiplier: 1.5 }))
      .toThrow('request.dotCritMultiplier');
  });

  it('20% 和 30% 免伤独立乘算得到 0.56', () => {
    const result = calculateDamage(neutral({ reductions: [{ value: 0.2 }, { value: 0.3 }] }));
    expect(result.mitigation.reductionMultiplier).toBeCloseTo(0.56, 12);
    expect(result.mitigation.multiplier).toBeCloseTo(0.56, 12);
  });

  it('0.011 的普通免伤乘积乘以韧性区后触发共同下限', () => {
    const result = calculateDamage(neutral({ toughness: 'unbroken', reductions: [{ value: 0.989 }] }));
    expect(result.mitigation.reductionMultiplier).toBeCloseTo(0.011, 12);
    expect(result.mitigation.raw).toBeCloseTo(0.0099, 12);
    expect(result.mitigation).toMatchObject({ toughnessMultiplier: 0.9, multiplier: 0.01, floorApplied: true });
    expect(result.damage).toBe(1);
  });

  it('无韧性免伤时韧性与合并免伤系数均为 1', () => {
    expect(calculateDamage(neutral()).mitigation).toMatchObject({ toughnessMultiplier: 1, multiplier: 1 });
  });

  it('完整公式的理论伤害为 6480', () => {
    const result = calculateDamage(completeExample);
    expect(result.base.damage).toBe(6000);
    expect(result.critical.multiplier).toBe(2);
    expect(result.defense.multiplier).toBe(0.5);
    expect(result.resistance.multiplier).toBe(0.8);
    expect(result.mitigation.multiplier).toBe(0.9);
    expect(result.damage).toBe(6480);
  });
});

describe('边界与数学性质', () => {
  it('空修正列表保持恒等，固定加算可单独提供且允许抵消至零', () => {
    const result = calculateDamage(neutral({
      base: { mode: 'components', components: [], flat: [{ value: 10 }, { value: -10 }] },
      original: [], boosts: [], vulnerabilities: [], reductions: [],
    }));
    expect(result.damage).toBe(0);
    expect([result.original.multiplier, result.boost.multiplier, result.vulnerability.multiplier]).toEqual([1, 1, 1]);
  });

  it('同一参照的倍率加算累计后只应用一次', () => {
    const result = calculateDamage(neutral({
      kind: 'additional',
      base: {
        mode: 'components', flat: [{ value: -50 }],
        components: [{ referenceValue: 250, baseMultiplier: 1.4, multiplierBonuses: [{ value: 0.2 }, { value: 0.4 }] }],
      },
    }));
    expect(result.base).toMatchObject({ components: [{ multiplierBonusTotal: expect.closeTo(0.6, 12), multiplier: 2 }] });
    expect(result.damage).toBeCloseTo(450, 12);
  });

  it('仅暴击概率截断，命中结果始终由调用者给出', () => {
    const original = { mode: 'normal', didCrit: false, critDamage: 2, critRate: 1.3 } as const;
    const miss = calculateDamage(neutral({ critical: original }));
    expect(miss.critical).toMatchObject({ probability: 1, multiplier: 1, rule: { critRate: 1.3 } });
    const hit = calculateDamage(neutral({ critical: { ...original, mode: 'special', didCrit: true, critRate: -0.2 } }));
    expect(hit.critical).toMatchObject({ probability: 0, multiplier: 3 });
    expect(calculateDamage(neutral()).critical).toMatchObject({ probability: null, multiplier: 1 });
  });

  it('允许负固定防御，只截断最终有效防御', () => {
    const result = calculateDamage(neutral({ defense: { base: 10, flat: [{ value: -20 }] } }));
    expect(result.defense).toMatchObject({ raw: -10, effective: 0, multiplier: 1 });
  });

  it('允许负基础抗性及超过 100% 的合法抗性修正', () => {
    const result = calculateDamage(neutral({ resistance: { base: -0.2, boosts: [{ value: 1.4 }] } }));
    expect(result.resistance.raw).toBeCloseTo(1.2, 12);
    expect(result.resistance.effective).toBe(0.9);
    expect(result.resistance.multiplier).toBeCloseTo(0.1, 12);
  });

  it('免伤临界点两侧按原始合并值判断，其他乘区可进一步降低伤害', () => {
    const below = calculateDamage(neutral({ effectiveWeaken: 0.5, reductions: [{ value: 0.991 }], toughness: 'broken' }));
    const above = calculateDamage(neutral({ reductions: [{ value: 0.989 }], toughness: 'broken' }));
    expect(below.mitigation).toMatchObject({ floorApplied: true, multiplier: 0.01, toughnessMultiplier: 1 });
    expect(above.mitigation.floorApplied).toBe(false);
    expect(above.mitigation.multiplier).toBeCloseTo(0.011, 12);
    expect(below.damage).toBe(0.5);
  });

  it('基础伤害加倍时最终伤害加倍，结果保留小数', () => {
    const options = { original: [{ value: 1.1 }], resistance: { base: 0.3 }, toughness: 'unbroken' } satisfies Partial<DamageRequest>;
    const first = calculateDamage(neutral({ ...options, base: { mode: 'evaluated', value: 100 } }));
    const second = calculateDamage(neutral({ ...options, base: { mode: 'evaluated', value: 200 } }));
    expect(first.damage).toBeCloseTo(69.3, 12);
    expect(second.damage).toBeCloseTo(first.damage * 2, 12);
  });

  it('防御、抗性、免伤提高时伤害单调不增', () => {
    for (const modifiers of [
      [0, 500, 1000, 1500].map(base => ({ defense: { base } })),
      [-2, -1, 0, 0.9, 1.5].map(base => ({ resistance: { base } })),
      [0, 0.2, 0.8, 0.99, 1].map(value => ({ reductions: [{ value }] })),
    ]) {
      let previous = Number.POSITIVE_INFINITY;
      for (const override of modifiers) {
        const result = calculateDamage(neutral({ ...override, toughness: 'unbroken' }));
        expect(result.damage).toBeLessThanOrEqual(previous);
        expect(result.mitigation.multiplier).toBeGreaterThanOrEqual(0.01);
        previous = result.damage;
      }
    }
  });

  it('同类加算项及独立原伤害修正换序仅引入浮点差异', () => {
    const boosts = [{ value: 0.1 }, { value: 0.35 }, { value: 0.2 }];
    const original = [{ value: 1.3 }, { value: 1.1 }, { value: 1.5 }];
    const forward = calculateDamage(neutral({ boosts, original }));
    const reverse = calculateDamage(neutral({ boosts: boosts.toReversed(), original: original.toReversed() }));
    expect(forward.damage).toBeCloseTo(353.925, 12);
    expect(reverse.damage).toBeCloseTo(forward.damage, 12);
  });

  it('DoT 的伤害与普通暴击属性无关', () => {
    const normal = calculateDamage(neutral({ kind: 'dot' }));
    const withCrit = calculateDamage(neutral({ kind: 'dot', critical: { mode: 'special', didCrit: true, critRate: 10, critDamage: 50 } }));
    expect(withCrit.damage).toBe(normal.damage);
  });

  it('重复执行一致且不修改或共享调用者的分量对象', () => {
    const term = Object.freeze({ value: 0.2, name: '来源' });
    const request = Object.freeze(neutral({
      boosts: Object.freeze([term]),
      base: Object.freeze({
        mode: 'components',
        components: Object.freeze([Object.freeze({ referenceValue: 100, baseMultiplier: 1, multiplierBonuses: Object.freeze([term]) })]),
      }),
    }));
    const result = calculateDamage(request);
    expect(result).toEqual(calculateDamage(request));
    expect(result.boost.terms[0]).not.toBe(term);
    if (result.base.mode !== 'components') throw new Error('expected component result');
    expect(result.base.components[0]?.multiplierBonuses?.[0]).not.toBe(term);
    expect(request.boosts).toEqual([{ value: 0.2, name: '来源' }]);
  });
});

describe('运行时校验', () => {
  const invalid = [
    ['非法伤害类型', { kind: 'break' }, 'request.kind'],
    ['非法玩法', { mode: 'divergent-universe' }, 'request.mode'],
    ['非法等级', { attackerLevel: 0 }, 'request.attackerLevel'],
    ['非整数等级', { attackerLevel: 1.5 }, 'request.attackerLevel'],
    ['缺少必填数值', { defense: {} }, 'request.defense.base'],
    ['NaN', { defense: { base: NaN } }, 'request.defense.base'],
    ['正无穷', { resistance: { base: Infinity } }, 'request.resistance.base'],
    ['负无穷', { effectiveWeaken: -Infinity }, 'request.effectiveWeaken'],
    ['过量虚弱', { effectiveWeaken: 1.1 }, 'request.effectiveWeaken'],
    ['过量免伤', { reductions: [{ value: 1.1 }] }, 'request.reductions[0].value'],
    ['负易伤', { vulnerabilities: [{ value: -0.01 }] }, 'request.vulnerabilities[0].value'],
    ['负增伤', { boosts: [{ value: -0.01 }] }, 'request.boosts[0].value'],
    ['非法列表项目', { boosts: [null] }, 'request.boosts[0]'],
    ['稀疏列表', { boosts: Array<unknown>(1) }, 'request.boosts[0]'],
    ['无效名称', { original: [{ value: 1, name: 1 }] }, 'request.original[0].name'],
    ['禁暴附带参数', { critical: { mode: 'disabled', didCrit: true } }, 'request.critical.didCrit'],
    ['缺少暴击判定', { critical: { mode: 'normal', critDamage: 1 } }, 'request.critical.didCrit'],
    ['预求值冲突', { base: { mode: 'evaluated', value: 1, flat: [] } }, 'request.base.flat'],
    ['负参照', { base: { mode: 'components', components: [{ referenceValue: -1, baseMultiplier: 1 }] } }, 'request.base.components[0].referenceValue'],
    ['负基础倍率', { base: { mode: 'components', components: [{ referenceValue: 1, baseMultiplier: -1 }] } }, 'request.base.components[0].baseMultiplier'],
    ['负倍率加算', { base: { mode: 'components', components: [{ referenceValue: 1, baseMultiplier: 1, multiplierBonuses: [{ value: -0.1 }] }] } }, 'request.base.components[0].multiplierBonuses[0].value'],
  ] as const;

  it.each(invalid)('%s', (_name, override, path) => {
    expect(() => assertDamageRequest({ ...neutral(), ...override })).toThrow(path);
  });

  it('已类型化的公共计算入口仍验证运行时数据', () => {
    expect(() => calculateDamage(neutral({ attackerLevel: NaN }))).toThrow(DamageError);
    expect(() => ordinaryEnemyBaseDefense(-1)).toThrow('enemyLevel');
    const inherited = { __proto__: { boosts: ['invalid'] }, ...neutral() };
    expect(() => calculateDamage(inherited)).toThrow('request.boosts');
  });

  it('拒绝负基础伤害和会被截断掩盖的溢出', () => {
    expect(() => calculateDamage(neutral({ base: { mode: 'components', components: [], flat: [{ value: -1 }] } })))
      .toThrow('result.base.damage');
    expect(() => calculateDamage(neutral({ defense: { base: Number.MAX_VALUE, boosts: [{ value: 2 }] } })))
      .toThrow('result.defense.raw');
    expect(() => calculateDamage(neutral({ resistance: { base: Number.MAX_VALUE, boosts: [{ value: Number.MAX_VALUE }] } })))
      .toThrow('result.resistance.raw');
    expect(() => calculateDamage(neutral({ attackerLevel: Number.MAX_VALUE }))).toThrow('result.defense.levelTerm');
    expect(() => calculateDamage(neutral({ base: { mode: 'evaluated', value: Number.MAX_VALUE }, original: [{ value: 2 }] })))
      .toThrow('result.damage');
  });
});
