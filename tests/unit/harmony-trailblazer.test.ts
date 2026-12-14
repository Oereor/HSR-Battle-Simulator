import { expect, it } from 'vitest';
import data from '../../src/battle/data/break-moc.json' with { type: 'json' };
import { harmonyTrailblazerDefinition as character } from '../../src/battle/profiles/allies/harmony-trailblazer.js';
import type { PlayerData } from '../../src/battle/scene-types.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { BattleDamageTrace, BattleDefinition, EntityDefinition, Fact, Step } from '../../src/battle/types.js';
import { createStatSeedFromPropertyContributions } from '../../src/stat/database-seed.js';
import { continuePostActions } from '../fixtures/battle-input.js';

const build: PlayerData = { ...data.players.find(p => p.avatarId === character.avatarId) as PlayerData, id: 'dancer' };
const owner = build.id;
const rate = 1 + build.stats.sp_rate! + 0.25;
const white = (value: number) => ({ mode: 'split' as const, white: value, convertible: value, converted: 0 });

function scenario(steps: Step[] = [], count = 1, toughness = 60): BattleDefinition {
  const enemy: EntityDefinition = {
    id: 'foe', profile: 'foe', team: 'enemy', name: '敌人', slot: 1, level: 80,
    toughness, weaknesses: ['imaginary', 'fire'], natural: false,
    stats: { hp: white(1e7), def: white(1000), spd: white(100) },
  };
  const stats = { ...createStatSeedFromPropertyContributions(owner, build.properties).stats,
    crit_rate: { mode: 'split' as const, convertible: 0, converted: 0 } };
  return {
    id: 'trailblazer-test', version: '1', points: 3, pointLimit: 5,
    entities: [
      { id: owner, profile: owner, team: 'ally', name: '开拓者', slot: 1, level: 80, energyMax: 140, stats },
      { id: 'other', profile: 'other', team: 'ally', name: '测试队友', slot: 2, level: 80, natural: false,
        stats: { ...stats, break_dmg: { mode: 'split', convertible: 0, converted: 0 } } },
      enemy, ...Array.from({ length: count - 1 }, (_, i) => ({ ...enemy, id: 'foe' + i, slot: i + 2 })),
    ],
    profiles: [...character.profiles(build, undefined), { id: 'other', skills: [] }, { id: 'foe', skills: [] }],
    opening: [...character.passive!(build, undefined), ...steps],
  };
}

function cast(id: string, target: string): Step {
  const action = character.profiles(build, undefined)[0]!.skills.find(s => s.id === id)!;
  return { kind: 'skillUse', use: {
    actor: owner, skill: id, category: action.category, target,
    ...(action.pay ? { pay: action.pay } : {}), execute: view => action.plan(view, owner, target),
  } };
}

const attacks = (runtime: BattleRuntime) => runtime.history().filter(e => e.kind === 'damage')
  .map(e => e.detail as BattleDamageTrace);
const allyAttack: Step = { kind: 'attack', attack: {
  actor: 'other', element: 'fire', label: '测试攻击', category: 'skill',
  hits: [60, 30, 30].map(toughness => ({ targets: ['foe'], flat: 10, crit: false, toughness })),
} };

it('E6 战技六次随机弹射逐段回能，首段削韧翻倍，E1 只返第一次技能消耗', () => {
  const definition = scenario([cast('skill', 'foe'), cast('skill', 'foe')], 2, 600);
  const battle = new BattleRuntime(definition, { mode: 'observed' });
  let state = battle.advance();
  for (let i = 0; i < 12; i++) {
    expect(state.window?.label).toContain('弹射 ' + (i % 6 + 1));
    battle.submit(state.window!.id, i % 2 ? 'foe' : 'foe0');
    state = battle.advance();
  }
  expect(state.diagnostic).toBeUndefined();
  expect(state.points).toBe(2);
  expect(state.entities[0]!.energy).toBeCloseTo(14 * 6 * rate);
  const hits = attacks(battle).filter(h => h.kind === 'regular');
  expect(hits.map(h => h.toughness.base)).toEqual([60, 15, 15, 15, 15, 15, 15, 60, 15, 15, 15, 15, 15, 15]);
  expect(new Set(hits.map(hit => hit.attack)).size).toBe(2);
  expect(BattleRuntime.replay(definition, battle.exportReplay()).history()).toEqual(battle.history());
});

it.each([1, 2, 3, 4, 5])('场上 %i 个敌人时按存活数转化其他队友整次攻击，并动态共享可转模击破特攻', count => {
  const runtime = new BattleRuntime(scenario([...character.technique!(build, undefined),
    cast('ultimate', owner), allyAttack], count), { mode: 'seeded', seed: 1 });
  const state = runtime.advance();
  expect(state.diagnostic).toBeUndefined();
  const result = attacks(runtime).filter(h => h.kind === 'super-break');
  expect(result).toHaveLength(1);
  expect(result[0]).toMatchObject({
    provider: owner, scope: 'attack', actor: 'other', coefficient: 'settlement',
    result: { element: 'fire', conversionMultiplier: 1 + (7 - count) / 10, eligibleToughnessReduction: 60,
      breakEffect: expect.closeTo(0.6 + 0.15 * (build.stats.break_dmg! + 0.6), 8) },
  });
  expect(state.entities[0]!.energy).toBeCloseTo((5 + 11) * rate);
  expect(runtime.history().filter(e => e.label === 'toughnessBroken')).toHaveLength(1);
});

it('伴舞只跟随开拓者回合开始扣时，秘技和 E2 用各自的回合末时钟', () => {
  const runtime = new BattleRuntime(scenario([...character.technique!(build, undefined), cast('ultimate', owner)], 1, 600),
    { mode: 'seeded', seed: 2 });
  for (let turn = 1; turn <= 4; turn++) {
    const state = continuePostActions(runtime);
    expect(state.window?.kind).toBe('skill');
    const present = (key: string) => state.modifiers.some(m => m.holder === owner && m.key === key);
    expect(present('backup-dancer')).toBe(turn < 3);
    expect(state.modifiers.some(m => m.holder === 'other' && m.key === 'backup-dancer')).toBe(turn < 3);
    expect(present('harmony-technique')).toBe(turn <= 2);
    expect(present('harmony-charge')).toBe(turn <= 3);
    if (turn === 4) break;
    runtime.submit(state.window!.id, 'basic');
    const target = runtime.advance().window!;
    runtime.submit(target.id, 'foe');
  }
  expect(attacks(runtime).filter(h => h.kind === 'regular')).toHaveLength(3);
  expect(runtime.history().filter(e => e.label === 'pointsGained').map(e => (e.detail as Fact).actor)).toContain(owner);
});

it('队友击破触发天赋与额外推条，没有伴舞就没有超击破', () => {
  const definition = scenario([allyAttack]);
  const runtime = new BattleRuntime({ ...definition, entities: definition.entities.map(entity =>
    entity.id === 'foe' ? { ...entity, natural: true } : entity) }, { mode: 'seeded', seed: 1 });
  const state = runtime.advance();
  expect(state.entities[0]!.energy).toBeCloseTo(11 * rate);
  expect(attacks(runtime).some(h => h.kind === 'super-break')).toBe(false);
  const delays = runtime.history().filter(e => e.label === 'timelineAdjusted').map(e => e.detail as Fact);
  expect(delays.filter(e => e.target === 'foe').map(e => e.amount)).toEqual([2500, 3000]);
});

it('共享权限令伴舞可转化锁韧目标的潜在削韧，权限自身没有倍率', () => {
  const permission: Step = { kind: 'modifier', modifier: {
    id: 'permission', source: 'other', holder: 'foe', key: 'test', name: '测试结界', allowPreBreak: true,
  } };
  for (const enabled of [false, true]) {
    const base = scenario([permission, ...(enabled ? [cast('ultimate', owner)] : []), allyAttack]);
    const runtime = new BattleRuntime({ ...base, entities: base.entities.map(entity =>
      entity.id === 'foe' ? { ...entity, toughnessLocked: true } : entity) });
    const snapshot = runtime.advance();
    expect(snapshot.entities.find(e => e.definition.id === 'foe')?.toughness).toBe(60);
    const result = attacks(runtime).filter(h => h.kind === 'super-break');
    expect(result).toHaveLength(enabled ? 1 : 0);
    if (enabled) expect(result[0]?.result.eligibleToughnessReduction).toBe(120);
  }
});

it('终结技以自身为唯一选择目标，向通用技能监听公开友方目标', () => {
  const base = scenario();
  const runtime = new BattleRuntime({ ...base, entities: base.entities.map(entity => entity.id === owner
    ? { ...entity, initialEnergy: 140 } : entity) });
  const first = runtime.advance().window!;
  runtime.queueUltimate(owner, 'ultimate', first.id);
  const target = runtime.advance().window!;
  expect(target.options.map(o => o.id)).toEqual([owner]);
  runtime.submit(target.id, owner);
  const state = runtime.advance();
  expect(state.modifiers.filter(m => m.key === 'backup-dancer')).toHaveLength(2);
  expect(state.entities[0]!.energy).toBeCloseTo(5 * rate);
});
