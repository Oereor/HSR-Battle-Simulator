import { expect, it } from 'vitest';
import data from '../../src/battle/data/break-moc.json' with { type: 'json' };
import { fugueDefinition as fugue } from '../../src/battle/profiles/allies/fugue.js';
import { resolveSkills } from '../../src/battle/resolve-skills.js';
import type { PlayerData } from '../../src/battle/scene-types.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { BattleDamageTrace, BattleDefinition, EntityDefinition, Fact, Step } from '../../src/battle/types.js';
import { createStatSeedFromPropertyContributions } from '../../src/stat/database-seed.js';
import { continuePostActions } from '../fixtures/battle-input.js';

const build = { ...data.players.find(p => p.avatarId === fugue.avatarId) as PlayerData, id: 'fox' };
const owner = build.id;
const profile = fugue.profiles(build, undefined)[0]!;
const white = (value: number) => ({ mode: 'split' as const, white: value, convertible: value, converted: 0 });
const split = (convertible: number) => ({ mode: 'split' as const, convertible, converted: 0 });
function scenario(steps: Step[], count = 1, toughness = 60, resistance = 0, player = build): BattleDefinition {
  const enemy: EntityDefinition = {
    id: 'enemy', profile: 'enemy', team: 'enemy', name: '敌人', slot: 1, level: 80, toughness, weaknesses: ['ice'],
    stats: { hp: white(1e7), def: white(1000), spd: white(80), effect_res: split(resistance) },
  };
  const stats = { ...createStatSeedFromPropertyContributions(owner, build.properties).stats, crit_rate: split(0) };
  return {
    id: 'fugue-test', version: '1', points: 3, pointLimit: 5,
    entities: [
      { id: owner, profile: owner, team: 'ally', name: owner, slot: 1, level: 80, energyMax: 130, stats },
      { id: 'other', profile: 'other', team: 'ally', name: '队友', slot: 2, level: 80, natural: false,
        stats: { ...stats, break_dmg: split(0) } },
      ...Array.from({ length: count }, (_, i) => ({ ...enemy, id: 'foe' + i, slot: i + 1 })),
    ],
    profiles: [fugue.profiles(player, undefined)[0]!, { id: 'other', skills: [] }, { id: 'enemy', skills: [
      { id: 'wait', name: '待机', category: 'basic', plan: () => [] },
    ] }],
    opening: [...fugue.passive!(player, undefined), ...steps],
  };
}

function cast(id: string, target = 'foe0', playerProfile = profile): Step {
  const action = playerProfile.skills.find(s => s.id === id)!;
  return { kind: 'skillUse', use: {
    actor: owner, skill: id, category: action.category, target,
    ...(action.pay ? { pay: action.pay } : {}), execute: view => action.plan(view, owner, target),
  } };
}

const attack = (bars: number[], targets = ['foe0']): Step => ({ kind: 'attack', attack: {
  actor: 'other', element: 'fire', label: '队友攻击', category: 'skill',
  hits: bars.map(toughness => ({ targets, flat: 10, crit: false, toughness })),
} });
const traces = (runtime: BattleRuntime) => runtime.history().filter(e => e.kind === 'damage')
  .map(e => e.detail as BattleDamageTrace);

function ranked(eidolon: number) {
  const result = resolveSkills({ key: owner, avatarId: 1225, form: 0, level: 80, promotion: 6, eidolon,
    exRankIds: [], relics: [], traces: [1, 2, 3, 4, 7].map(index => ({ pointId: `122500${index}`, rawLevel: index === 7 ? 1 : 2 })),
  });
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  const player = { ...build, ...result.value.player, id: owner };
  return { player, active: fugue.profiles(player, undefined)[0]! };
}

it('狐祈只给最新目标，第一次战技返还战技点，强化普攻按邻接关系扩散', () => {
  const battle = new BattleRuntime(scenario([cast('skill', 'other'), cast('skill', owner), cast('enhancedBasic', 'foe1')], 3));
  const state = battle.advance();
  expect(state.diagnostic).toBeUndefined();
  expect(state.points).toBe(3);
  expect(state.entities[0]!.energy).toBeCloseTo(80 * (1 + build.stats.sp_rate!));
  expect(state.modifiers.filter(m => m.name === '狐祈').map(m => m.holder)).toEqual([owner]);
  expect(state.modifiers.filter(m => m.key === 'fugue-defense')).toHaveLength(3);
  const hits = traces(battle).filter(d => d.kind === 'regular');
  expect(hits.map(d => [d.target, d.toughness.applied])).toEqual([['foe1', 15], ['foe0', 7.5], ['foe2', 7.5]]);
  expect(hits.map(d => d.result.defense.reduction)).toEqual([0.18, 0.18, 0.18]);
});

it('同一攻击逐敌判定减防，失败不逐段重试', () => {
  const scene = scenario([cast('skill', 'other'), attack([10, 10, 10], ['foe0', 'foe1'])], 2, 300, 0.8);
  const battle = new BattleRuntime(scene, { mode: 'observed' });
  let state = battle.advance();
  for (const outcome of ['no', 'yes']) {
    expect(state.window?.label).toContain('防御降低');
    battle.submit(state.window!.id, outcome);
    state = battle.advance();
  }
  expect(state.window?.kind).toBe('skill');
  expect(traces(battle).map(d => d.result.defense.reduction)).toEqual([0, 0.18, 0, 0.18, 0, 0.18]);
  expect(BattleRuntime.replay(scene, battle.exportReplay()).history()).toEqual(battle.history());
});

it('队友溢出削韧扣云火昭，二次击破再次叠层与推条，整次仅转化命中前已破的段', () => {
  const battle = new BattleRuntime(scenario([cast('skill', 'other'), attack([140, 30, 40])]));
  const state = battle.advance();
  expect(state.entities[2]).toMatchObject({ toughness: 0, weaknessBroken: true, extraToughness: { maximum: 24, remaining: 0 } });
  const hits = traces(battle);
  expect(hits.filter(h => h.kind === 'regular').map(h => h.toughness.extraApplied)).toEqual([10, 14, 0]);
  expect(hits.filter(h => h.kind === 'regular').map(h => h.toughness.potential)).toEqual([70, 30, 40]);
  const breaks = hits.filter(h => h.kind === 'break');
  expect(breaks.map(h => h.origin.layer)).toEqual(['normal', 'extra']);
  expect(breaks.map(h => h.result.breakEffect)).toEqual([expect.closeTo(0.36), expect.closeTo(0.42)]);
  expect(hits.filter(h => h.kind === 'super-break')).toMatchObject([{ actor: 'other', provider: owner,
    result: { conversionMultiplier: 1, eligibleToughnessReduction: 70, breakEffect: expect.closeTo(0.42) } }]);
  expect(battle.history().filter(e => e.label === 'timelineAdjusted').map(e => (e.detail as Fact).amount))
    .toEqual([2500, 1500, 2500, 1500]);
});

it('终结技五段全体无视弱点，云火昭按原始上限初始化', () => {
  const battle = new BattleRuntime(scenario([cast('ultimate')], 2, 100));
  const state = battle.advance();
  expect(state.entities.slice(2).map(e => [e.toughness, e.extraToughness?.maximum])).toEqual([[40, 40], [40, 40]]);
  expect(traces(battle).filter(d => d.kind === 'regular').filter(d => d.target === 'foe0').map(d => d.toughness.applied))
    .toEqual([36, 6, 6, 6, 6]);
  expect(state.entities[0]!.energy).toBeCloseTo(5 * (1 + build.stats.sp_rate!));
});

it('炽灼和狐祈按施放者的回合开始扣时', () => {
  const battle = new BattleRuntime(scenario([cast('skill', 'other')], 1, 1000));
  for (let turn = 1; turn <= 3; turn++) {
    let state = continuePostActions(battle);
    if (state.window?.actor === 'foe0') {
      battle.submit(state.window.id, 'wait');
      state = continuePostActions(battle);
    }
    expect(state.window?.actor).toBe(owner);
    expect(state.modifiers.some(m => m.name === '狐祈')).toBe(turn < 3);
    expect(state.window?.options.map(o => o.id)).toContain(turn < 3 ? 'enhancedBasic' : 'basic');
    if (turn === 3) break;
    battle.submit(state.window!.id, 'enhancedBasic');
    const select = battle.advance().window!;
    battle.submit(select.id, 'foe0');
  }
});

it('秘技进战触发提前行动与减防，离场撤销云火昭', () => {
  const battle = new BattleRuntime(scenario([...fugue.technique!(build, undefined),
    { kind: 'depart', entity: owner, reason: 'test' }]));
  battle.advance();
  expect(battle.history().filter(e => e.label === 'timelineAdjusted').map(e => (e.detail as Fact).amount)).toContain(-4000);
  expect(battle.snapshot().modifiers.some(m => m.key === 'fugue-defense')).toBe(true);
  expect(battle.snapshot().entities[2]!.extraToughness).toBeUndefined();
});

it('高档玑星太素在击破取样前生效，超击破自身不再触发层数', () => {
  const battle = new BattleRuntime(scenario([
    { kind: 'modifier', modifier: { id: 'test', source: owner, key: 'test', name: '测试', holder: owner,
      resolved: [{ id: 'test/0', target: { entity: owner, stat: 'break_dmg' }, operation: 'add',
        layer: 'convertible', value: 1, source: { instanceId: 'test', entity: owner, effectId: 'test' } }] } },
    cast('skill', 'other'), attack([120, 10]),
  ]));
  const state = battle.advance();
  expect(state.modifiers.find(m => m.name === '玑星太素')).toMatchObject({ stacks: 1, holder: 'other' });
  expect(traces(battle).filter(d => d.kind === 'break')[0]?.result.breakEffect).toBeCloseTo(0.48);
  expect(state.entities[2]!.extraToughness?.remaining).toBe(14);
});

it.each([0, 1, 2, 3, 4, 5, 6])('忘归人 E%i 按档读取实效等级、双条击破回能及超击破增伤', eidolon => {
  const { player, active } = ranked(eidolon);
  const battle = new BattleRuntime(scenario([
    cast('skill', 'other', active), attack([110, 50, 50]), cast('enhancedBasic', 'foe0', active),
  ], 1, 80, 0, player));
  expect(battle.advance().diagnostic).toBeUndefined();
  const hits = traces(battle);
  const attacks = hits.filter(hit => hit.kind === 'regular');
  expect(attacks[0]!.toughness.efficiency).toBe(eidolon >= 1 ? 0.5 : 0);
  expect(attacks.at(-1)!.toughness.efficiency).toBe(eidolon >= 6 ? 1 : 0);
  expect(attacks.at(-1)!.result.base.damage)
    .toBeCloseTo(attacks.at(-1)!.reads.find(read => read.ref.stat === 'atk')!.value * player.skills.enhancedBasic!.params[0]!);
  expect(player.skills.enhancedBasic!.level).toBe(eidolon >= 3 ? 3 : 2);
  const breaks = hits.filter(hit => hit.kind === 'break');
  expect(breaks.map(hit => hit.origin.layer)).toEqual(['normal', 'extra']);
  const energy = battle.history().filter(row => row.label === 'energyChanged').map(row => row.detail as Fact)
    .filter(fact => fact.gain?.origin === 'talent');
  expect(energy.map(fact => fact.gain?.amount)).toEqual(eidolon >= 2 ? [3, 3] : []);
  expect(breaks[0]?.origin.hit).not.toBe(breaks[1]?.origin.hit);
  const directBoost = breaks.map(hit => hit.result.breakBoost.multiplier);
  expect(directBoost).toEqual(eidolon >= 4 ? [1.2, 1.2] : [1, 1]);
  const conversions = hits.filter(hit => hit.kind === 'super-break');
  expect(conversions[0]?.result).toMatchObject({ conversionMultiplier: player.skills.talent!.params[0],
    breakBoost: { multiplier: eidolon >= 4 ? 1.2 : 1 } });
});

it('忘归人 E2 终结技后为有未来行动的队友一次性拉条', () => {
  const { player, active } = ranked(2);
  const scene = scenario([cast('ultimate', 'foe0', active)], 1, 600, 0, player);
  const entities = scene.entities.map(entity => entity.id === 'other' ? { ...entity, natural: true } : entity);
  const battle = new BattleRuntime({ ...scene, entities });
  expect(battle.advance().diagnostic).toBeUndefined();
  const advances = battle.history().filter(row => row.label === 'timelineAdjusted').map(row => row.detail as Fact);
  expect(advances.map(fact => fact.target).sort()).toEqual([owner, 'other']);
  expect(advances.map(fact => fact.amount)).toEqual([-2400, -2400]);
  expect(advances[0]?.batch).toBe(advances[1]?.batch);
});

it('忘归人 E6 的狐祈覆盖不可选忆灵，新代次继承且旧持有者退场不解除炽灼', () => {
  const { player, active } = ranked(6);
  const scene = scenario([], 1, 600, 0, player);
  const dependent = { ...scene.entities[1]!, id: 'summon:1', selectable: false, occupiesFormation: false, summoner: owner };
  const battle = new BattleRuntime({ ...scene, opening: [...scene.opening,
    cast('skill', 'other', active), { kind: 'spawn', entity: dependent },
    { kind: 'depart', entity: 'other', reason: 'test' }, { kind: 'depart', entity: dependent.id, reason: 'test' },
    { kind: 'spawn', entity: { ...dependent, id: 'summon:2' } },
  ] });
  const snapshot = battle.advance();
  expect(snapshot.diagnostic).toBeUndefined();
  expect(snapshot.modifiers.filter(row => row.key === 'fugue-prayer').map(row => row.holder)).toEqual([owner, 'summon:2']);
});
