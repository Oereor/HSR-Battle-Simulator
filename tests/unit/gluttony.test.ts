import { BattleRuntime } from '../../src/battle/runtime.js';
import { summarizeAttackDamage } from '../../src/battle/presentation.js';
import { continuePostActions } from '../fixtures/battle-input.js';
import { gluttony } from '../../src/battle/profiles/gluttony.js';
import { damageCredit } from '../../src/battle/recovery.js';
import { expect, it } from 'vitest';
import { createScenarioDefinition } from '../../src/battle/scene.js';
import { applyAttackDamage, BattleState, enterPhase, finishRecovery, recoverableHp } from '../../src/battle/state.js';
import type { Modifier } from '../../src/battle/types.js';

function fixture(debt = false, phases = false, level: 1 | 2 | 3 = 3, max = 1250) {
  const definition = createScenarioDefinition('elation-moc');
  const wave = definition.nextWaves![0]!;
  const unit = wave.entities[0]!;
  const id = unit.id;
  const state = new BattleState({ ...definition, entities: [definition.entities[0]!,
    { ...unit, phaseHp: phases ? [1000] : [], stats: { ...unit.stats, hp: { mode: 'split', white: max, convertible: max, converted: 0 } } }] });
  const effect = wave.opening!.find(e => e.kind === 'modifier' && e.modifier.repeatRecovery);
  if (effect?.kind !== 'modifier') throw new Error('Missing invasion');
  const actor = definition.entities[0]!.id;
  const limit: Modifier = { id: 'limit', key: 'limit', name: '负债', source: actor, holder: id,
    damageSuppression: { fraction: .25, carryLimit: .1 } };
  state.effects('open', [{ kind: 'modifier', modifier: gluttony(id, level) }, ...(debt ? [{ kind: 'modifier' as const, modifier: limit }] : [])]);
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
  hit(1250);
  end();
  hit(100, true);
  const facts = hit(300);
  expect(facts.some(e => e.kind === 'entityDied')).toBe(true);
  expect(end()).toEqual([]);
});

it('欢愉额外流失单独记账，不能重复产生负债，转阶段负债封顶', () => {
  const { hit, end, entity, state, id, cap } = fixture(true, true, 3, 1000);
  expect(hit(1500).some(e => e.kind === 'phaseDepleted')).toBe(true);
  expect(end()).toEqual([]);
  state.commit('phase', (draft, publish) => enterPhase(draft, id, publish));
  expect(entity().hp).toBe(900);
  hit(900);
  end();
  expect(entity().hp).toBeCloseTo(972);
  const facts = hit(100, true);
  expect(facts.filter(f => f.kind === 'hpChanged').map(f => [f.hp?.kind, f.amount])).toEqual([
    ['damage', -100], ['convertedLoss', -300],
  ]);
  expect(entity().hp).toBeCloseTo(572);
  expect(cap()).toBeCloseTo(647);
  expect(entity().maxHp).toBe(1440);
  expect(hit(1000, true).some(e => e.kind === 'entityDied')).toBe(true);
});

it('拒绝无效压制参数且不污染状态', () => {
  const { state, limit } = fixture();
  const before = state.current();
  expect(() => state.effects('bad', [{ kind: 'modifier', modifier: { ...limit,
    damageSuppression: { fraction: NaN, carryLimit: .1 } } }])).toThrow();
  expect(state.current()).toBe(before);
});

it.each([
  [1, 200, 400], [2, 400, 720], [3, 800, 1440],
] as const)('等级 %i 按阶段数创建新血条，仅 I 允许同次攻击继续', (level, single, multi) => {
  for (const phases of [false, true]) {
    const { hit, end, entity, state, id } = fixture(false, phases, level, 1000);
    if (phases) {
      hit(1000);
      state.commit('phase', (draft, publish) => enterPhase(draft, id, publish));
    }
    const first = hit(5000);
    expect(first.some(f => f.kind === 'entityDied' || f.kind === 'phaseDepleted')).toBe(false);
    const max = phases ? multi : single;
    expect(entity().hp).toBe(level === 1 ? max : 0);
    hit(10, true);
    end();
    expect(entity().maxHp).toBe(max);
    expect(entity().hp).toBe(level === 1 ? max - 20 : max);
    hit(10, true);
    expect(entity().hp).toBe(max - (level === 2 ? 20 : 40));
  }
});

it.each([[2, false, 500000], [3, true, 250000]] as const)(
  'Wiki 等级 %i，欢愉=%s，500 万溢出分摊为 %i 实际伤害与余量流失', (level, elation, direct) => {
    const { hit, end, entity, state } = fixture(false, false, level, level === 2 ? 2500000 : 1250000);
    hit(5000000);
    end();
    expect(entity().hp).toBe(1000000);
    expect(damageCredit(state.current().modifiers.values(), entity(), 5000000, elation).creditedDamage).toBe(direct);
    const events = hit(5000000, elation);
    expect(events.filter(e => e.kind === 'hpChanged').map(e => e.amount)).toEqual([-direct, direct - 1000000]);
    expect(events.filter(e => e.kind === 'entityDied')).toHaveLength(1);
  });

it.each([1, 2, 3] as const)('等级 %i 在实际攻击边界处理多段、击杀回能与伤害统计', level => {
  const split = (value: number) => ({ mode: 'split' as const, white: value, convertible: value, converted: 0 });
  const stats = { hp: split(1000), spd: split(100), atk: split(100), def: split(100) };
  const battle = new BattleRuntime({
    id: 'recovery-test', version: '1', points: 0, pointLimit: 5,
    entities: [
      { id: 'hero', profile: 'hero', name: 'hero', path: 'Elation', team: 'ally', slot: 1, level: 80,
        energyMax: 100, initialEnergy: 0, stats },
      { id: 'dummy', profile: 'dummy', name: 'dummy', team: 'enemy', slot: 1, level: 80, natural: false, stats },
    ],
    profiles: [{ id: 'dummy', skills: [] }, { id: 'hero', skills: [
      { id: 'basic', category: 'basic', name: 'test', plan: () => [{ kind: 'attack', attack: {
        actor: 'hero', label: 'hit', element: 'fire', category: 'basic', trueDamage: true,
        hits: [5000, 20].map(flat => ({ targets: ['dummy'], flat, crit: false })),
      } }] },
    ] }],
    opening: [{ kind: 'modifier', modifier: gluttony('dummy', level) }],
  });
  const start = battle.advance();
  battle.submit(start.window!.id, 'basic');
  const after = continuePostActions(battle);
  expect(after.entities.find(e => e.definition.id === 'hero')?.energy).toBe(0);
  expect(after.entities.find(e => e.definition.id === 'dummy')?.hp).toBe([0, 160, 400, 800][level]);
  expect(summarizeAttackDamage(battle.history())[0]!.total).toBe(level === 1 ? 5020 : 5000);
  battle.submit(after.window!.id, 'basic');
  const result = continuePostActions(battle);
  expect(result.entities.find(e => e.definition.id === 'hero')?.energy).toBe(level === 3 ? 0 : 10);
  expect(summarizeAttackDamage(battle.history())[1]!.total).toBe([0, 80, 200, 400][level]);
});

it('部件命中沿用宿主的新条、压制和截断，部件护盾先吸收', () => {
  const { state, id, entity, end, limit } = fixture();
  const base = { ...entity().definition };
  delete base.phaseHp;
  state.effects('part', [{ kind: 'spawn', entity: { ...base, id: 'part', slot: 2, hpOwner: id } }]);
  const part = () => state.current().entities.get('part')!;
  const strike = () => state.commit('part-hit', (draft, publish) =>
    applyAttackDamage(draft, 'part', 5000, limit.source, publish, false, undefined, 'attack', true));
  expect(strike().some(e => e.kind === 'entityDied')).toBe(false);
  end();
  expect(part()).toMatchObject({ hp: 1000, maxHp: 1000 });
  expect(entity().hp).toBe(part().hp);
  state.effects('shield', [{ kind: 'modifier', modifier: {
    id: 'shield', key: 'shield', name: '盾', holder: 'part', source: id, hpShield: 20,
  } }]);
  expect(damageCredit(state.current().modifiers.values(), part(), 5000, true).creditedDamage).toBe(270);
  state.effects('weaker-shield', [{ kind: 'modifier', modifier: {
    id: 'other', key: 'other', name: '另一护盾', holder: 'part', source: 'part', hpShield: 15,
  } }]);
  expect(damageCredit(state.current().modifiers.values(), part(), 5000, true).creditedDamage).toBe(270);
  const facts = strike();
  expect(facts.find(e => e.hp?.kind === 'damage' && e.target === 'part')?.hp?.absorbed).toBe(20);
  expect(facts.filter(e => e.kind === 'entityDied')).toHaveLength(1);
  expect(facts.find(f => f.hp?.kind === "convertedLoss")?.amount).toBe(-750);
  expect(part().departed).toBe(true);
});

it('无攻击上下文立即续接，锁血中的固定伤害不能产生溢出统计', () => {
  const { state, id, entity, hit, end, limit } = fixture();
  const fixed = () => state.effects('fixed', [{ kind: 'fixedDamage', source: limit.source,
    target: id, amount: 5000, includeOverkill: true }]);
  hit(1250);
  expect(fixed()).toEqual([]);
  end();
  expect(fixed().filter(f => f.kind === 'fixedDamage').map(f => f.amount)).toEqual([500]);
  expect(entity().hp).toBe(500);
});
