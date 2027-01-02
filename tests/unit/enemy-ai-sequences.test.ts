import { describe, expect, it } from 'vitest';
import { skillEligible } from '../../src/battle/eligibility.js';
import { enemyCandidates } from '../../src/battle/enemy-ai.js';
import { bindEnemyWave } from '../../src/battle/enemy-registry.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { composeStage } from '../../src/battle/stage-battle.js';
import { stageCatalog } from '../../src/battle/stage-catalog.js';
import { BattleState } from '../../src/battle/state.js';
import type { BattleDefinition, BattleView, EntityDefinition, EntityProfile, Fact } from '../../src/battle/types.js';
import { continuePostActions } from '../fixtures/battle-input.js';

function stage(id: number) {
  const result = stageCatalog.lookup(id);
  if (!result.ok) throw new Error('关卡缺失 ' + id);
  return result.value;
}

function ally(slot: number, resistance = 0): EntityDefinition {
  const stat = (value: number) => ({ mode: 'split' as const, white: value, convertible: value, converted: 0 });
  return { id: 'ally-' + slot, name: '测试', profile: 'ally', team: 'ally', slot, level: 80,
    stats: { hp: stat(1e7), def: stat(1000), atk: stat(1000), spd: stat(900),
      effect_res: { mode: 'split', convertible: resistance, converted: 0 } } };
}

function scenario(enemy: EntityDefinition, profile: EntityProfile, party: EntityDefinition[]): BattleDefinition {
  return { id: 'enemy-ai', version: 'test', points: 0, pointLimit: 5, opening: [],
    entities: [{ ...enemy, initialAgRatio: 0 }, ...party],
    profiles: [profile, { id: 'ally', skills: [{ id: 'wait', name: '等待', category: 'basic', plan: () => [] }] }] };
}

function single(stageId: number, monsterId: number, party: EntityDefinition[]) {
  const { data } = stage(stageId).occurrences.find(row => row.monsterId === monsterId)!;
  const wave = bindEnemyWave([{ data, slot: 1, id: 'enemy' }]);
  return scenario(wave.entities[0]!, wave.profiles[0]!, party);
}

function candidates(profile: EntityProfile, view: BattleView) {
  const actor = view.entities[0]!;
  const legal = profile.skills.filter(skill => !skill.insertOnly && skillEligible(view, actor, skill));
  return enemyCandidates(legal, view, actor.definition.id);
}

function started(battle: BattleRuntime) {
  return battle.history().filter(row => row.kind === 'event' && row.label === 'skillStarted')
    .map(row => row.detail as Fact).filter(fact => fact.actor === 'enemy');
}

describe('敌方 DSL 序列推进', () => {
  it.each([
    { resistance: 0, second: '300305004', next: 3 },
    { resistance: 1, second: '300305001', next: 1 },
  ])('盛会首动后按实际持续伤害状态选择二动 $second', ({ resistance, second, next }) => {
    const definition = single(30127123, 3003050, [ally(1, resistance)]);
    const battle = new BattleRuntime(definition, { mode: 'seeded', seed: 23 });
    const snapshot = continuePostActions(battle);
    expect(snapshot.diagnostic).toBeUndefined();
    expect(snapshot.window?.actor).toBe('ally-1');
    const skills = started(battle);
    expect(skills.map(fact => fact.skill)).toEqual(['300305002', second]);
    expect(skills[0]!.request).toBeUndefined();
    expect(skills[1]!.request).toBeDefined();
    expect(snapshot.modifiers.some(m => m.holder === 'ally-1' && m.dot)).toBe(resistance === 0);
    expect(snapshot.entities.find(unit => unit.definition.id === 'enemy')).toMatchObject({
      turns: 1, counters: { AIFlag: next, extraActionTurn: 1 },
    });
    expect(BattleRuntime.replay(definition, battle.exportReplay()).snapshot()).toEqual(snapshot);
  });

  it.each(['control', 'break'])('盛会首动结束后遭遇 %s，已经排队的二动无法执行', interrupt => {
    const definition = single(30127123, 3003050, [ally(1)]);
    const battle = new BattleRuntime({ ...definition, fieldListeners: [{
      kind: 'skillEnded', priority: -1, run: () => [], steps: fact => fact.skill !== '300305002' ? [] : interrupt === 'break'
        ? [{ kind: 'selfBreak', target: 'enemy', element: 'fire' }]
        : [{ kind: 'modifier', modifier: { id: 'stun', key: 'stun', name: '控制', source: 'ally-1',
          holder: 'enemy', blocksAction: true } }],
    }] }, { mode: 'seeded', seed: 23 });
    const snapshot = continuePostActions(battle);
    expect(snapshot.diagnostic).toBeUndefined();
    expect(started(battle).map(fact => fact.skill)).toEqual(['300305002']);
    const queued = battle.history().find(row => row.kind === 'event' && row.label === 'requestEnqueued'
      && (row.detail as Fact).actor === 'enemy')?.detail as Fact | undefined;
    expect(queued?.request).toBeDefined();
    expect(battle.history()).toContainEqual(expect.objectContaining({ kind: 'requestCancelled', cause: queued?.request }));
    expect(battle.history().some(row => row.kind === 'requestStarted' && row.cause === queued?.request)).toBe(false);
    expect(snapshot.requests.filter(request => request.kind === 'extraAction')).toEqual([]);
    expect(snapshot.entities.find(unit => unit.definition.id === 'enemy')?.counters.AIFlag).toBe(2);
  });

  it('盛会二动中断后，新回合即使目标仍有持续伤害也从 S02 开始', () => {
    const definition = single(30127123, 3003050, [ally(1)]);
    const profile = definition.profiles[0]!;
    const base = new BattleState(definition).view();
    const counters = Object.freeze({ AIFlag: 2, extraActionTurn: 1 });
    const selected = [1, 2, 1].map(turns => candidates(profile, {
      ...base, active: 'enemy', entities: [{ ...base.entities[0]!, turns, counters }, ...base.entities.slice(1)],
      modifiers: [{ id: 'dot', key: 'dot', name: '持续伤害', holder: 'ally-1', source: 'enemy', dot: true }],
    }).map(skill => skill.id));
    expect(selected).toEqual([['300305004'], ['300305002'], ['300305004']]);
  });

  it.each([
    { flag: 1, survivor: 1, skillId: '501301002', next: 3 },
    { flag: 2, survivor: 4, skillId: '501301001', next: 5 },
  ])('狂徒横扫缺员回退到 $skillId，沿原标志 $flag 推进到 $next', ({ flag, survivor, skillId, next }) => {
    const definition = single(30127121, 5013010, [1, 2, 3, 4].map(slot => ally(slot)));
    const profile = definition.profiles[0]!;
    const base = new BattleState(definition).view();
    // Dead allies retain their formation slots, leaving one valid target at the opposite end.
    const view: BattleView = { ...base, active: 'enemy', entities: base.entities.map(unit =>
      unit.definition.team === 'enemy' ? { ...unit, turns: 1, counters: { AIFlag: flag } }
        : unit.definition.slot === survivor ? unit : { ...unit, hp: 0, lifecycle: 'dead' }) };
    const before = structuredClone(view.entities);
    const selected = candidates(profile, view);
    expect(selected.map(skill => skill.id)).toEqual([skillId]);
    expect(selected[0]!.ai?.when(view, 'enemy')).toBe(true);
    expect(candidates(profile, view)).toEqual(selected);
    const plan = selected[0]!.plan(view, 'enemy');
    expect(plan).toContainEqual({ kind: 'counter', entity: 'enemy', key: 'AIFlag', amount: next, set: true });
    expect(plan.find(step => step.kind === 'attack')).toMatchObject({ attack: { hits: [{ targets: ['ally-' + survivor] }] } });
    expect(view.entities).toEqual(before);
  });

  it('神颅同一序列起点按阶段重选技能，不复用上一阶段的候选', () => {
    const wave = composeStage(stage(30512021));
    const owner = wave.enemies[0]!;
    const profile = wave.enemyProfiles.find(row => row.id === owner.profile)!;
    const base = new BattleState(scenario(owner, profile, [ally(1)])).view();
    const selected = [1, 2, 3, 1].map(phase => candidates(profile, {
      ...base, phase, entities: [{ ...base.entities[0]!, phase, turns: 1, counters: { 'king-ai': 1 } }, ...base.entities.slice(1)],
    }).map(skill => skill.id));
    expect(selected).toEqual([['503501201'], ['503501206'], ['503501211'], ['503501201']]);
  });
});
