import { describe, expect, it } from 'vitest';
import { composeBuild, ProfileRegistry } from '../../src/battle/composition.js';
import { energyGain } from '../../src/battle/energy.js';
import { remembranceTrailblazerDefinition } from '../../src/battle/profiles/allies/remembrance-trailblazer.js';
import { resolveCharacter } from '../../src/battle/profiles/player-catalog.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { NormalizedCharacterBuild } from '../../src/battle/build-contract.js';
import type { BattleDefinition, DamageTrace, EntityDefinition, Fact, Step } from '../../src/battle/types.js';
import { continuePostActions } from '../fixtures/battle-input.js';

const owner = 'remembrance-trailblazer';
const spirit = `${owner}:mimi:1`;

function build(avatarId: number, eidolon: number, traces: number[], level = 80): NormalizedCharacterBuild {
  return { key: 'phase-six-mimi', avatarId, form: 0, eidolon, level, promotion: level === 80 ? 6 : 0,
    relics: [], exRankIds: [], traces: [1, 2, 3, 4, 7, 301, 302, ...traces].map(id => ({
      pointId: String(avatarId * 1000 + id), rawLevel: 1,
    })) };
}

function unit(id: string, team: EntityDefinition['team'], slot: number, hp = 100_000): EntityDefinition {
  const seed = (value: number) => ({ mode: 'split' as const, white: value, convertible: value, converted: 0 });
  return { id, name: id, team, slot, level: 80, profile: 'synthetic', natural: false, element: 'ice',
    stats: { hp: seed(hp), spd: seed(100), atk: seed(300), def: seed(1000),
      crit_dmg: { mode: 'split', convertible: 0.5, converted: 0 }, crit_rate: { mode: 'split', convertible: 0, converted: 0 } } };
}

function scenario(input: NormalizedCharacterBuild, opening: readonly Step[] = [], allies: readonly EntityDefinition[] = []): BattleDefinition {
  const resolved = resolveCharacter(input);
  if (!resolved.ok) throw new Error(JSON.stringify(resolved.diagnostics));
  const registry = new ProfileRegistry([remembranceTrailblazerDefinition(input.avatarId)]);
  const { entity, profiles } = composeBuild(registry, { build: resolved.value.player, slot: 1, servant: resolved.value.servant!, initialEnergy: 160 });
  return { id: 'phase-six-mimi', version: 'test', points: 3, pointLimit: 5,
    entities: [entity, ...allies, unit('enemy', 'enemy', 1)],
    profiles: [...profiles, { id: 'synthetic', skills: [] }], opening };
}

function choose(battle: BattleRuntime, option: string): void {
  const input = battle.advance().window;
  expect(input?.options.map(({ id }) => id)).toContain(option);
  battle.submit(input!.id, option);
  continuePostActions(battle);
}

function useUltimate(battle: BattleRuntime): void {
  const input = battle.advance().window;
  expect(input).toBeDefined();
  battle.queueUltimate(owner, 'ultimate', input!.id);
  continuePostActions(battle);
}

function state(battle: BattleRuntime, id: string) {
  return battle.snapshot().entities.find(({ definition }) => definition.id === id)!;
}

function facts(battle: BattleRuntime, kind: Fact['kind']): Fact[] {
  return battle.history().filter(entry => entry.kind === 'event' && entry.label === kind).map(({ detail }) => detail as Fact);
}

describe('记忆开拓者和迷迷', () => {
  it.each([8007, 8008])('使用 %i 的技能点和星魂解析忆师及忆灵', avatarId => {
    for (let eidolon = 0; eidolon <= 6; eidolon++) {
      const result = resolveCharacter(build(avatarId, eidolon, [501], 20));
      if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
      expect(result.diagnostics).toEqual([]);
      expect(result.value.player.avatarId).toBe(avatarId);
      expect(result.value.player.traceParameters[String(avatarId * 1000 + 501)]).toEqual([2]);
      expect(result.value.player.skills.enhancedBasic).toMatchObject({ id: avatarId * 100 + 8, level: eidolon >= 5 ? 2 : 1 });
      expect(result.value.player.skills.enhancedSkill).toMatchObject({ id: avatarId * 100 + 9, level: eidolon >= 3 ? 3 : 1 });
      expect(result.value.servant?.skills['1800701']?.level).toBe(eidolon >= 5 ? 2 : 1);
      expect(result.value.servant?.skills['1800703']?.level).toBe(eidolon >= 3 ? 2 : 1);
    }
  });

  it.each([false, true])('PointSpecial1=%s 时独立判定史诗，终结技由迷迷攻击', activate => {
    const battle = new BattleRuntime(scenario(build(8008, 6, activate ? [501] : [])));
    useUltimate(battle);
    const damage = battle.history().find(({ kind, label }) => kind === 'damage' && label === '一起上吧，迷迷！')?.detail as DamageTrace;
    expect(damage.actor).toBe(spirit);
    expect(damage.result.critical).toMatchObject({ multiplier: expect.any(Number) });
    expect(damage.result.critical.multiplier).toBeGreaterThan(1);
    expect(state(battle, owner).energy).toBe(5);
    expect(state(battle, spirit).definition).toMatchObject({ summoner: owner, panelEnergyMax: 160 });
    expect(state(battle, spirit).maxHp).toBeCloseTo(state(battle, owner).maxHp * 0.56 + 448);
    expect(state(battle, owner).counters['mimi-epic'] ?? 0).toBe(activate ? 1 : 0);
    const window = battle.advance().window;
    expect(window?.actor).toBe(owner);
    expect(window?.options.map(({ id }) => id)).toContain(activate ? 'enhancedBasic' : 'basic');
    if (activate) {
      choose(battle, 'enhancedBasic');
      const participants = battle.history().filter(({ kind, label }) => kind === 'damage' && label === '明天，一同写下！')
        .map(({ detail }) => (detail as DamageTrace).actor);
      expect(participants).toEqual([owner, spirit]);
      expect(state(battle, owner).counters['mimi-epic']).toBe(0);
    }
  });

  it('记录实收普通能量，保留不足 10 的累计并区分使用前和充满后的行动', () => {
    const ally = { ...unit('ally', 'ally', 2), energyMax: 100, initialEnergy: 96 };
    const scenarioData = scenario(build(8007, 0, [101, 102]), [], [ally]);
    const battle = new BattleRuntime({ ...scenarioData, opening: [
      { kind: 'compute', run: view => energyGain(view, { origin: 'external', affected: 'ally', amount: 30, scaling: 'fixed' }) },
    ] });
    // The first summon gains 50 + 40. Energy recovered before it has no effect.
    choose(battle, 'skill');
    expect(facts(battle, 'resourceChanged').find(({ resource }) => resource?.key === 'mimi-charge')?.resource?.after).toBe(90);
    expect(state(battle, owner).energy).toBe(160);
    useUltimate(battle);
    choose(battle, 'enhancedSkill');
    const next = battle.advance().window;
    expect(next).toMatchObject({ actor: spirit, kind: 'target' });
    expect(state(battle, spirit).counters['mimi-charge']).toBe(100);
    expect(facts(battle, 'extraTurnStarted')).toHaveLength(0);
    choose(battle, owner);
    expect(state(battle, spirit).counters['mimi-charge']).toBeLessThan(100);
    expect(battle.snapshot().modifiers.some(({ key, holder }) => key === 'mimi-support' && holder === owner)).toBe(true);
    expect(facts(battle, 'energyChanged').find(({ target }) => target === 'ally')?.amount).toBe(4);
  });

  it('自己的普通行动达到充能阈值后在相同 AV 获得下一自然行动', () => {
    const definition = scenario(build(8007, 0, [102]));
    const summon = definition.profiles[0]!.skills.find(({ id }) => id === 'skill')!;
    const battle = new BattleRuntime({ ...definition, opening: [
      { kind: 'compute', run: view => summon.plan(view, owner) },
      { kind: 'counter', entity: spirit, key: 'mimi-charge', amount: 98, set: true },
    ] });
    expect(continuePostActions(battle).window).toMatchObject({ actor: spirit, kind: 'target' });
    const turns = battle.history().filter(entry => entry.kind === 'turnStarted' && entry.label === spirit);
    expect(turns).toHaveLength(2);
    expect(turns[0]?.av).toBe(turns[1]?.av);
    expect(facts(battle, 'extraTurnStarted')).toHaveLength(0);
  });

  it.each([0, 1, 4, 6])('核对 E%i 声援共享、能量上限倍率、E2 额度和 E4 门控', eidolon => {
    const ally = { ...unit('ally', 'ally', 2), energyMax: 120 };
    const summonAlly = { ...unit('allyServant', 'ally', 5), summoner: ally.id, energyOwner: 'summoner' as const };
    const empty = unit('noEnergy', 'ally', 3);
    const definition = scenario(build(8007, eidolon, [103]), [], [ally, summonAlly, empty]);
    const summon = definition.profiles[0]!.skills.find(({ id }) => id === 'skill')!;
    const aid = definition.profiles[1]!.skills.find(({ id }) => id === 'servant-skill')!;
    const cast = (actor: string): Step => ({ kind: 'skillUse', use: {
      actor, skill: 'synthetic', category: 'skill', execute: () => [],
    } });
    const damage = (actor: string): Step => ({ kind: 'attack', attack: {
      actor, label: `${actor}伤害`, category: 'skill', element: 'ice', damageKind: 'additional',
      hits: [{ targets: ['enemy'], flat: 1000, crit: false }],
    } });
    const battle = new BattleRuntime({ ...definition, opening: [
      { kind: 'compute', run: view => summon.plan(view, owner) },
      { kind: 'compute', run: view => aid.plan(view, spirit, 'ally') },
      { kind: 'energy', entity: owner, amount: -30 },
      cast('allyServant'), cast('allyServant'), cast('noEnergy'),
      damage('ally'), damage('allyServant'), damage('noEnergy'),
    ] });
    expect(battle.advance().diagnostic).toBeUndefined();
    const rankTwo = facts(battle, 'energyChanged').filter(({ actor, target }) => actor === 'allyServant' && target === owner);
    expect(rankTwo.map(({ amount }) => amount)).toEqual(eidolon >= 2 ? [8] : []);
    expect(facts(battle, 'resourceChanged').filter(({ actor, resource }) => actor === 'allyServant' && resource?.key === 'mimi-charge')).toEqual([]);
    expect(facts(battle, 'resourceChanged').filter(({ actor, resource }) => actor === 'noEnergy' && resource?.key === 'mimi-charge')
      .map(({ amount }) => amount)).toEqual(eidolon >= 4 ? [3] : []);
    const traces = battle.history().filter(({ kind }) => kind === 'damage').map(({ detail }) => detail as DamageTrace);
    const copies = traces.filter(({ trueDamage }) => trueDamage);
    expect(copies.map(({ actor }) => actor)).toEqual(eidolon >= 1 ? ['ally', 'allyServant'] : ['ally']);
    for (const copy of copies) {
      const root = traces.find(({ actor, trueDamage }) => actor === copy.actor && !trueDamage)!;
      expect(copy.result.damage).toBeCloseTo(root.result.damage * ((eidolon >= 5 ? 0.2 : 0.18) + 0.04));
    }
  });

  it('声援覆盖敌方回合的灼烧伤害且回调不会重复触发', () => {
    const ally = unit('ally', 'ally', 2);
    const definition = scenario(build(8007, 0, []), [], [ally]);
    const summon = definition.profiles[0]!.skills.find(({ id }) => id === 'skill')!;
    const aid = definition.profiles[1]!.skills.find(({ id }) => id === 'servant-skill')!;
    const battle = new BattleRuntime({ ...definition, entities: definition.entities.map(unit => unit.id === 'enemy'
      ? { ...unit, natural: true, initialAgRatio: 0 }
      : unit), opening: [
      { kind: 'compute', run: view => summon.plan(view, owner) },
      { kind: 'compute', run: view => aid.plan(view, spirit, ally.id) },
      { kind: 'modifier', modifier: { id: 'test-burn', source: ally.id, holder: 'enemy', key: 'burn', name: '测试灼烧',
        lifetime: { entity: 'enemy', turns: 1, boundary: 'start' }, breakEffect: {
          actor: ally.id, target: 'enemy', element: 'fire', cause: 'test-burn', attack: 'test-burn', hit: 1,
          attackerLevel: 80, maxToughness: 60, breakEffect: 0,
        } } },
    ] });
    expect(continuePostActions(battle).diagnostic).toBeUndefined();
    const [root, echo] = battle.history().filter(entry => entry.kind === 'damage').map(({ detail }) => detail as DamageTrace);
    expect(root).toMatchObject({ kind: 'break', damageKind: 'dot', actor: ally.id });
    expect(echo).toMatchObject({ kind: 'regular', trueDamage: true, actor: ally.id });
    expect(echo!.result.damage).toBeCloseTo(root!.result.damage * 0.18);
  });
});
