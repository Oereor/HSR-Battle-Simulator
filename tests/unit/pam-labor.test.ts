import { expect, it } from 'vitest';
import scene from '../../src/battle/data/elation-moc.json' with { type: 'json' };
import { BattleRuntime } from '../../src/battle/runtime.js';
import { punchline } from '../../src/battle/profiles/elation.js';
import { pamKingDecision, pamKingProfile, pamKingProfiles } from '../../src/battle/profiles/pam-king.js';
import type { EnemyData } from '../../src/battle/scene-types.js';
import type { BattleDefinition, DamageTrace, EntityDefinition, Step } from '../../src/battle/types.js';
import { continuePostActions } from '../fixtures/battle-input.js';

const boss = scene.waves[1]!.enemies[0] as EnemyData;
const split = (value: number, white = false) => ({ mode: 'split' as const, ...(white ? { white: value } : {}), convertible: value, converted: 0 });
it.each([
  [1, 1, false, 1, 2], [1, 2, true, 1, 2], [1, 2, false, 3, 3], [1, 3, false, 1, 4],
  [1, 4, true, 1, 4], [1, 4, false, 2, 3], [2, 1, false, 4, 2], [2, 2, true, 1, 2],
  [2, 2, false, 2, 3], [2, 3, false, 2, 4], [2, 4, true, 2, 4], [2, 4, false, 5, 5],
  [2, 5, false, 6, 6], [2, 6, true, 1, 8], [2, 6, false, 1, 7], [2, 7, false, 4, 8],
  [2, 8, false, 2, 3],
] as const)('帕姆王阶段 %i AIFlag %i（OneMore=%s）匹配原生技能与下一标志 %i/%i', (phase, flag, oneMore, skill, next) => {
  expect(pamKingDecision(phase, flag, oneMore)).toEqual([skill, next]);
});

function unit(id: string, slot: number, team: 'ally' | 'enemy', hp: number, spd: number): EntityDefinition {
  return { id, name: id, team, slot, profile: id, level: 80, natural: team === 'ally',
    stats: { hp: split(hp, true), atk: split(100, true), def: split(100, true), spd: split(spd, true),
      crit_rate: split(0), crit_dmg: split(0) } };
}

it.each([
  { phase: 1, turns: [[1, 3, 3], [1, 2, 3], [1, 2, 3]] },
  { phase: 2, turns: [[4, 2, 3], [2, 5, 5], [6, 1, 7]] },
])('帕姆王阶段 $phase 首动有 OneMore，二动消耗后按无 OneMore 分支推进', ({ phase, turns }) => {
  const definition: BattleDefinition = {
    id: 'pam-sequence', version: '1', points: 0, pointLimit: 5,
    entities: [unit('hero', 1, 'ally', 1_000_000, 100),
      { ...unit(boss.id, 1, 'enemy', 1_000_000, 125), natural: true, phaseHp: [1_000_000] }],
    profiles: [pamKingProfile(boss), { id: 'hero', skills: [
      { id: 'wait', name: '等待', category: 'basic', plan: () => [] },
    ] }],
    opening: phase === 1 ? [] : [{ kind: 'fixedDamage', source: 'hero', target: boss.id, amount: 1_000_000 }],
  };
  const battle = new BattleRuntime(definition, { mode: 'seeded', seed: 1 });
  const expected = phase === 2 ? [[0, 'ability', 'phase-recovery']] : [];
  for (const [index, [first, second, next]] of turns.entries()) {
    const state = continuePostActions(battle);
    expect(state.window?.actor, state.diagnostic).toBe('hero');
    const skills = battle.history().filter(row => row.kind === 'event' && row.label === 'skillStarted' &&
      (row.detail as { actor: string }).actor === boss.id);
    const av = (index + 1) * 80;
    expected.push([av, 'natural', '50140200' + first], [av, 'extraAction', '50140200' + second]);
    expect(skills.map(row => [row.av, row.context.actionKind, (row.detail as { skill: string }).skill]))
      .toEqual(expected);
    const charging = phase === 2 && index === 1;
    const pam = state.entities.find(e => e.definition.id === boss.id)!;
    expect(pam).toMatchObject({ phase, turns: index + 1, counters: { AIFlag: next } });
    expect(pam.toughnessLocked ?? false).toBe(charging);
    expect(state.modifiers.some(m => m.key === 'pam-charge')).toBe(charging);
    if (index + 1 < turns.length) battle.submit(state.window!.id, 'wait');
  }
  expect(BattleRuntime.replay(definition, battle.exportReplay()).snapshot()).toEqual(battle.snapshot());
});

function scenario(category: 'basic' | 'skill'): BattleDefinition {
  const enemies = ['pam-king', 'target-2'].map((id, index) => id === boss.id
    ? { id: boss.id, name: boss.name, team: 'enemy' as const, slot: index + 1, profile: boss.id, level: boss.level,
      natural: false, initialAgRatio: 1, elite: true, stats: { hp: split(1_000_000, true), atk: split(100, true),
        def: split(100, true), spd: split(20, true), crit_rate: split(0), crit_dmg: split(0) } }
    : unit(id, index + 1, 'enemy', 1_000_000, 20));
  return { id: 'pam-labor', version: '1', points: 0, pointLimit: 5,
    entities: [unit('hero', 1, 'ally', 100_000, 900), ...enemies],
    profiles: [pamKingProfile(boss), ...enemies.filter(e => e.profile !== boss.id).map(e => ({ id: e.profile, skills: [] })),
      { id: 'hero', skills: [{ id: 'basic', name: '普攻', category, plan: () => [{ kind: 'attack', attack: {
        actor: 'hero', label: '普攻', category, element: 'quantum', hits: [{ targets: enemies.map(e => e.id), flat: 1, crit: false }],
      } }] }] }],
    opening: [{ kind: 'modifier', modifier: { id: 'labor', key: 'MCommon_Pam_ElationControl', name: '劳动最快乐！',
      source: boss.id, holder: 'hero' } },
    ],
  };
}

it('劳动状态下普攻对本次攻击的所有目标追加真伤，笑点按攻击事件只增加一次', () => {
  const battle = new BattleRuntime(scenario('basic'));
  const start = continuePostActions(battle);
  const before = new Map(start.entities.filter(e => e.definition.team === 'enemy').map(e => [e.definition.id, e.hp]));
  battle.submit(start.window!.id, 'basic');
  const after = continuePostActions(battle);
  for (const target of ['pam-king', 'target-2']) {
    expect(before.get(target)! - after.entities.find(e => e.definition.id === target)!.hp).toBeGreaterThan(20_000);
  }
  expect(after.fieldResources?.[punchline]).toBe(5);
});

it('劳动状态下战技回复战技点一次', () => {
  const battle = new BattleRuntime({ ...scenario('skill'), points: 0 });
  const start = continuePostActions(battle);
  battle.submit(start.window!.id, 'basic');
  expect(continuePostActions(battle).points).toBe(1);
});

function resolveEnemySkill(skillId: number, lethal = false) {
  const nanny = scene.waves[1]!.summons[0] as EnemyData;
  const owner = skillId < 501400000 ? nanny : boss;
  const profile = pamKingProfiles(boss, nanny, scene.pamEvents).find(p => p.id === owner.id)!;
  const cast = (id: number): Step => ({ kind: 'compute', run: view =>
    profile.skills.find(skill => skill.id === String(id))!.plan(view, owner.id) });
  const battle = new BattleRuntime({
    id: 'enemy-hits', version: '1', points: 0, pointLimit: 5,
    entities: [{ ...unit('hero', 1, 'ally', 100_000, 900), energyMax: 200 },
      ...(lethal ? [unit('fragile', 2, 'ally', 1, 100)] : []), unit(owner.id, 1, 'enemy', 100_000, 20)],
    profiles: [profile, { id: 'fragile', skills: [] },
      { id: 'hero', skills: [{ id: 'wait', name: '等待', category: 'basic', plan: () => [] }] }],
    opening: [...(skillId === 501402006 ? [cast(501402005)] : []), cast(skillId)],
  }, { mode: 'seeded', seed: 1 });
  const state = battle.advance();
  expect(state.status, state.diagnostic).toBe('waiting');
  return battle;
}

it.each([
  [501402002, [18, 18, 18, 18, 28], 10],
  [501402004, [20, 20, 20, 40], 10],
  [501402006, [5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 50], 15],
  [501212001, [20, 20, 20, 20, 20], 10],
  [501212002, [20, 10, 10, 10, 50], 10],
] as const)('敌方技能 %i 保留每段伤害与单次攻击身份', (id, shares, energy) => {
  const battle = resolveEnemySkill(id);
  const history = battle.history();
  const hits = history.filter(e => e.kind === 'damage').map(e => e.detail as DamageTrace);
  expect(hits.map(h => h.hit)).toEqual(shares.map((_, i) => i + 1));
  expect(new Set(hits.map(h => h.attack)).size).toBe(1);
  const total = hits.reduce((sum, h) => sum + h.result.damage, 0);
  hits.forEach((h, i) => expect(100 * h.result.damage / total).toBeCloseTo(shares[i]!, 8));
  expect(history.filter(e => e.label === 'attackEnded')).toHaveLength(1);
  expect(battle.inspectEntity('hero').entity.energy).toBeCloseTo(energy);
});

it('饱和式大扫除在首次伤害前移除蓄力，结算后解除弱点保护', () => {
  const battle = resolveEnemySkill(501402006);
  const history = battle.history();
  const release = history.findIndex(e => e.label === 'modifierRemoved' && (e.detail as { modifier: string }).modifier.includes('/pam-charge/'));
  expect(release).toBeGreaterThanOrEqual(0);
  expect(release).toBeLessThan(history.findIndex(e => e.kind === 'damage'));
  expect(battle.inspectEntity(boss.id).entity.toughnessLocked).toBe(false);
});

it('强效肥皂泡只向伤害后仍存活的目标施加劳动', () => {
  const battle = resolveEnemySkill(501402004, true);
  expect(battle.inspectEntity('fragile').entity.hp).toBe(0);
  expect(battle.snapshot().modifiers.filter(m => m.key === 'MCommon_Pam_ElationControl').map(m => m.holder))
    .toEqual(['hero']);
});
