import { describe, expect, it } from 'vitest';
import source from '../src/battle/data/acheron-moc.json' with { type: 'json' };
import { BattleRuntime } from '../src/battle/runtime.js';
import type { PlayerData } from '../src/battle/scene-types.js';
import type { BattleDefinition, EntityDefinition, Fact, Step } from '../src/battle/types.js';
import { acheronOpening, acheronPassive, acheronProfile } from '../src/battle/profiles/allies/acheron.js';

const build = source.players.find(p => p.avatarId === 1308) as PlayerData;
const actor = build.id;
const dream = 'slashed-dream';
const spare = 'quadrivalent-ascendance';
const split = (white: number) => ({ mode: 'split' as const, white, convertible: white, converted: 0 });
const total = (effective: number) => ({ mode: 'total' as const, effective });
const unit = (id: string, team: 'ally' | 'enemy', slot: number): EntityDefinition => ({
  id, team, slot, name: id, profile: id, level: 80, natural: id === actor, toughness: team === 'enemy' ? 600 : 0,
  stats: { hp: split(50000), atk: split(100), def: split(500), spd: split(100),
    all_dmg: { mode: 'split', convertible: 0, converted: 0 }, break_efficiency: total(0), crit_rate: total(0), crit_dmg: total(1) },
});
const testDebuff = (holder: string): Step => ({
  kind: 'modifier', modifier: { id: 'd/' + holder, key: 'd', name: '负面', holder, source: 'ally', values: { debuff: 1 } },
});
function setup(opening: Step[] = [], second = false, immune = false): BattleDefinition {
  return {
    id: 'test', version: '1', entities: [unit(actor, 'ally', 1), unit('ally', 'ally', 2),
      { ...unit('a', 'enemy', 1), immuneToDebuffs: immune }, ...(second ? [unit('b', 'enemy', 2)] : [])],
    profiles: [acheronProfile(build), ...['a', 'b', 'ally'].map(id => ({ id, skills: [] }))],
    opening: [...acheronPassive(build), ...opening], points: 3, pointLimit: 5,
  };
}

function count(battle: BattleRuntime, key: string): number {
  return battle.inspectEntity(actor).resources.find(r => r.id === key)!.value;
}

function submit(battle: BattleRuntime, id: string) {
  const input = battle.advance().window;
  if (!input) throw new Error(battle.snapshot().diagnostic ?? '无输入');
  battle.submit(input.id, id);
}

describe('黄泉', () => {
  it('开场五层、全体秘技与同次多目标负面互不重复，普通回能不改变残梦', () => {
    const battle = new BattleRuntime(setup([
      testDebuff('a'), testDebuff('b'), testDebuff('a'), ...acheronOpening(build),
      { kind: 'energy', entity: actor, amount: 999 },
    ], true));
    const s = battle.advance();
    expect(s.window?.kind).toBe('skill');
    expect([count(battle, dream), count(battle, spare)]).toEqual([6, 1]);
    expect(battle.ultimateOptions()).toHaveLength(0);
    expect(s.modifiers.filter(m => m.key === 'crimson-knot').map(m => m.stacks)).toEqual([6]);
    expect(s.entities.filter(e => e.definition.team === 'enemy').map(e => e.toughness)).toEqual([540, 540]);
  });
  it('免疫使施加失败，自己的战技不触发奇缘追击，主副目标各四段独立伤害', () => {
    const battle = new BattleRuntime(setup([testDebuff('a')], true, true));
    submit(battle, 'skill');
    submit(battle, 'a');
    expect(battle.advance().points).toBe(2);
    expect(count(battle, dream)).toBe(6);
    expect(battle.history().filter(e => e.kind === 'damage')).toHaveLength(8);
  });
  it('队友攻击集真赤触发奇缘全体及六次弹射，黄泉回合开始重置次数', () => {
    const step: Step = { kind: 'attack', attack: { actor: 'ally', category: 'followUp',
      label: '队友', element: 'physical', hits: [{ targets: ['a'], flat: 100 }] } };
    const battle = new BattleRuntime(setup([step, step]));
    battle.advance();
    expect(battle.history().filter(e => e.kind === 'damage' && e.label === '黄泉·奇缘星魂')).toHaveLength(7);
    expect(count(battle, dream)).toBe(6);
    expect(count(battle, 'ex-rank-attacks')).toBe(1);
  });
  it('多次有效刷新分别计入残梦，同一行动内多次叠层只计一次，满层转入四相断我', () => {
    const base = setup([]);
    const definition = { ...base, profiles: base.profiles.map(p => p.id !== actor ? p : {
      ...p, skills: [{ id: 'repeat', category: 'basic' as const, name: '重复施加',
        plan: () => [testDebuff('a'), testDebuff('a')] }, ...p.skills.filter(s => s.category === 'ultimate')],
    }) };
    const battle = new BattleRuntime(definition);
    for (let turn = 0; turn < 8; turn++) {
      while (battle.advance().window?.kind === 'postAction') submit(battle, 'continue');
      submit(battle, 'repeat');
      battle.advance();
      expect(count(battle, dream)).toBe(Math.min(9, 6 + turn));
      expect(count(battle, spare)).toBe(Math.max(0, Math.min(3, turn - 3)));
    }
    expect(battle.inspectEntity('a').resources.find(r => r.id === 'crimson-knot')?.value).toBe(9);
  });
  it('击杀后剩余集真赤转移给存活目标', () => {
    const base = setup([], true);
    const battle = new BattleRuntime({ ...base, entities: base.entities.map(e => e.team !== 'enemy' ? e :
      { ...e, stats: { ...e.stats, hp: split(1) } }) });
    const marked = battle.advance().modifiers.find(m => m.key === 'crimson-knot')!.holder;
    submit(battle, 'basic');
    submit(battle, marked);
    const next = battle.advance().modifiers.find(m => m.key === 'crimson-knot');
    expect(next?.holder).not.toBe(marked);
    expect(next?.stacks).toBe(5);
  });
  it('濒死单位留在跨段群攻中，但从手动选敌和有存活目标的弹射中移除', () => {
    const base = setup([{ kind: 'activateUltimates', source: 'ally' }], true);
    const battle = new BattleRuntime({ ...base, entities: base.entities.map(e =>
      e.id === 'b' ? { ...e, stats: { ...e.stats, hp: split(1) } } : e) });
    const first = battle.advance();
    const target = first.modifiers.find(m => m.key === 'crimson-knot')!.holder;
    battle.queueUltimate(actor, 'ultimate', first.window!.id);
    submit(battle, target);
    expect(battle.advance().window!.options.map(o => o.id)).toEqual(['a']);
    submit(battle, 'a');
    submit(battle, 'a');
    battle.advance();
    const hits = battle.history().filter(e => e.kind === 'damage' && e.label === '黄泉返渡');
    expect(hits.filter(e => (e.detail as { target: string }).target === 'b')).toHaveLength(2);
    expect(battle.history().filter(e => e.label === 'entityDied' && (e.detail as Fact).target === 'b')).toHaveLength(1);
  });

  it('九点支付后逐刀选敌，三次触发雷心，四相断我回填残梦，确定性回放保留单个攻击身份', () => {
    const definition = setup([...acheronOpening(build), { kind: 'activateUltimates', source: 'ally' }]);
    const battle = new BattleRuntime(definition);
    const input = battle.advance().window!;
    expect(count(battle, dream)).toBe(9);
    battle.queueUltimate(actor, 'ultimate', input.id);
    for (let i = 0; i < 3; i++) {
      submit(battle, 'a');
      if (!i) {
        battle.advance();
        expect(count(battle, dream)).toBe(0);
      }
    }
    const result = battle.advance();
    expect(result.modifiers.find(m => m.key === 'thunder-core')?.stacks).toBe(3);
    expect(result.modifiers.find(m => m.key === 'crimson-knot')?.stacks).toBe(1);
    expect([count(battle, dream), count(battle, spare)]).toEqual([1, 0]);
    const attacks = battle.history().filter(e => e.kind === 'event' && e.label === 'attackEnded')
      .map(e => e.detail as Fact).filter(e => e.category === 'ultimate');
    expect(attacks).toHaveLength(1);
    expect(battle.history().filter(e => e.kind === 'damage' && e.label === '啼泽雨斩')).toHaveLength(9);
    expect(battle.history().filter(e => e.kind === 'damage' && e.label === '黄泉返渡')).toHaveLength(8);
    expect(BattleRuntime.replay(definition, battle.exportReplay()).history()).toEqual(battle.history());
  });
});

it.each([true, false])('插入行动独立计算负面次数，外层此前已触发 %s', before => {
  const base = setup();
  const interrupt: Step = { kind: 'choose', input: 'player', label: '暂停', ultimateWindow: 'interrupt',
    options: () => [{ id: 'resume', label: '继续' }], select: () => [testDebuff('a')] };
  const battle = new BattleRuntime({ ...base, profiles: base.profiles.map(p => p.id === actor ? {
    ...p, skills: [{ id: 'outer', name: '外层', category: 'basic',
      plan: () => [...(before ? [testDebuff('a')] : []), interrupt] }],
  } : p.id === 'ally' ? { ...p, skills: [{ id: 'inner', name: '插入', category: 'ultimate',
    plan: () => before ? [] : [testDebuff('a')] }] } : p) });
  submit(battle, 'outer');
  const pause = battle.advance().window!;
  battle.queueUltimate('ally', 'inner', pause.id);
  if (battle.advance().window?.kind === 'postAction') submit(battle, 'continue');
  submit(battle, 'resume');
  battle.advance();
  expect(count(battle, dream)).toBe(before ? 6 : 7);
});
