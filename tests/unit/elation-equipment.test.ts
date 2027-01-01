import { expect, it } from 'vitest';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { BattleView, EntityDefinition, SkillCategory, Step } from '../../src/battle/types.js';
import type { EquipmentBehavior } from '../../src/battle/profiles/equipment.js';
import { elationCones, elationSets } from '../../src/battle/profiles/elation-equipment.js';
import { punchline } from '../../src/battle/profiles/elation.js';
import { buff, entity } from '../../src/battle/profiles/queries.js';

function run(gear: EquipmentBehavior[], steps: Step[], other: EquipmentBehavior[] = []) {
  const split = (convertible: number) => ({ mode: 'split' as const, convertible, converted: 0 });
  const entities = ['holder', 'ally', 'enemy'].map((id, i): EntityDefinition => ({
    id, name: id, profile: id, team: i === 2 ? 'enemy' : 'ally', slot: i + 1, level: 80,
    path: 'Elation', energyMax: 100, initialEnergy: 0,
    stats: { hp: { mode: 'total', effective: 100 }, spd: { mode: 'total', effective: 100 },
      crit_dmg: split(0.5), elation_dmg: split(0.4), crit_rate: split(0), sp_rate: split(0) },
  }));
  const runtime = new BattleRuntime({ id: 'gear', version: '1', entities, points: 5, pointLimit: 5,
    profiles: entities.map(({ id }) => ({ id, behaviors: id === 'holder' ? gear : id === 'ally' ? other : [],
      skills: [{ id: 'wait', name: 'Wait', category: 'basic', plan: () => [] }] })),
    opening: [...gear, ...other].flatMap(g => g.opening ?? []).concat(steps) }, { mode: 'observed' });
  const state = runtime.advance();
  expect(state.status, state.diagnostic).toBe('waiting');
}

const cast = (category: SkillCategory, target = 'holder'): Step => ({ kind: 'skillUse',
  use: { actor: 'holder', category, target, skill: category, execute: () => [] } });
const check = (fn: (v: BattleView) => void): Step => ({ kind: 'compute', run(v) { fn(v); return []; } });
const cone = (id: keyof typeof elationCones, params: number[]) =>
  elationCones[id]('holder', { id, rank: id === 21064 ? 5 : 1, level: 80, params });
function adjust(gear: EquipmentBehavior, view: BattleView, elation = true) {
  const hit = { targets: ['enemy'], ...(elation ? { elation: { skillMultiplier: 1, effectivePunchline: 20 } } : {}) };
  return gear.hit!({ attack: { actor: 'holder', label: 'test', category: 'basic', element: 'fire', hits: [hit] },
    hit, target: 'enemy' }, view, 'holder');
}

it('自身终结技三普攻解锁，魔法少女按笑点获得量跨消费累计', () => {
  const light = cone(23057, [0.18, 0.2, 20, 3]);
  const set = elationSets['129/4']('holder', [0.1, 5, 0.01, 10]);
  run([light, set], [cast('ultimate', 'ally'), cast('ultimate'), cast('basic'), cast('basic'), cast('ultimate'),
    check(v => expect(v.fieldResources?.[punchline]).toBe(20)),
    { kind: 'fieldResource', key: punchline, amount: -20 }, cast('basic'), cast('ultimate'), check(v => {
      expect(v.fieldResources?.[punchline]).toBe(20);
      expect(adjust(set, v).defenseIgnore).toBeCloseTo(0.18);
      expect(adjust(light, v).defenseIgnore).toBe(0.2);
      expect(adjust(set, v, false)).toEqual({});
    })]);
});

it('推流按支付次数累计，欢愉度高档暴伤替换低档', () => {
  const light = cone(23053, [0.48, 1, 3, 0.2, 4, 0.05, 4]);
  const set = elationSets['325/2']('holder', [0.08, 0.4, 0.8, 0.2, 0.32]);
  run([light, set], [{ kind: 'points', actor: 'holder', amount: -3 }, check(v => {
    expect(v.pointLimit).toBe(7);
    expect(v.stat('holder', 'crit_dmg')).toBeCloseTo(0.7);
    expect(v.stat('ally', 'elation_dmg')).toBeCloseTo(0.4);
  }), { kind: 'points', actor: 'holder', amount: -1 },
  { kind: 'compute', run: v => [buff(v, 'ally', 'test', 'test', 'holder', [{ stat: 'elation_dmg', amount: 0.2 }])] },
  check(v => {
    expect(v.stat('ally', 'elation_dmg')).toBeCloseTo(0.6);
    expect(v.stat('holder', 'crit_dmg')).toBeCloseTo(0.82);
    expect(adjust(light, v).defenseIgnore).toBe(0.2);
  })]);
});

it.each([true, false])('双推流独立触发，战技点上限仅在最后来源移除时扣回一次，同时清理 %s', together => {
  const high = elationCones[23053]('holder', { id: 23053, level: 80, rank: 5, params: [0.8, 1, 3, 0.36, 4, 0.09, 4] });
  const low = elationCones[23053]('ally', { id: 23053, level: 80, rank: 1, params: [0.48, 1, 3, 0.2, 4, 0.05, 4] });
  const remove = (...sources: string[]): Step => ({ kind: 'compute', run: view => [{ kind: 'batch',
    effects: view.modifiers.filter(m => sources.includes(m.source) && ['cone/23053', 'cone/23053/limit'].includes(m.key))
      .map(m => ({ kind: 'removeModifier', id: m.id, reason: 'test' })),
  }] });
  const verify = (limit: number, bonus: number) => check(view => {
    expect(view.pointLimit).toBe(limit);
    expect(view.stat('ally', 'elation_dmg')).toBeCloseTo(0.4 + bonus);
  });
  run([high], [
    verify(7, 0), { kind: 'points', actor: 'holder', amount: -4 }, verify(7, 0.36),
    { kind: 'points', actor: 'ally', amount: 4 }, { kind: 'points', actor: 'ally', amount: -4 }, verify(7, 0.36),
    ...(together ? [remove('holder', 'ally')] : [remove('holder'), verify(7, 0.2), remove('ally')]),
    verify(5, 0),
  ], [low]);
});

it('上上签固定回能与神的瞬息欢愉首波提前', () => {
  run([cone(23054, [0.18, 0.1, 0.3, 3, 0.12, 15]), elationSets['329/2']('holder', [0.06, 0.4, 0.4])],
    [cast('ultimate', 'ally'), check(v => {
      expect(entity(v, 'holder')?.energy).toBe(15);
      expect(entity(v, 'holder')?.ag).toBe(6000);
      expect(v.stat('holder', 'sp_rate')).toBe(0.12);
      expect(v.stat('ally', 'crit_dmg')).toBeCloseTo(0.8);
    })]);
});

it('欢愉易伤与伶人战技条件', () => {
  const light = cone(21064, [0.2, 0.1, 2]);
  run([light, elationSets['133/4']('holder', [0.16, 3, 10, 0.12, 3])],
    [cast('skill', 'ally'), check(v => expect(v.stat('ally', 'crit_dmg')).toBe(0.5)),
      { kind: 'modifier', modifier: { id: 'echo', source: 'ally', name: 'echo', key: 'elation/echo', holder: 'holder', stacks: 10 } },
      cast('skill', 'ally'), cast('elation', 'enemy'), check(v => {
        expect(v.stat('ally', 'crit_dmg')).toBeCloseTo(0.62);
        expect(v.stat('ally', 'elation_dmg')).toBeCloseTo(0.56);
        expect(adjust(light, v).vulnerabilities).toBe(0.1);
        expect(adjust(light, v, false)).toEqual({});
      })]);
});
