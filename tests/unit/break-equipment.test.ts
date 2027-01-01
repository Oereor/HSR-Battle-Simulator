import { describe, expect, it } from 'vitest';
import scene from '../../src/battle/data/break-moc.json' with { type: 'json' };
import { breakCones, breakSets } from '../../src/battle/profiles/break-equipment.js';
import type { PlayerData } from '../../src/battle/scene-types.js';
import { composeEquipment, type EquipmentBehavior } from '../../src/battle/profiles/equipment.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { BattleDamageTrace, EntityDefinition, Step } from '../../src/battle/types.js';

const owner = 'synthetic';
const ally = 'teammate';
const target = 'foe';
const cone = (id: keyof typeof breakCones, holder = owner) =>
  breakCones[id](holder, scene.players.find(p => p.lightCone.id === id)!.lightCone);
const set = (key: keyof typeof breakSets, holder = owner) => {
  const [id, required] = key.split('/').map(Number);
  const data = scene.players.flatMap(p => p.relicSets).find(s => s.id === id)!;
  return breakSets[key](holder, data.bonuses.find(b => b.required === required)!.params);
};

const white = (value: number) => ({ mode: 'split' as const, convertible: value, converted: 0, white: value });
function battle(equipment: EquipmentBehavior[], actions: Step[], options: {
  noWeakness?: boolean; resistance?: number; effect?: number; other?: EquipmentBehavior[];
} = {}) {
  const entities: EntityDefinition[] = [owner, ally, target].map((id, index) => ({
    id, profile: id, team: id === target ? 'enemy' : 'ally', slot: index + 1, level: 80, name: id,
    ...(id === target ? { toughness: 30, weaknesses: options.noWeakness ? [] : ['fire'] as const }
      : { energyMax: 100, initialEnergy: 0 }),
    stats: { hp: white(500000), def: white(1000), spd: white(120 - 10 * index),
      break_dmg: { mode: 'split', convertible: options.effect ?? 0, converted: 0 },
      sp_rate: { mode: 'split', convertible: 0.2, converted: 0 },
      effect_res: { mode: 'split', convertible: options.resistance ?? 0, converted: 0 } },
  }));
  const profiles = entities.map(({ id }) => ({
    id, skills: [{ id: 'wait', name: 'Wait', category: 'basic' as const, plan: () => [] }],
    behaviors: id === owner ? equipment : id === ally ? options.other ?? [] : [],
  }));
  const opening = [...profiles.flatMap(p => p.behaviors.flatMap(b => b.opening ?? [])), ...actions];
  const runtime = new BattleRuntime({ id: 'gear', version: '1', entities, profiles, opening, points: 3, pointLimit: 5 },
    { mode: 'observed' });
  runtime.advance();
  return runtime;
}

function strike(actor = owner, reductions = [30], dot = false): Step {
  return { kind: 'attack', attack: {
    actor, category: 'skill', element: 'fire', label: 'attack', ...(dot ? { damageKind: 'dot' as const } : {}),
    hits: reductions.map(toughness => ({ targets: [target], flat: 10, crit: false, toughness })),
  } };
}

const ultimate = (recipient: string, actor = owner): Step => ({ kind: 'skillUse', use: {
  actor, category: 'ultimate', skill: 'cast', target: recipient, execute: () => [],
} });
const damage = (runtime: BattleRuntime) => runtime.history().filter(row => row.kind === 'damage')
  .map(row => row.detail as BattleDamageTrace);

describe('击破队的可移植装备', () => {
  it('四份脱敏配置组合出独立的光锥、隧洞遗器和位面饰品', () => {
    const players = scene.players as PlayerData[];
    expect(players.map(build => composeEquipment(build).map(effect => effect.id))).toEqual([
      ['cone/23025', 'set/119/4', 'set/316/2'],
      ['cone/21015', 'set/119/4', 'set/316/2'],
      ['cone/24003', 'set/119/4', 'set/316/2'],
      ['cone/21056', 'set/118/4', 'set/308/2'],
    ]);
    const actor = players[0]!;
    expect(composeEquipment({ ...actor, path: 'Shaman', relicSets: actor.relicSets.map(s => ({ ...s, count: 1 })) }))
      .toHaveLength(0);
  });

  it('铸炼宫按首个火弱点命中触发，先于铁骑阈值与击破快照', () => {
    const runtime = battle([set('316/2'), set('119/4')], [
      { kind: 'modifier', modifier: { id: 'implant', key: 'implant', name: '植入', source: ally, holder: target, implant: 'fire' } },
      strike(owner, [30, 30, 30]),
    ], { effect: 1.1, noWeakness: true });
    expect(damage(runtime).map(d => d.result.defense.ignore)).toEqual([0, 0.1, 0, 0]);
    expect(damage(runtime)[1]).toMatchObject({ origin: { breakEffect: 1.5 } });
    expect(runtime.history().filter(e => e.label === 'modifierChanged')).toHaveLength(0);
    expect(runtime.snapshot().modifiers.some(m => m.key.includes('triggered'))).toBe(false);
    expect(battle([set('316/2')], [strike()], { noWeakness: true }).snapshot().modifiers).toHaveLength(0);
  });

  it.each([[1.49, 0, 0], [1.5, 0.1, 0.1], [2.5, 0.1, 0.25]])(
    '铁骑分别判断普通与超击破门槛 %s', (effect, ordinary, superBreak) => {
      const gear = set('119/4');
      const context = { actor: owner, element: 'fire' as const, target };
      battle([gear], [{ kind: 'compute', run(view) {
        const adjust = gear.breakDamage!;
        expect(adjust({ ...context, kind: 'direct' }, view, owner).defenseIgnore).toBe(ordinary);
        expect(adjust({ ...context, kind: 'super-break' }, view, owner).defenseIgnore).toBe(superBreak);
        expect(adjust({ ...context, kind: 'dot' }, view, owner)).toEqual({});
        expect(adjust({ ...context, actor: ally, kind: 'super-break' }, view, owner)).toEqual({});
        return [];
      } }], { effect });
    });

  it('溃败影响本次击破，后续直伤不受益', () => {
    const runtime = battle([cone(23025)], [strike(), strike(ally, [0])]);
    expect(damage(runtime).map(d => d.result.vulnerability.sum)).toEqual([0, 0.24, 0]);
    const inspection = runtime.inspectEntity(target);
    expect(inspection.attributes.find(a => a.effective.ref.stat === 'spd')?.effective.value).toBe(80);
    expect(inspection.effects.find(e => e.key === 'MEquip_23025_Sub')).toMatchObject({
      source: owner,
      parameters: { breakVulnerability: 0.24 },
      values: [{ label: 'spd', value: -20, whiteRatio: -0.2 }],
    });
    expect(runtime.snapshot().modifiers.find(m => m.name === '溃败')?.lifetime?.turns).toBe(2);
  });

  it('攻陷失败后逐击重试，成功后下一段普通伤害享受减防，持续期间跳过重复判定', () => {
    const runtime = battle([cone(21015)], [strike(owner, [0, 0, 0])], { resistance: 0.5 });
    for (const outcome of ['no', 'yes']) {
      const window = runtime.snapshot().window!;
      expect(window.label).toContain('攻陷');
      runtime.submit(window.id, outcome);
      runtime.advance();
    }
    expect(damage(runtime).map(d => d.result.defense.reduction)).toEqual([0, 0, 0.16]);
    expect(runtime.snapshot().modifiers.filter(m => m.name === '攻陷')).toHaveLength(1);
  });

  it('攻陷按施加者检查资格，队友可独立施加，同一持有者的后续段不再重复', () => {
    const runtime = battle([cone(21015)], [strike(owner, [0, 0]), strike(ally, [0, 0]), strike(owner, [0])],
      { other: [cone(21015, ally)] });
    expect(runtime.snapshot().status).toBe('waiting');
    expect(runtime.snapshot().modifiers.filter(m => m.key === 'MEquip_21015_Sub').map(m => m.source)).toEqual([owner, ally]);
    expect(damage(runtime).map(d => d.result.defense.reduction)).toEqual([0, 0.16, 0.16, 0.32, 0.32]);
  });

  it('非装备者虽命中已有溃败的目标，不能借用易伤或重新施加溃败', () => {
    const gear = cone(23025);
    const runtime = battle([gear], [
      { kind: 'compute', run: view => gear.beforeBreakDamage!(
        { actor: owner, target, kind: 'direct', element: 'fire' }, view, owner) },
      strike(ally),
    ]);
    expect(damage(runtime)[1]!.result.vulnerability.sum).toBe(0);
    expect(runtime.snapshot().modifiers.filter(m => m.key === 'MEquip_23025_Sub').map(m => m.source)).toEqual([owner]);
    expect(runtime.history().filter(e => e.label === 'modifierChanged')).toHaveLength(0);
  });

  it('钟表匠只在友方目标终结技前生效，同源刷新、异源分别计时', () => {
    expect(battle([set('118/4')], [ultimate(target)]).snapshot().modifiers).toHaveLength(0);
    const runtime = battle([set('118/4')], [ultimate(owner), ultimate(ally), ultimate(owner, ally), strike(ally)],
      { other: [set('118/4', ally)] });
    expect(damage(runtime)[1]).toMatchObject({ origin: { breakEffect: 0.3 } });
    expect(runtime.snapshot().modifiers.filter(m => m.key === 'set/118/4')).toHaveLength(4);
  });

  it('追逐风的时候提供不可叠加团队击破增伤', () => {
    const runtime = battle([cone(21056)], [strike(ally)], { other: [cone(21056, ally)] });
    expect(damage(runtime)[1]).toMatchObject({ result: { breakEffect: 0, breakBoost: { sum: 0.18 } } });
  });

  it.each([true, false])('追逐风双来源按最高值生效，移除强来源 %s 后按剩余值结算', strong => {
    const gear = (source: string, rank: number, amount: number) =>
      breakCones[21056](source, { id: 21056, rank, level: 80, params: [amount] });
    const runtime = battle([gear(owner, 5, 0.24)], [
      { kind: 'compute', run(view) {
        expect(view.stat(ally, 'break_boost')).toBeCloseTo(0.24);
        const root = view.modifiers.find(m => m.key === 'cone/21056' && m.source === (strong ? owner : ally))!;
        return [{ kind: 'removeModifier', id: root.id, reason: 'test' }];
      } },
      strike(ally),
    ], { other: [gear(ally, 1, 0.16)] });
    expect(damage(runtime)[1]).toMatchObject({ result: { breakBoost: { sum: strong ? 0.16 : 0.24 } } });
  });

  it.each([true, false])('双溃败减速只取一份，实际击破易伤限定各自施加者，强者攻击 %s', strong => {
    const first = cone(23025);
    const second = breakCones[23025](ally, { id: 23025, level: 80, rank: 5, params: [1, 0.4, 0.2, 2] });
    const other = strong ? owner : ally;
    const runtime = battle([first], [
      { kind: 'compute', run: view => (strong ? first : second).beforeBreakDamage!(
        { actor: other, target, kind: 'direct', element: 'fire' }, view, other) },
      strike(strong ? ally : owner),
    ], { other: [second] });
    expect(runtime.snapshot().modifiers.filter(m => m.key === 'MEquip_23025_Sub')).toHaveLength(2);
    expect(runtime.inspectEntity(target).attributes.find(a => a.effective.ref.stat === 'spd')?.effective.value).toBe(80);
    expect(damage(runtime)[1]!.result.vulnerability.sum).toBeCloseTo(strong ? 0.4 : 0.24);
  });

  it('孤独的疗愈区分普通持续伤害与击破，死亡时追溯持续伤害来源', () => {
    const kill: Step = { kind: 'fixedDamage', source: ally, target, amount: 1e6 };
    const runtime = battle([cone(24003)], [ultimate(target), strike(owner, [0], true), strike(), kill]);
    expect(damage(runtime)[0]).toMatchObject({ result: { boost: { sum: 0.48 } } });
    expect(damage(runtime)[2]).toMatchObject({ result: { breakBoost: { sum: 0 } } });
    expect(runtime.snapshot().entities[0]!.energy).toBeCloseTo(7.2);
    expect(battle([cone(24003)], [strike(ally), kill]).snapshot().entities[0]!.energy).toBe(0);
  });
});

it('首段攻陷在普通伤害后生效，同段超击破读取减防', () => {
  const convert: EquipmentBehavior = { id: 'per-hit', conversions: () => [{
    id: 'probe', actor: owner, element: 'fire', multiplier: 1, scope: 'hit', acceptsPreBreak: true,
    coefficient: 'settlement',
  }] };
  const runtime = battle([cone(21015), convert], [
    { kind: 'modifier', modifier: { id: 'zone', name: 'zone', key: 'zone', source: ally,
      holder: target, allowPreBreak: true } },
    strike(owner, [10]),
  ]);
  expect(damage(runtime).map(hit => [hit.kind, hit.result.defense.reduction]))
    .toEqual([['regular', 0], ['super-break', 0.16]]);
});
