import { expect, it } from 'vitest';
import { createScenarioDefinition } from '../../src/battle/scene.js';
import { applyAttackDamage, BattleState, enterPhase, finishRecovery, recoverableHp } from '../../src/battle/state.js';
import type { Modifier } from '../../src/battle/types.js';

function fixture(debt = false, phases = false) {
  const definition = createScenarioDefinition('elation-moc');
  const wave = definition.nextWaves![0]!;
  const unit = wave.entities[0]!;
  const id = unit.id;
  const state = new BattleState({ ...definition, entities: [definition.entities[0]!,
    { ...unit, phaseHp: phases ? [1000] : [], stats: { ...unit.stats, hp: { mode: 'split', white: 1000, convertible: 1000, converted: 0 } } }] });
  const effect = wave.opening!.find(e => e.kind === 'modifier' && e.modifier.repeatRecovery);
  if (effect?.kind !== 'modifier') throw new Error('Missing invasion');
  const actor = definition.entities[0]!.id;
  const limit: Modifier = { id: 'limit', key: 'limit', name: '负债', source: actor, holder: id,
    damageSuppression: { fraction: .25, carryLimit: .1 } };
  state.effects('open', [effect, ...(debt ? [{ kind: 'modifier' as const, modifier: limit }] : [])]);
  const entity = () => state.current().entities.get(id)!;
  const hit = (amount: number, elation = false) => state.commit('hit', (draft, publish) =>
    applyAttackDamage(draft, id, amount, actor, publish, false, undefined, 'attack', elation));
  const end = () => state.commit('end', (draft, publish) => finishRecovery(draft, 'attack', publish));
  return { entity, hit, end, state, id, limit, cap: () => recoverableHp(state.current().modifiers.values(), entity()) };
}

it('无负债时吞掉同攻击溢出，普通伤害第二次复活至一半，跨线后死亡', () => {
  const { entity, hit, end, cap, state, id } = fixture();
  const gauge = state.current().timeline.gauge(id);
  expect(hit(2000).some(e => e.kind === 'entityDied')).toBe(false);
  expect(entity().hp).toBe(0);
  expect(hit(300)).toEqual([]);
  end();
  expect(state.current().timeline.gauge(id)).toBe(gauge);
  expect(entity().hp).toBe(1000);
  hit(83);
  expect(entity().hp).toBe(834);
  expect(cap()).toBeCloseTo(917);
  hit(5000);
  end();
  expect(entity().hp).toBe(500);
  hit(140);
  expect(entity().hp).toBe(220);
  expect(cap()).toBeCloseTo(360);
  expect(hit(500).filter(e => e.kind === 'entityDied')).toHaveLength(1);
  expect(end()).toEqual([]);
  expect(entity().hp).toBe(0);
});

it('混合伤害恰好压到阈值时不再复活', () => {
  const { hit, end } = fixture();
  hit(1000);
  end();
  hit(100, true);
  const facts = hit(300);
  expect(facts.some(e => e.kind === 'entityDied')).toBe(true);
  expect(end()).toEqual([]);
});

it('欢愉额外流失单独记账，不能重复产生负债，转阶段负债封顶', () => {
  const { hit, end, entity, state, id, cap } = fixture(true, true);
  expect(hit(1500).some(e => e.kind === 'phaseDepleted')).toBe(true);
  expect(end()).toEqual([]);
  state.commit('phase', (draft, publish) => enterPhase(draft, id, publish));
  expect(entity().hp).toBe(900);
  hit(900);
  end();
  expect(entity().hp).toBeCloseTo(675);
  const facts = hit(100, true);
  expect(facts.filter(f => f.kind === 'hpChanged').map(f => [f.hp?.kind, f.amount])).toEqual([
    ['damage', -100], ['convertedLoss', -300],
  ]);
  expect(entity().hp).toBeCloseTo(275);
  expect(cap()).toBeCloseTo(350);
  expect(entity().maxHp).toBe(1000);
  expect(hit(1000, true).some(e => e.kind === 'entityDied')).toBe(true);
});

it('拒绝无效压制参数且不污染状态', () => {
  const { state, limit } = fixture();
  const before = state.current();
  expect(() => state.effects('bad', [{ kind: 'modifier', modifier: { ...limit,
    damageSuppression: { fraction: NaN, carryLimit: .1 } } }])).toThrow();
  expect(state.current()).toBe(before);
});
