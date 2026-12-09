import { describe, expect, it } from 'vitest';
import {
  createStatSeedFromPropertyContributions, evaluateStats, StatError,
} from '../../src/index.js';
import type { PropertyContribution, StatKey } from '../../src/index.js';
import fixture from '../fixtures/database-static-stats.json' with { type: 'json' };

describe('HSR-Database 静态贡献适配', () => {
  it('与上游未格式化属性一致，保留四项白值与来源', () => {
    const seed = createStatSeedFromPropertyContributions('sample', fixture.properties);
    const frame = evaluateStats([seed]);
    for (const stat of ['hp', 'atk', 'def', 'spd'] as const) {
      expect(frame.read({ entity: 'sample', stat, view: 'white' })).toBe(fixture.expected.white[stat]);
    }
    const expected = fixture.expected.effective satisfies Partial<Record<StatKey, number>>;
    const stats = ['hp', 'atk', 'def', 'spd', 'crit_rate', 'crit_dmg', 'effect_res', 'quantum_dmg'] as const;
    for (const stat of stats) {
      expect(frame.read({ entity: 'sample', stat, view: 'effective' })).toBe(expected[stat]);
      expect(seed.stats[stat]).toMatchObject({ mode: 'split', converted: 0 });
    }
    const crit = frame.explain({ entity: 'sample', stat: 'crit_rate', view: 'effective' });
    expect(crit.seed).toMatchObject({
      sources: [
        { propertyType: 'CriticalChanceBase', bucket: 'direct', source: 'avatar', value: 0.05 },
        { propertyType: 'CriticalChanceBase', bucket: 'direct', source: 'relicSet', sourceId: '309:2', value: 0.08 },
      ],
    });
    expect(crit.contributions).toEqual([]);
    expect(crit.value).toBe(0.13);
    expect(frame.read({ entity: 'sample', stat: 'effect_res', view: 'effective' })).toBe(0);
    expect(() => frame.read({ entity: 'sample', stat: 'effect_hit', view: 'effective' })).toThrow('missing stat seed');
  });

  it('百分比乘原白值，来源记录不会重复累加', () => {
    const seed = createStatSeedFromPropertyContributions('sample', fixture.properties);
    const frame = evaluateStats([seed], [{
      id: 'attack-up', source: { effectId: 'attack-up', instanceId: 'attack-up:1' },
      target: { entity: 'sample', stat: 'atk' }, layer: 'convertible', operation: 'whiteRatio', value: 0.2,
    }]);
    const { white, effective } = fixture.expected;
    expect(frame.read({ entity: 'sample', stat: 'atk', view: 'effective' })).toBe(effective.atk + white.atk * 0.2);
  });

  const property = { propertyType: 'BaseAttack', value: 100, source: 'avatar', sourceId: 'sample' };

  it.each([
    ['未知属性', { propertyType: 'ConditionalSkillBoost' }, 'properties[0].propertyType'],
    ['未知原型键', { propertyType: '__proto__' }, 'properties[0].propertyType'],
    ['非有限值', { value: Number.NaN }, 'properties[0].value'],
    ['缺失来源 ID', { sourceId: '' }, 'properties[0].sourceId'],
  ] satisfies readonly [string, Partial<PropertyContribution>, string][])('拒绝%s', (_name, override, message) => {
    expect(() => createStatSeedFromPropertyContributions('sample', [{ ...property, ...override }])).toThrow(message);
  });

  it('区分已知白值为零与缺失白值', () => {
    const delta = { ...property, propertyType: 'AttackDelta', value: 12 };
    const known = createStatSeedFromPropertyContributions('sample', [{ ...property, value: 0 }, delta]);
    expect(known.stats.atk).toMatchObject({ white: 0, convertible: 12 });
    expect(() => createStatSeedFromPropertyContributions('sample', [delta])).toThrow('white');
  });

  it('报告汇总溢出或最终战斗外数值溢出', () => {
    const huge = { ...property, value: Number.MAX_VALUE };
    expect(() => createStatSeedFromPropertyContributions('sample', [huge, huge])).toThrow('properties[1].base');
    expect(() => createStatSeedFromPropertyContributions('sample', [
      huge, { ...property, propertyType: 'AttackAddedRatio', value: 1 },
    ])).toThrow(StatError);
  });
});
