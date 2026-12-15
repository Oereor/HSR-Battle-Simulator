import { describe, expect, it } from 'vitest';
import scene from '../../src/battle/data/acheron-moc.json' with { type: 'json' };
import other from '../../src/battle/data/break-moc.json' with { type: 'json' };
import { buff } from '../../src/battle/profiles/allies/shared.js';
import { composeEquipment } from '../../src/battle/profiles/equipment.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { PlayerData } from '../../src/battle/scene-types.js';
import type { BattleView, EntityDefinition, Step } from '../../src/battle/types.js';

const players = scene.players as PlayerData[];
const others = other.players as PlayerData[];
const ratio = (value: number) => ({ mode: 'split' as const, convertible: value, converted: 0 });
const white = (value: number) => ({ mode: 'split' as const, white: value, convertible: value, converted: 0 });
const check = (verify: (view: BattleView) => void): Step => ({
  kind: 'compute', run(view) { verify(view); return []; },
});

// Replace the wearer, preserving only the tested equipment. No avatar passives.
function fixture(index: number, steps: (owner: string) => Step[], speed = 150, samePath = false, noEligible = false) {
  const build = players[index]!;
  const user = build.path === 'Priest'
    ? { ...build, id: 'natasha', avatarId: 1105, path: 'Priest' }
    : others.find(p => p.path === build.path)!;
  const owner = user.id;
  const gear = composeEquipment({ ...user, lightCone: build.lightCone!, relicSets: build.relicSets });
  const entities = [owner, 'low', 'empty', 'half', 'rabbit', 'foe', 'second'].map((id, i): EntityDefinition => ({
    id, name: id, level: 80, profile: id, slot: i >= 5 ? i - 4 : i + 1,
    team: i >= 5 ? 'enemy' : 'ally',
    ...(i < 4 && !(noEligible && i === 2)
      ? { energyMax: 100, initialEnergy: [0, noEligible ? 51 : 49, 0, 50][i]! } : {}),
    ...(i === 4 ? { summoner: owner, battleEvent: true, selectable: false, occupiesFormation: false } : {}),
    path: i === 0 || i === 4 || (samePath && i === 1) ? user.path : 'Memory',
    stats: { hp: white(20000), def: white(1000), spd: white(i === 0 ? speed : 100 - i),
      sp_rate: ratio(i === 0 ? 0.2 : 0.1), crit_dmg: ratio(0.5), crit_rate: ratio(0), heal_rate: ratio(0) },
  }));
  const runtime = new BattleRuntime({
    id: 'equipment', version: '1', points: 3, pointLimit: 5, entities,
    profiles: entities.map(({ id }) => ({
      id, behaviors: id === owner ? gear : [],
      skills: [{ id: 'wait', name: 'Wait', category: 'basic', plan: () => [] }],
    })),
    opening: [...gear.flatMap(g => g.opening ?? []), ...steps(owner)],
  }, { mode: 'observed' });
  runtime.advance();
  return runtime;
}

const weaken = (stat: 'spd' | 'def', holder = 'foe'): Step => ({
  kind: 'compute', run: view => [buff(view, 'low', stat, stat, holder, [{ stat, amount: -1 }])],
});
const strike = (actor: string): Step => ({
  kind: 'attack', attack: { actor, category: 'skill', element: 'fire', label: 'test',
    hits: [1, 2].map(() => ({ targets: ['foe', 'second'], flat: 100, crit: false })) },
});
const cast = (actor: string, category: 'skill' | 'ultimate', target?: string): Step => ({
  kind: 'skillUse', use: { actor, category, skill: category, ...(target ? { target } : {}), execute: () => [] },
});
const ag = (view: BattleView, id: string) => view.entities.find(e => e.definition.id === id)!.ag;
const energy = (view: BattleView, id: string) => view.entities.find(e => e.definition.id === id)!.energy;

describe('黄泉队装备独立组合', () => {
  it('四套实装仅加载达到件数的动态效果，命途不符只关闭光锥能力', () => {
    expect(players.map(p => composeEquipment(p).map(g => g.id))).toEqual([
      ['cone/21044', 'set/110/4', 'set/314/2'],
      ['cone/21018', 'set/121/4', 'set/308/2'],
      ['cone/22000', 'set/110/4', 'set/308/2'],
      ['cone/21021', 'set/125/4', 'set/320/2'],
    ]);
    for (const p of players) {
      expect(composeEquipment({ ...p, path: 'Memory' }).map(g => g.id)).toEqual(composeEquipment(p).slice(1).map(g => g.id));
      expect(composeEquipment({ ...p, relicSets: p.relicSets.map(s => ({ ...s, count: 1 })) })).toHaveLength(1);
    }
  });

  it.each(['spd', 'def'] as const)('无边曼舞逐目标检查 %s 降低且仅装备者获得暴伤', stat => {
    const gear = composeEquipment({ ...players[0]!, id: 'dahlia' })[0]!;
    fixture(0, owner => [weaken(stat), check(view => {
      const adjust = (actor: string, target: string) => {
        const hit = { targets: [target], flat: 100 };
        return gear.hit!({ attack: { actor, label: 'test', category: 'skill', element: 'fire', hits: [hit] },
          hit, target }, view, owner);
      };
      expect(adjust(owner, 'foe')).toEqual({ critDamage: 0.36 });
      expect(adjust(owner, 'second')).toEqual({});
      expect(adjust('low', 'foe')).toEqual({});
    })]);
  });

  it('出云不计普通召唤物，有同命途队友时触发。风套只提前装备者', () => {
    for (const same of [true, false]) fixture(0, owner => [
      cast('low', 'ultimate'), cast(owner, 'skill'), check(v => expect(ag(v, owner)).toBe(10000)),
      cast(owner, 'ultimate'), check(v => {
        expect(v.stat(owner, 'crit_rate')).toBe(same ? 0.12 : 0);
        expect(ag(v, owner)).toBe(7500);
        expect(ag(v, 'low')).toBe(10000);
      }),
    ], 150, same);
  });

  it('新手任务按攻击结算。仅减速无回能，两目标两段减防只回一次', () => {
    fixture(2, owner => [
      weaken('spd'), strike(owner), weaken('def'), weaken('def', 'second'), strike('low'),
      check(v => expect(energy(v, owner)).toBe(0)),
      strike(owner), check(v => expect(energy(v, owner)).toBeCloseTo(9.6)),
    ]);
  });

  it('司铎在技能执行前即计入目标暴伤快照，单体终结技可叠第二层', () => {
    const seen: number[] = [];
    fixture(1, owner => (['basic', 'skill', 'ultimate'] as const).map(category => ({
      kind: 'skillUse', use: {
        actor: owner, category, skill: category, target: 'low',
        execute: view => { seen.push(view.stat('low', 'crit_dmg')); return []; },
      },
    })));
    expect(seen).toEqual([0.5, expect.closeTo(0.68), 0.86]);
  });

  it.each([119, 120])('翁瓦克速度 %i，舞舞舞不提前浮元，司铎只覆盖友方单体', speed => {
    fixture(1, owner => [
      cast(owner, 'skill', 'foe'), check(v => expect(v.modifiers).toHaveLength(0)),
      cast(owner, 'skill', 'low'), cast(owner, 'skill', 'low'), cast(owner, 'skill', 'low'),
      cast(owner, 'ultimate'), check(v => {
        expect(v.stat('low', 'crit_dmg')).toBeCloseTo(0.86);
        expect(v.stat('empty', 'crit_dmg')).toBe(0.5);
        expect(ag(v, owner)).toBe(speed >= 120 ? 4400 : 8400);
        expect(ag(v, 'low')).toBe(8400);
        expect(ag(v, 'rabbit')).toBe(10000);
      }),
    ], speed);
  });

  it('等价交换随机窗口排除装备者、浮元和恰好半能量队友，按受益者效率结算', () => {
    const battle = fixture(3, () => []);
    const win = battle.snapshot().window!;
    expect(win.label).toBe('等价交换');
    expect(win.options.map(o => o.id).sort()).toEqual(['empty', 'low']);
    battle.submit(win.id, 'low');
    battle.advance();
    const units = battle.snapshot().entities;
    expect(units.find(e => e.definition.id === 'low')!.energy).toBeCloseTo(57.8);
    expect(units.find(e => e.definition.id === 'empty')!.energy).toBe(0);
  });

  it('无能量条队友与半能量以上队友均不入选时，等价交换不产生随机窗口', () => {
    const battle = fixture(3, () => [], 150, false, true);
    expect(battle.snapshot().window?.kind).toBe('skill');
    expect(battle.snapshot().entities.find(e => e.definition.id === 'low')!.energy).toBe(51);
  });

  it.each([[134, 0, 0.12], [135, 0.12, 0.12], [170, 0.12, 0.2], [180, 0.2, 0.2]])(
    '巨树在速度 %i 动态读取甘霖，队伍光环排除浮元', (speed, before, after) => {
      fixture(3, owner => [
        { kind: 'heal', source: owner, target: owner, amount: 10 },
        check(v => expect(v.stat(owner, 'heal_rate')).toBe(before)),
        { kind: 'heal', source: owner, target: 'low', amount: 10 },
        { kind: 'heal', source: owner, target: 'half', amount: 10 },
        check(v => {
          expect(v.stat(owner, 'heal_rate')).toBe(after);
          expect(v.stat(owner, 'spd')).toBeCloseTo(speed * 1.06);
          expect(v.stat('low', 'crit_dmg')).toBe(0.65);
          expect(v.stat('rabbit', 'crit_dmg')).toBe(0.5);
          expect(v.stat('rabbit', 'heal_rate')).toBe(0);
        }),
      ], speed);
    });
});
