import { describe, expect, it } from 'vitest';
import { acceptancePreset, assemble } from '../../src/index.js';
import type { NormalizedCharacterBuild } from '../../src/battle/build-contract.js';
import source from '../../src/battle/data/acheron-moc.json' with { type: 'json' };
import { acheronPassive, acheronProfile } from '../../src/battle/profiles/allies/acheron.js';
import { resolveSkills } from '../../src/battle/resolve-skills.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { PlayerData } from '../../src/battle/scene-types.js';
import type { DamageTrace, EntityDefinition, Fact, SkillCategory, Step } from '../../src/battle/types.js';

const snapshot = source.players.find(p => p.avatarId === 1308) as PlayerData;
const actor = snapshot.id;
const template = acceptancePreset('acheron-moc').configuration.party.find(entry => entry.build.avatarId === 1308)!.build;

function build(eidolon: number, exRankIds: readonly number[] = [], minSkillLevel = false): NormalizedCharacterBuild {
  return { ...template, eidolon, exRankIds, traces: minSkillLevel ? template.traces.map(point =>
    ['1308001', '1308002', '1308003', '1308004'].includes(point.pointId) ? { ...point, rawLevel: 1 } : point) : template.traces };
}

function player(eidolon: number, exRankIds?: readonly number[], minSkillLevel?: boolean): PlayerData {
  const result = resolveSkills(build(eidolon, exRankIds, minSkillLevel));
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return { ...result.value.player, properties: snapshot.properties, stats: snapshot.stats, relics: snapshot.relics,
    relicSets: snapshot.relicSets };
}

const split = (white: number) => ({ mode: 'split' as const, white, convertible: white, converted: 0 });
function unit(id: string, team: 'ally' | 'enemy', slot: number): EntityDefinition {
  return { id, team, slot, name: id, profile: id, level: 80, natural: id === actor, toughness: team === 'enemy' ? 600 : 0,
    weaknesses: ['fire'], stats: { hp: split(50_000), atk: split(100), def: split(500), spd: split(100),
      crit_rate: { mode: 'total', effective: 0 }, crit_dmg: { mode: 'total', effective: 1 } } };
}

function attack(category: SkillCategory, target = 'a'): Step {
  return { kind: 'attack', attack: { actor: 'ally', category, label: category, element: 'physical',
    hits: [{ targets: [target], flat: 100 }] } };
}

function curse(target: string): Step {
  return { kind: 'modifier', modifier: { id: 'curse/' + target, key: 'curse', name: '负面', holder: target,
    source: 'ally', values: { debuff: 1 } } };
}

function battle(data: PlayerData, opening: readonly Step[] = [], samePath = false): BattleRuntime {
  return new BattleRuntime({
    id: 'acheron-eidolons', version: '1', points: 3, pointLimit: 5,
    entities: [unit(actor, 'ally', 1), { ...unit('ally', 'ally', 2), ...(samePath ? { path: data.path } : {}) },
      unit('a', 'enemy', 1), unit('b', 'enemy', 2)],
    profiles: [acheronProfile(data), ...['ally', 'a', 'b'].map(id => ({ id, skills: [] }))],
    opening: [...acheronPassive(data), ...opening],
  });
}

function submit(runtime: BattleRuntime, id: string) {
  const window = runtime.advance().window;
  if (!window) throw new Error(runtime.snapshot().diagnostic ?? '无输入');
  runtime.submit(window.id, id);
}

function cast(runtime: BattleRuntime, id: 'basic' | 'skill') {
  submit(runtime, id);
  submit(runtime, 'a');
  runtime.advance();
}

function hits(runtime: BattleRuntime, attacker = actor, label?: string): DamageTrace[] {
  return runtime.history().flatMap(event => {
    const hit = event.detail as DamageTrace | undefined;
    return event.kind === 'damage' && (!label || event.label === label) && hit?.kind === 'regular' && hit.actor === attacker
      ? [hit] : [];
  });
}

function amount(runtime: BattleRuntime, id: string, holder = actor) {
  return runtime.inspectEntity(holder).resources.find(resource => resource.id === id)?.value ?? 0;
}

describe('黄泉普通星魂', () => {
  it('E1 逐目标读取负面，与奇缘星魂独立', () => {
    for (const [eidolon, chance] of [[0, 0], [1, 0.18], [6, 0.18]] as const) {
      const runtime = battle(player(eidolon), [curse('a'), attack('followUp')]);
      cast(runtime, 'skill');
      expect(hits(runtime).map(hit => hit.result.critical.probability)).toEqual(Array(4).fill([chance, 0]).flat());
      expect(runtime.history().some(event => event.label === '黄泉·奇缘星魂')).toBe(false);
    }
    const runtime = battle(player(0, [130801]), [curse('a'), attack('followUp'), attack('followUp', 'b')]);
    runtime.advance();
    expect(hits(runtime).length).toBeGreaterThan(0);
    expect(hits(runtime).every(hit => hit.result.critical.probability === 0)).toBe(true);
  });

  it('E2 自身回合在选技前增加残梦与集真赤，并按有效虚无人数提高奈落', () => {
    const data = player(2);
    for (const [eidolon, samePath, multiplier, dream] of [
      [1, true, data.traceParameters['1308102']![0], 5], [2, false, 1, 6],
      [2, true, data.traceParameters['1308102']![1], 6], [6, true, data.traceParameters['1308102']![1], 6],
    ] as const) {
      const runtime = battle(player(eidolon), [], samePath);
      expect(runtime.advance().window?.kind).toBe('skill');
      expect(amount(runtime, 'slashed-dream')).toBe(dream);
      expect([amount(runtime, 'crimson-knot', 'a'), amount(runtime, 'crimson-knot', 'b')].sort()).toEqual([0, dream]);
      cast(runtime, 'basic');
      expect(hits(runtime)[0]!.result.original.multiplier).toBe(multiplier);
    }
  });

  it('E2 的自然回合开始效果不由插入额外回合重复触发', () => {
    const runtime = battle(player(2), [{ kind: 'enqueue', request: { actor, kind: 'extra', label: '额外回合',
      steps: [{ kind: 'points', actor, amount: 1 }] } }]);
    runtime.advance();
    expect(runtime.history().some(event => event.label === 'extraTurnStarted')).toBe(true);
    expect(amount(runtime, 'slashed-dream')).toBe(6);
  });

  it('E4 对队友终结技生效且覆盖后入场敌人，普通战技不受益', () => {
    for (const eidolon of [3, 4, 6]) {
      const runtime = battle(player(eidolon), [attack('ultimate'), attack('skill'),
        { kind: 'spawn', entity: { ...unit('c', 'enemy', 3), profile: 'b' } }, attack('ultimate', 'c')]);
      runtime.advance();
      const expected = eidolon >= 4 ? 0.08 : 0;
      expect(hits(runtime, 'ally').map(hit => hit.result.vulnerability.sum)).toEqual([expected, 0, expected]);
    }
  });

  it('E4 的既有目标状态在黄泉退场后继续修正队友命中', () => {
    const lethal: Step = { kind: 'attack', attack: { actor: 'a', category: 'basic', label: '致命攻击', element: 'physical',
      hits: [{ targets: [actor], flat: 999_999 }] } };
    const runtime = battle(player(4), [lethal, attack('ultimate')]);
    const state = runtime.advance();
    expect(state.entities.find(entity => entity.definition.id === actor)?.hp).toBe(0);
    expect(hits(runtime, 'ally').map(hit => hit.result.vulnerability.sum)).toEqual([0.08]);
  });

  it('E6 保留原施放类型，普攻战技兼具终结技伤害且削无弱点韧性', () => {
    for (const id of ['basic', 'skill'] as const) {
      const e5 = battle(player(5));
      const e6 = battle(player(6));
      cast(e5, id);
      cast(e6, id);
      expect(hits(e5).every(hit => hit.toughness.applied === 0 && hit.result.resistance.penetration === 0)).toBe(true);
      expect(hits(e6).every(hit => hit.toughness.applied > 0 && hit.result.resistance.penetration === 0.2 &&
        hit.result.vulnerability.sum === 0.08)).toBe(true);
      const facts = e6.history().filter(event => ['skillStarted', 'attackEnded'].includes(event.label))
        .map(event => event.detail as Fact).filter(fact => fact.actor === actor);
      expect(facts.filter(fact => fact.kind === 'skillStarted')).toEqual([expect.objectContaining({ kind: 'skillStarted', category: id })]);
      expect(facts.find(fact => fact.kind === 'skillStarted')?.categoryAliases).toBeUndefined();
      expect(facts.filter(fact => fact.kind === 'attackEnded')).toEqual([
        expect.objectContaining({ kind: 'attackEnded', category: id, categoryAliases: ['ultimate'] }),
      ]);
    }
  });

  it('正式装配 E0–E6，E3/E5 提升实际普攻、终结技派生段、战技和天赋等级', () => {
    for (let eidolon = 0; eidolon <= 6; eidolon++) {
      const result = assemble({ stage: 30127122, party: [{ slot: 1, build: build(eidolon) }] });
      expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
    }
    for (const minSkillLevel of [false, true]) {
      const e2 = player(2, [], minSkillLevel);
      const e3 = player(3, [], minSkillLevel);
      const e5 = player(5, [], minSkillLevel);
      for (const [key, delta] of [['basic', 1], ['ultimate', 2], ['rain', 2], ['130815', 2], ['130816', 2], ['final', 2]] as const) {
        expect(e3.skills[key]!.level).toBe(e2.skills[key]!.level! + delta);
      }
      for (const key of ['skill', 'talent']) expect(e5.skills[key]!.level).toBe(e3.skills[key]!.level! + 2);
      const basicE3 = battle(e3);
      cast(basicE3, 'basic');
      expect(hits(basicE3)[0]!.result.base.damage).toBeCloseTo(100 * e3.skills.basic!.params[0]!);
      const skillE5 = battle(e5);
      cast(skillE5, 'skill');
      expect(hits(skillE5)[0]!.result.base.damage).toBeCloseTo(100 * e5.skills.skill!.params[0]! * 0.1);

      const ult = battle(e5, [{ kind: 'activateUltimates', source: 'ally' }]);
      const first = ult.advance();
      const target = first.modifiers.find(modifier => modifier.key === 'crimson-knot')!.holder;
      ult.queueUltimate(actor, 'ultimate', first.window!.id);
      for (let i = 0; i < 3; i++) submit(ult, target);
      ult.advance();
      const rainHits = hits(ult, actor, e5.skills.rain!.name!).filter(detail => detail.target === target);
      const finalHit = hits(ult, actor, e5.skills.final!.name!).find(detail => detail.target === target)!;
      for (const [key, part, hit] of [['rain', 0.5, rainHits[0]!], ['130815', 0.3, rainHits[3]!],
        ['130816', 1, rainHits[7]!], ['final', 0.1, finalHit]] as const) {
        const row = e5.skills[key]!;
        expect(hit.result.base.damage).toBeCloseTo(100 * row.params[0]! * part);
        expect(hit.result.resistance.reduction).toBeCloseTo(e5.skills.talent!.params[1]!);
      }
    }
  });
});
