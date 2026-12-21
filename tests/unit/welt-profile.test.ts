import { describe, expect, it } from 'vitest';
import { acceptancePreset, assemble, stageCatalog, type NormalizedCharacterBuild } from '../../src/index.js';
import { weltDefinition } from '../../src/battle/profiles/allies/welt.js';
import { composeEquipment } from '../../src/battle/profiles/equipment.js';
import { resolveCharacter } from '../../src/battle/profiles/player-catalog.js';
import { buff } from '../../src/battle/profiles/queries.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { DamageTrace, EntityDefinition, Fact, Skill, Step } from '../../src/battle/types.js';
import { continuePostActions } from '../fixtures/battle-input.js';

const owner = 'welt';
const foe = 'foe';
const slow = 'MAvatar_Advanced_Welt_00_BPSkill_SpeedDown';
const weightless = 'MAvatar_Advanced_Welt_00_Weightless';
const rally = 'MAvatar_Advanced_Welt_00_SkillTree01_AllDamageTypeAddedRatio';
const confine = 'MCommon_Confine';
const white = (value: number) => ({ mode: 'split' as const, white: value, convertible: value, converted: 0 });
const stat = (value: number) => ({ mode: 'split' as const, convertible: value, converted: 0 });

function build(eidolon = 0, bonusTraces: readonly number[] = [], lightCone?: NormalizedCharacterBuild['lightCone']) {
  return {
    key: owner, avatarId: 1004, form: 1, level: 80, promotion: 6, eidolon, exRankIds: [], relics: [],
    traces: [11004001, 11004002, 11004003, 11004004, 11004007, ...bonusTraces]
      .map(pointId => ({ pointId: String(pointId), rawLevel: 1 })),
    ...(lightCone ? { lightCone } : {}),
  } satisfies NormalizedCharacterBuild;
}

const enemy: EntityDefinition = {
  id: foe, profile: foe, team: 'enemy', name: '敌人', slot: 1, level: 80, natural: false,
  stats: { hp: white(1e7), def: white(1000), spd: white(100), effect_res: stat(0) },
};

function scenario(input = build(), effectHit = 1, enemies: readonly EntityDefinition[] = [enemy], energyRate = 0) {
  const result = resolveCharacter(input);
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  const { player } = result.value;
  const profile = weltDefinition.profiles(player, undefined)[0]!;
  const behaviors = composeEquipment(player);
  const unit: EntityDefinition = {
    id: owner, profile: owner, team: 'ally', name: '瓦尔特', slot: 1, level: 80, energyMax: 120,
    stats: { hp: white(10000), atk: white(1000), def: white(1000), spd: white(103),
      effect_hit: stat(effectHit), crit_rate: stat(0), crit_dmg: stat(0.5), sp_rate: stat(energyRate), all_dmg: stat(0) },
  };
  const idle: Skill = { id: 'idle', category: 'basic', name: '跳过', plan: () => [] };
  function cast(id: string, target?: string): Step {
    const action = profile.skills.find(skill => skill.id === id)!;
    return { kind: 'skillUse', use: { actor: owner, skill: id, category: action.category, ...(target ? { target } : {}),
      ...(action.pay ? { pay: action.pay } : {}), execute: view => action.plan(view, owner, target) } };
  }
  function battle(steps: readonly Step[]) {
    return new BattleRuntime({ id: 'welt-test', version: '1', points: 3, pointLimit: 5,
      opening: [...weltDefinition.passive!(player, undefined), ...behaviors.flatMap(behavior => behavior.opening ?? []), ...steps],
      entities: [unit, ...enemies], profiles: [{ ...profile, behaviors }, { id: foe, skills: [idle], autoSelectSkill: true }],
    }, { mode: 'seeded', seed: 1 });
  }
  return { battle, cast, technique: () => weltDefinition.technique!(player, undefined) };
}

function hits(runtime: BattleRuntime, kind: 'skill' | 'additional') {
  return runtime.history().filter(entry => entry.kind === 'damage')
    .map(entry => entry.detail as DamageTrace).filter(detail => detail.kind === 'regular' && detail.damageKind === kind);
}

function facts(runtime: BattleRuntime, label: Fact['kind']) {
  return runtime.history().filter(entry => entry.kind === 'event' && entry.label === label).map(entry => entry.detail as Fact);
}

describe('加强瓦尔特', () => {
  it.each([0, 1, 2, 3, 4, 5, 6])('通过正式养成解析启用 E%i 及对应增级', eidolon => {
    const result = resolveCharacter(build(eidolon));
    expect(result.ok && result.diagnostics).toEqual([]);
    if (!result.ok) throw new Error('Missing progression');
    expect(result.value.levels.slice(0, 4).map(level => [level.skillId, level.effective])).toEqual([
      [1100401, eidolon >= 3 ? 2 : 1], [1100402, eidolon >= 3 ? 3 : 1],
      [1100403, eidolon >= 5 ? 3 : 1], [1100404, eidolon >= 5 ? 3 : 1],
    ]);
    expect(resolveCharacter({ ...build(), form: 0 }).ok).toBe(false);
  });

  it.each([0, 1, 2, 6])('E%i 首击在读取该段普通伤害后挂减速，并让该段触发天赋', eidolon => {
    const { battle, cast } = scenario(build(eidolon), 1, [enemy], 0.2);
    const runtime = battle([cast('skill', foe)]);
    const state = runtime.advance();
    expect(state.diagnostic).toBeUndefined();
    const main = hits(runtime, 'skill');
    expect(main).toHaveLength(5);
    expect(new Set(main.map(hit => hit.attack)).size).toBe(1);
    expect(main.map(hit => hit.toughness.base)).toEqual([30, 30, 30, 30, 30]);
    expect(main.map(hit => hit.result.critical.probability)).toEqual([0, ...Array(4).fill(eidolon === 6 ? 0.3 : 0)]);
    expect(hits(runtime, 'additional')).toHaveLength(5);
    expect(state.entities.find(e => e.definition.id === owner)?.energy).toBeCloseTo((30 + (eidolon >= 2 ? 15 : 0)) * 1.2);
    expect(state.modifiers.find(m => m.key === slow)).toMatchObject({ holder: foe, source: owner, lifetime: { turns: 2 } });
  });

  it('受到完全效果抵抗的目标既不减速也不触发天赋或 E2 回能', () => {
    const { battle, cast } = scenario(build(2), 1, [{ ...enemy, stats: { ...enemy.stats, effect_res: stat(1) } }]);
    const runtime = battle([cast('skill', foe)]);
    expect(runtime.advance().entities[0]?.energy).toBe(30);
    expect(hits(runtime, 'additional')).toHaveLength(0);
  });

  it.each([0, 1, 4, 6])('E%i 两段终结技先出伤，后禁锢与失重，下一次战技才能使用新减益', eidolon => {
    const { battle, cast } = scenario(build(eidolon, [11004102]), 1,
      [{ ...enemy, natural: true, stats: { ...enemy.stats, spd: white(60) } }]);
    const runtime = battle([cast('ultimate'), cast('skill', foe)]);
    const state = runtime.advance();
    const main = hits(runtime, 'skill');
    expect(main.slice(0, 2).map(hit => hit.result.defense.reduction)).toEqual([0, 0]);
    expect(main.slice(0, 2).map(hit => hit.toughness.base)).toEqual([6, 54]);
    expect(main.slice(2).map(hit => hit.result.defense.reduction)).toEqual(Array(5).fill(0.4));
    expect(main.slice(2).map(hit => hit.result.resistance.reduction)).toEqual(Array(5).fill(eidolon >= 4 ? 0.3 : 0));
    expect(hits(runtime, 'additional')).toHaveLength(5 + 1 + Number(eidolon >= 1));
    expect(facts(runtime, 'timelineAdjusted').filter(f => f.target === foe).map(f => f.amount)).toEqual([
      expect.closeTo(eidolon >= 5 ? 720 : 600), 400,
    ]);
    expect(state.modifiers.find(m => m.key === weightless)).toMatchObject({ holder: foe, values: { remainingDelays: 7 } });
    expect(state.modifiers.filter(m => m.key.includes('HitMark'))).toEqual([]);
  });

  it('目标首段进入待阵亡后仍保留该施法的独立 E1 去重标记', () => {
    const { battle, cast } = scenario(build(1));
    const runtime = battle([cast('ultimate'), { kind: 'loseHp', source: owner, target: foe, amount: 1e7, floor: 1 },
      cast('ultimate')]);
    runtime.advance();
    const rankHits = runtime.history().filter(entry => entry.kind === 'damage' && entry.label === '名的传承');
    expect(rankHits).toHaveLength(1);
  });

  it('效果命中动态转为白值攻击，战技光锥加成结束后归还，行迹另给终结技回能', () => {
    const cone = { id: 23004, level: 80, promotion: 6, rank: 1 };
    const { battle, cast } = scenario(build(0, [11004103], cone), 0.51);
    const runtime = battle([cast('skill', foe), cast('ultimate')]);
    const state = runtime.advance();
    const main = hits(runtime, 'skill');
    expect(main[0]!.result.base.damage).toBeCloseTo(0.36 * (1000 + 240 + 400));
    expect(main[5]!.result.base.damage).toBeCloseTo(0.09 * (1000 + 200));
    expect(state.entities[0]?.energy).toBeCloseTo(30 + 5 + 5);
  });

  it('失重的延后按目标和整次攻击扣次数，惩戒独立叠层，施法者死亡清理失重', () => {
    const { battle, cast } = scenario(build(0, [11004101]), 1, [{ ...enemy, natural: true }]);
    const strike: Step = { kind: 'attack', attack: {
      actor: owner, element: 'imaginary', label: '验证攻击', category: 'basic',
      hits: [0, 1].map(() => ({ targets: [foe], flat: 10, crit: false })),
    } };
    const stacks: (number | undefined)[] = [];
    const readRally: Step = { kind: 'compute', run(view) {
      stacks.push(view.modifiers.find(m => m.key === rally)?.stacks);
      return [];
    } };
    const runtime = battle([cast('ultimate'), strike, readRally, ...Array<Step>(10).fill(strike), readRally,
      { kind: 'loseHp', source: foe, target: owner, amount: 10000 }]);
    const state = runtime.advance();
    const delays = facts(runtime, 'timelineAdjusted').filter(f => f.target === foe && f.amount === 400);
    expect(delays).toHaveLength(8);
    expect(stacks).toEqual([1, 10]);
    expect(state.modifiers.some(m => m.key === weightless)).toBe(false);
  });

  it('秘技仅在入场施加禁锢，禁锢让目标延后而在其下个回合开始时恢复行动', () => {
    const { battle, technique } = scenario(build(), 1, [{ ...enemy, natural: true, initialAgRatio: 0.1 }]);
    const runtime = battle(technique());
    const state = continuePostActions(runtime);
    expect(state.diagnostic).toBeUndefined();
    expect(facts(runtime, 'timelineAdjusted').find(f => f.target === foe)?.amount).toBe(2000);
    expect(facts(runtime, 'actionStarted').find(f => f.actor === foe)).toBeDefined();
    expect(facts(runtime, 'actionSkipped').some(f => f.actor === foe)).toBe(false);
    expect(state.modifiers.some(m => m.key === confine)).toBe(false);
  });

  it('读取正式敌方目录的控制抵抗并使用战斗判定', () => {
    const debuffRes = stageCatalog.enemyData(5034010)?.debuffRes;
    expect(debuffRes).toEqual({ STAT_CTRL: 1 });
    const { battle, technique } = scenario(build(), 1, [{ ...enemy, debuffRes: debuffRes! }]);
    expect(battle(technique()).advance().modifiers.some(m => m.key === confine)).toBe(false);
  });

  it('正式场景允许瓦尔特攻击开战并应用领域，首个合法窗口可严格重建', () => {
    const acheron = acceptancePreset('acheron-moc').configuration.party[0]!.build;
    const result = assemble({ stage: 30127122, seed: 23, party: [{ slot: 1, build: acheron }, { slot: 2, build: build(6) }],
      opening: { initiation: { kind: 'attack', actor: owner }, techniques: [{ actor: owner }] } });
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    const { runtime, definition } = result.value;
    const state = runtime.advance();
    expect(state.diagnostic).toBeUndefined();
    expect(state.window).toBeDefined();
    expect(facts(runtime, 'timelineAdjusted').some(f => f.amount === 2000)).toBe(true);
    expect(BattleRuntime.replay(definition, runtime.exportReplay()).history()).toEqual(runtime.history());
  });

  it('直接新增同源减速和其他参数无关的状态后逐段实时读标志', () => {
    const { battle, cast } = scenario(build(), 0, [{ ...enemy, stats: { ...enemy.stats, effect_res: stat(1) } }]);
    const speedDown: Step = { kind: 'compute', run: view => [buff(view, owner, 'Welt-test-flags', '速度降低', foe, [], {
      values: { speedDown: 1, debuff: 1 },
    })] };
    const runtime = battle([cast('basic', foe), speedDown, cast('basic', foe)]);
    runtime.advance();
    expect(hits(runtime, 'additional')).toHaveLength(1);
  });
});
