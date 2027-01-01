import { describe, expect, it } from 'vitest';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { composeScenario, ProfileRegistry } from '../../src/battle/composition.js';
import { createEntityProfile, createProfileBehavior } from '../../src/battle/dsl/adapter.js';
import { defineProfile, target, task, expr } from '../../src/battle/dsl/builders.js';
import { compileProfile } from '../../src/battle/dsl/validation.js';
import type { DslProfile, Tasks } from '../../src/battle/dsl/ast.js';
import type { BattleDefinition, EntityDefinition } from '../../src/battle/types.js';
import type { WaveOneData } from '../../src/battle/scene-types.js';
import data from '../../src/battle/data/wave-one.json' with { type: 'json' };
import { continuePostActions } from '../fixtures/battle-input.js';

const stat = (white: number) => ({ white, mode: 'split' as const, convertible: white, converted: 0 });
const ally: EntityDefinition = { id: 'unit', profile: 'unit', team: 'ally', name: 'Unit', slot: 1, level: 1,
  energyMax: 100, stats: { hp: stat(1000), atk: stat(100), def: stat(200), spd: stat(100) } };
const enemy: EntityDefinition = { ...ally, team: 'enemy', profile: 'dummy', id: 'old', natural: false };
const basic = { id: 'basic', name: 'Hit', category: 'basic', ability: 'hit' } as const;
const attack = (multiplier: number) => task.attack({ targets: target.selected(), element: 'physical',
  scaling: { stat: 'atk', multiplier: expr.constant(multiplier) } });
const striker = (ratio = 1) => defineProfile({
  dslVersion: 1, id: 'unit', skills: [{ ...basic, targets: target.livingEnemies() }],
  abilities: { hit: { tasks: [attack(ratio), task.energy(target.self(), 20), task.points(1)] } },
});
function definition(profile: DslProfile, waves = false): BattleDefinition {
  return { id: 'dsl', version: '1', points: 2, pointLimit: 5, opening: [], entities: [ally, enemy],
    profiles: [createEntityProfile(compileProfile(JSON.parse(JSON.stringify(profile)))), { id: 'dummy', skills: [] }],
    ...(waves && { nextWaves: [{ entities: [{ ...enemy, id: 'left' }, { ...enemy, slot: 2, id: 'right' }] }] }) };
}
function play(battle: BattleRuntime) {
  const first = battle.advance();
  expect(first.window?.kind, first.diagnostic).toBe('skill');
  battle.submit(first.window!.id, 'basic');
  const next = battle.advance();
  if (next.window?.kind === 'target') battle.submit(next.window.id, 'old');
  return continuePostActions(battle);
}

describe('DSL runtime', () => {
  it('A runs the JSON builder example through standard damage and rejects changed rules on replay', () => {
    const scene = definition(striker());
    const battle = new BattleRuntime(scene);
    const state = play(battle);
    expect(state.status, state.diagnostic).toBe('waiting');
    expect(state.entities[0]!.energy).toBe(20);
    expect(state.points).toBe(3);
    const loss = 1000 - state.entities[1]!.hp;
    expect(loss).toBeGreaterThan(0);
    const double = definition(striker(2));
    expect(1000 - play(new BattleRuntime(double)).entities[1]!.hp).toBeCloseTo(2 * loss);
    expect(BattleRuntime.replay(scene, battle.exportReplay()).history()).toEqual(battle.history());
    expect(() => BattleRuntime.replay(double, battle.exportReplay())).toThrow();
  });

  it('E isolates calls and propagates outer assignments through nested blocks', () => {
    const local = { kind: 'local', key: 'n' } as const;
    const battle = new BattleRuntime(definition({
      ...striker(), skills: [basic],
      abilities: {
        hit: { tasks: [
          { kind: 'let', key: 'n', value: 2 },
          { kind: 'repeat', count: 2, tasks: [
            task.template('reward', { x: local }),
            { kind: 'if', when: true, then: [{ kind: 'set', key: 'n', value: expr.add(local, 1) }] },
          ] },
          task.energy(target.self(), local),
        ] },
        grant: { params: ['amount'], tasks: [task.energy(target.self(), { kind: 'param', key: 'amount' })] },
      },
      templates: { reward: { params: ['x'], tasks: [
        { kind: 'let', key: 'n', value: expr.mul({ kind: 'param', key: 'x' }, 3) },
        task.call('grant', { amount: local }),
      ] } },
    }));
    const state = play(battle);
    expect(state.entities[0]?.energy, state.diagnostic).toBe(6 + 9 + 4);
    expect(battle.history().filter(row => row.label === 'skillStarted')).toHaveLength(1);
  });

  it('G carries a threshold across waves, bounces twice, then earns another stack', () => {
    const enemies = target.livingEnemies();
    const mark = task.apply('charge');
    const scene = definition({
      ...striker(), skills: [{ ...basic, targets: enemies },
        { id: 'burst', name: 'Burst', ability: 'burst', category: 'followUp', insertOnly: true }],
      modifiers: { charge: { name: 'Charge', match: 'source', reapply: 'stack', maxStacks: 2,
        triggers: [{ timing: 'sync', event: 'entitySpawned', when: {
          kind: 'compare', op: 'ge', left: { kind: 'stacks', key: 'charge', of: target.self() }, right: 2,
        }, tasks: [{ kind: 'request', skill: 'burst', action: 'followUp', key: 'burst', acrossWave: 'retain' }] }] } },
      triggers: [{ timing: 'steps', event: 'battleStarted', tasks: [mark] },
        { timing: 'steps', scope: 'actor', event: 'damage', when: { kind: 'category', category: 'basic' }, tasks: [mark] }],
      abilities: {
        hit: { tasks: [attack(100)] },
        burst: { tasks: [{ kind: 'remove', targets: target.self(), key: 'charge' },
          task.template('bounce', { count: 2 }), mark] },
      },
      templates: { bounce: { params: ['count'], tasks: [
        { kind: 'repeat', count: { kind: 'param', key: 'count' },
          tasks: [{ kind: 'choose', of: enemies, tasks: [attack(1)] }] },
      ] } },
    }, true);
    const battle = new BattleRuntime(scene, { seed: 72 });
    const state = play(battle);
    expect(state.wave, state.diagnostic).toBe(2);
    const log = battle.history();
    expect(log.filter(e => e.kind === 'requestStarted')).toHaveLength(1);
    const choices = log.filter(e => e.kind === 'decision' && e.label.includes('/templates/bounce'));
    expect(choices).toHaveLength(2);
    const damage = log.filter(e => e.kind === 'event' && e.label === 'damage');
    expect(damage.map(e => (e.detail as { target: string }).target)).toEqual(
      ['old', ...choices.map(e => (e.detail as { selected: string }).selected)]);
    expect(state.modifiers).toMatchObject([{ stacks: 1 }]);
    expect(BattleRuntime.replay(scene, battle.exportReplay()).history()).toEqual(log);
  });

  it('composes an entity and attached behavior via the registry with an imperative enemy', () => {
    const build = (data as WaveOneData).players.find(p => p.id === 'archer')!;
    const behavior = createProfileBehavior(compileProfile(defineProfile({
      dslVersion: 1, id: 'attachment', skills: [], abilities: {},
      triggers: [{ event: 'battleStarted', timing: 'sync', tasks: [{ kind: 'field', key: 'signal', amount: 1 }] }],
    })));
    const registry = new ProfileRegistry([{ avatarId: build.avatarId, form: build.form,
      profiles: owner => [{ ...createEntityProfile(compileProfile({ ...striker(), id: owner.id })), behaviors: [behavior] }] }]);
    const scene = composeScenario(registry, { id: 'mixed', version: '1', party: [{ slot: 1, build }],
      enemies: [enemy], enemyProfiles: [{ id: 'dummy', skills: [], listeners: () => [
        { kind: 'battleStarted', run: () => [{ kind: 'fieldResource', key: 'signal', amount: 2 }] },
      ] }], points: 3, pointLimit: 5 });
    const state = new BattleRuntime(scene).advance();
    expect(state.status, state.diagnostic).toBe('waiting');
    expect(state.fieldResources?.signal).toBe(3);
  });

  it('initializes counters once across a synchronous batch and records actual deltas', () => {
    const add = { kind: 'counter', key: 'n', amount: 1, targets: target.self() } as const;
    const scene = definition({ ...striker(), counters: { n: 3 }, triggers: [
      { timing: 'sync', event: 'battleStarted', tasks: [add, add] },
      { timing: 'sync', event: 'resourceChanged', tasks: [task.energy(target.self(), { kind: 'eventAmount' })] },
    ] });
    const state = new BattleRuntime(scene).advance();
    expect(Object.values(state.entities[0]!.counters)).toEqual([5]);
    expect(state.entities[0]!.energy).toBe(2);
  });

  it('locates a runaway synchronous reaction using the engine budget', () => {
    const scene = definition({ ...striker(), triggers: [
      { timing: 'sync', event: 'battleStarted', tasks: [{ kind: 'field', key: 'tick', amount: 1 }] },
      { timing: 'sync', event: 'resourceChanged', tasks: [{ kind: 'field', key: 'tick', amount: 1 }] },
    ] });
    const state = new BattleRuntime(scene, { budget: 100 }).advance();
    expect(state.status).toBe('blocked');
    expect(state.diagnostic).toContain('unit/profile/triggers/1');
  });

  it('samples per-holder stacks, summons and dismisses a linked unit', () => {
    const scene = definition({ ...striker(), skills: [basic],
      modifiers: { seal: { name: 'Seal', match: 'holder', reapply: 'refresh' } },
      abilities: { hit: { tasks: [
        { kind: 'spawn', id: 'partner', slot: 2, profile: 'dummy', hp: 100, speed: 100 },
        { kind: 'apply', key: 'seal', targets: { kind: 'allies' }, stacks: { kind: 'slot', of: { kind: 'candidate' } } },
        task.energy(target.self(), { kind: 'stacks', key: 'seal', of: {
          kind: 'difference', left: { kind: 'allies' }, right: target.self(),
        } }),
        { kind: 'depart', targets: { kind: 'difference', left: { kind: 'allies' }, right: target.self() } },
      ] } },
    });
    const state = play(new BattleRuntime(scene));
    expect(state.status, state.diagnostic).toBe('waiting');
    expect(state.entities[0]!.energy).toBe(2);
    expect(state.entities.find(e => e.definition.id === 'partner')?.lifecycle).toBe('departed');
  });

  it.each<[Tasks, string]>([
    [[task.energy(target.self(), { kind: 'div', left: 1, right: 0 })], 'execution'],
    [[{ kind: 'repeat', count: expr.add(256, 1), tasks: [] }], 'repeat'],
    [[{ kind: 'repeat', count: 101, tasks: [{ kind: 'repeat', count: 100, tasks: [{ kind: 'if', when: false, then: [] }] }] }], 'budget'],
  ])('blocks invalid execution with a task path (%s)', (tasks, code) => {
    const battle = new BattleRuntime(definition({ ...striker(), skills: [basic], abilities: { hit: { tasks } } }),
      { budget: 200_000, checkpoints: false });
    const state = play(battle);
    expect(state.status).toBe('blocked');
    expect(state.diagnostic).toContain('[' + code + '] unit/skills/basic/abilities/hit/tasks/');
  });
});
