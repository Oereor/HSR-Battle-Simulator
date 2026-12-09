import { describe, expect, it, vi } from 'vitest';
import { evaluateStats, StatError } from '../../src/index.js';
import type { LiveContribution, ResolvedContribution, SplitStatSeed } from '../../src/index.js';
import { add, effect, ref, seed, split } from '../fixtures/stat-inputs.js';

const input = seed('actor', {
  atk: split(1500, 50, 1000),
  spd: split(134.25, 0, 100),
  crit_rate: split(0.95, 0.05),
  crit_dmg: split(0.5),
});

describe('面板属性视图', () => {
  it('分开白值、百分比加减、固定修正和转化所得', () => {
    const frame = evaluateStats([input], [
      { ...add('attack', 'actor', 'atk', 0.12), operation: 'whiteRatio' },
      { ...add('decrease', 'actor', 'atk', -0.08), operation: 'whiteRatio' },
      add('flat', 'actor', 'atk', 200),
      add('transfer', 'actor', 'atk', 75, 'converted'),
      { ...add('speed', 'actor', 'spd', 0.125), operation: 'whiteRatio' },
      add('crit', 'actor', 'crit_rate', 0.1),
    ]);
    expect(frame.read(ref('actor', 'atk', 'white'))).toBe(1000);
    expect(frame.read(ref('actor', 'atk', 'convertible'))).toBe(1740);
    expect(frame.read(ref('actor', 'atk', 'converted'))).toBe(125);
    expect(frame.read(ref('actor', 'atk'))).toBe(1865);
    expect(frame.read(ref('actor', 'spd'))).toBe(146.75);
    expect(frame.read(ref('actor', 'crit_rate'))).toBeCloseTo(1.1, 12);
    expect(frame.explain(ref('actor', 'atk', 'convertible')).contributions).toMatchObject([
      { id: 'attack', operation: 'whiteRatio', value: 0.12, amount: 120 },
      { id: 'decrease', operation: 'whiteRatio', value: -0.08, amount: -80 },
      { id: 'flat', operation: 'add', value: 200, amount: 200 },
    ]);
  });

  it('允许使用仅有总值的种子并区分缺失、零与白值', () => {
    const total = seed('manual', { atk: { mode: 'total', effective: 4972 }, crit_rate: { mode: 'total', effective: 0 } });
    const frame = evaluateStats([total]);
    expect(frame.read(ref('manual', 'atk'))).toBe(4972);
    expect(frame.read(ref('manual', 'crit_rate'))).toBe(0);
    expect(() => frame.read(ref('manual', 'atk', 'white'))).toThrow('missing white value');
    expect(() => frame.read(ref('manual', 'atk', 'convertible'))).toThrow('needs a split seed');
    expect(() => frame.read(ref('manual', 'atk', 'converted'))).toThrow('needs a split seed');
    expect(() => frame.read(ref('manual', 'def'))).toThrow('stats["manual"].def');
    expect(() => evaluateStats([total], [add('flat', 'manual', 'atk', 20)])).toThrow('needs a split seed');
  });

  it('读取不触发公式，面板保留构造时的输入和贡献来源', () => {
    const initial: SplitStatSeed = { mode: 'split', white: 1000, convertible: 1500, converted: 0 };
    const raw = { ...initial };
    const increase = { ...add('flat', 'actor', 'atk', 10), target: { entity: 'actor', stat: 'atk' as const } };
    const rule = vi.fn(() => 2);
    const frame = evaluateStats([seed('actor', { atk: raw })], [increase], [{
      ...effect('transfer', 'actor', 'atk'), stage: 'conversion', reads: [], evaluate: rule,
    }]);
    increase.value = 99;
    increase.target.entity = 'other';
    raw.convertible = 0;
    expect(frame.read(ref('actor', 'atk'))).toBe(1512);
    expect(frame.explain(ref('actor', 'atk'))).toMatchObject({
      seed: initial, contributions: [{ amount: 10, target: { entity: 'actor' } }, { amount: 2 }],
    });
    expect(Object.isFrozen(frame.explain(ref('actor', 'atk')).contributions[0]?.target)).toBe(true);
    expect(rule).toHaveBeenCalledTimes(1);
  });
});

describe('属性转化与求值顺序', () => {
  it('跨实体读取多个已汇总输入，普通转化跳过转化所得', () => {
    const ancestry = [
      seed('first', { atk: split(1500, 500, 1000) }),
      seed('second', { spd: split(150, 50, 100) }),
      seed('target', { atk: split(2000, 0, 1000) }),
    ];
    const rules: LiveContribution[] = [
      {
        ...effect('second-transfer', 'target', 'atk', 'second'),
        stage: 'conversion',
        reads: [ref('second', 'spd', 'convertible'), ref('first', 'atk', 'white')],
        evaluate: ([speed = 0, attackBase = 0]) => Math.min(3, Math.floor((speed - 100) / 10)) * attackBase * 0.005,
      },
      {
        ...effect('first-transfer', 'target', 'atk', 'first'),
        stage: 'conversion',
        reads: [ref('first', 'atk', 'convertible')],
        evaluate: ([attack = 0]) => attack * 0.2 + 100,
      },
    ];
    const contributions = [add('boost-b', 'first', 'atk', 200), add('boost-a', 'first', 'atk', 100)];
    const frame = evaluateStats(ancestry, contributions, rules);
    const trace = frame.explain(ref('target', 'atk'));
    expect(trace.value).toBe(2475);
    expect(trace.contributions).toMatchObject([
      { id: 'first-transfer', layer: 'converted', amount: 460, reads: [{ value: 1800 }] },
      { id: 'second-transfer', layer: 'converted', amount: 15, reads: [{ value: 150 }, { value: 1000 }] },
    ]);
    const reordered = evaluateStats(ancestry.toReversed(), contributions.toReversed(), rules.toReversed());
    expect(reordered.explain(ref('target', 'atk'))).toEqual(trace);
  });

  it('同一属性互相转化时，两边都读取各自的先前可转化部分', () => {
    const actors = [seed('a', { atk: split(100) }), seed('b', { atk: split(200) })];
    const frame = evaluateStats(actors, [], [
      { ...effect('a-to-b', 'b', 'atk'), stage: 'conversion', reads: [ref('a', 'atk', 'convertible')], evaluate: ([atk = 0]) => atk * 0.5 },
      { ...effect('b-to-a', 'a', 'atk'), stage: 'conversion', reads: [ref('b', 'atk', 'convertible')], evaluate: ([atk = 0]) => atk * 0.5 },
    ]);
    expect(frame.read(ref('a', 'atk'))).toBe(200);
    expect(frame.read(ref('b', 'atk'))).toBe(250);
  });

  const after: LiveContribution = {
    ...effect('overflow', 'actor', 'crit_dmg'), stage: 'afterConversion',
    reads: [ref('actor', 'crit_rate')], evaluate: () => 0.1,
  };
  const writesCrit: LiveContribution = {
    ...effect('write-crit', 'actor', 'crit_rate'), stage: 'afterConversion',
    reads: [], evaluate: () => 0.1,
  };

  it.each(['effective', 'converted'] as const)('拒绝后续同批读取并写入的 %s 依赖', view => {
    const rule = { ...after, reads: [ref('actor', 'crit_rate', view)] };
    for (const rules of [[rule, writesCrit], [writesCrit, rule]]) {
      expect(() => evaluateStats([input], [], rules)).toThrow('same-stage dependency on stats["actor"].crit_rate');
    }
  });

  it('同批写入不影响可转化视图，也不会匹配不同实体的同名属性', () => {
    const frame = evaluateStats([input, seed('other', { crit_rate: split(0.8) })], [], [
      { ...after, reads: [ref('actor', 'crit_rate', 'convertible'), ref('other', 'crit_rate')], evaluate: ([a = 0, b = 0]) => a + b },
      writesCrit,
    ]);
    expect(frame.read(ref('actor', 'crit_dmg'))).toBeCloseTo(2.25, 12);
  });

  it('拒绝普通实时转化读取最终面板', () => {
    expect(() => evaluateStats([input], [], [{ ...after, stage: 'conversion' }]))
      .toThrow('ordinary conversion may only read white or convertible');
  });
});

describe('无效输入', () => {
  it('拒绝重复实体与跨两组的重复贡献 ID', () => {
    expect(() => evaluateStats([input, input])).toThrow('duplicate entity actor');
    expect(() => evaluateStats([input], [add('duplicate', 'actor', 'atk', 10)], [{
      ...effect('duplicate', 'actor', 'atk'), stage: 'conversion', reads: [], evaluate: () => 0,
    }])).toThrow('duplicate contribution duplicate');
  });

  it('拒绝白值缩放需要的白值缺失，并验证不可作白值的属性', () => {
    const ratio: ResolvedContribution = { ...add('ratio', 'actor', 'atk', 0.2), operation: 'whiteRatio' };
    expect(() => evaluateStats([seed('actor', { atk: split(1500) })], [ratio])).toThrow('missing white value');
    expect(() => evaluateStats([seed('actor', { crit_rate: split(0.8, 0, 1) })]))
      .toThrow('only HP, ATK, DEF and SPD have white values');
  });

  it('拒绝公式非有限输出，并说明公式异常的来源', () => {
    const rule: LiveContribution = {
      ...effect('bad-formula', 'actor', 'atk'), stage: 'conversion', reads: [], evaluate: () => Infinity,
    };
    expect(() => evaluateStats([input], [], [rule])).toThrow('contributions["bad-formula"] stats["actor"].atk.amount');
    const cause = new Error('bad effect inputs');
    const throwing = { ...rule, evaluate: () => { throw cause; } };
    expect(() => evaluateStats([input], [], [throwing])).toThrow(expect.objectContaining({
      name: 'StatError', cause,
    }));
  });

  it('拒绝非有限输入和面板溢出', () => {
    expect(() => evaluateStats([seed('actor', { atk: split(NaN) })])).toThrow('stats["actor"].atk.convertible');
    expect(() => evaluateStats([input], [add('impossible', 'actor', 'atk', -Infinity)])).toThrow('impossible');
    expect(() => evaluateStats([seed('actor', { atk: split(Number.MAX_VALUE, Number.MAX_VALUE) })]))
      .toThrow('stats["actor"].atk.effective');
  });

  it('拒绝缺失的跨实体读取和未初始化的目标属性', () => {
    const rule: LiveContribution = {
      ...effect('missing-source', 'actor', 'atk'), stage: 'conversion',
      reads: [ref('unknown', 'atk', 'convertible')], evaluate: () => 0,
    };
    expect(() => evaluateStats([input], [], [rule])).toThrow('reads[0] stats["unknown"].atk');
    expect(() => evaluateStats([input], [add('missing-target', 'actor', 'def', 10)])).toThrow('stats["actor"].def');
  });

  it('在普通 JavaScript 入口拒绝未知属性和稀疏数组', () => {
    expect(() => Reflect.apply(evaluateStats, undefined, [[{ entity: 'actor', stats: { unknown: split(1) } }]]))
      .toThrow('unknown stat');
    expect(() => Reflect.apply(evaluateStats, undefined, [Array(1)])).toThrow(StatError);
    const frame = evaluateStats([input]);
    expect(() => Reflect.apply(frame.read, frame, [{ entity: 'actor', stat: 'atk', view: 'unknown' }]))
      .toThrow('read.view');
  });
});
