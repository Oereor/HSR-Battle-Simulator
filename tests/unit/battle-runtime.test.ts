import { describe, expect, it } from 'vitest';
import { inputFingerprint } from '../../src/battle/replay-identity.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { BattleDefinition, Effect, EntityDefinition, Fact, Modifier, Step } from '../../src/battle/types.js';

function actor(id: string, team: EntityDefinition['team'], options: Partial<EntityDefinition> = {}): EntityDefinition {
  const split = (white: number) => ({ white, mode: 'split' as const, convertible: white, converted: 0 });
  return {
    id, name: id, profile: id, team, slot: 1, level: 80, energyMax: 100, stats: {
      hp: split(1000), atk: split(200), def: split(400), spd: split(team === 'ally' ? 100 : 80),
      crit_rate: { mode: 'total', effective: 0.5 }, crit_dmg: { mode: 'total', effective: 0.5 },
    }, ...options,
  };
}

function scenario(opening: readonly Step[], enemies = [actor('target', 'enemy')]): BattleDefinition {
  const entities = [actor('ally', 'ally'), ...enemies];
  return {
    id: 'test', version: '1', entities, opening, points: 3, pointLimit: 5,
    profiles: entities.map(({ id }) => ({
      id, skills: [{ id: 'wait', name: 'Wait', category: 'basic', plan: () => [] }],
    })),
  };
}

function testModifier(id: string, listeners: Modifier['listeners'] = []): Effect {
  return { kind: 'modifier', modifier: { id, key: id, name: id, holder: 'ally', source: 'ally', listeners } };
}

describe('Headless battle runtime', () => {
  it('一起结算连携攻击，保留各攻击者与攻击结束事件，再恢复耗尽的共享生命阶段', () => {
    const owner = actor('pool', 'enemy', { natural: false, selectable: false, phaseHp: [1000] });
    const part = actor('part', 'enemy', { natural: false, hpOwner: owner.id });
    const partner = actor('partner', 'ally', { natural: false, slot: 2 });
    const fixture = scenario([{
      kind: 'jointAttack', label: 'joint', attacks: ['ally', partner.id].map(source => ({
        actor: source, label: source, category: 'skill', element: 'physical', trueDamage: true,
        hits: [{ targets: [part.id], flat: 1100, crit: false }],
      })),
    }], [owner, part]);
    const battle = new BattleRuntime({ ...fixture, entities: [...fixture.entities, partner],
      profiles: [...fixture.profiles, { id: partner.profile, skills: [] }] });
    const snapshot = battle.advance();
    expect(snapshot.diagnostic).toBeUndefined();
    const facts = battle.history().filter(event => event.kind === 'event').map(event => event.detail as Fact);
    const actions = facts.filter(fact => fact.kind === 'damage' || fact.kind === 'attackEnded' || fact.kind === 'phaseDepleted');
    expect(actions.map(fact => [fact.kind, fact.actor])).toEqual([
      ['damage', 'ally'], ['damage', 'partner'], ['attackEnded', 'ally'], ['attackEnded', 'partner'], ['phaseDepleted', 'ally'],
    ]);
    expect(actions[0]?.attack).not.toBe(actions[1]?.attack);
    expect(actions[0]?.attack).toBe(actions[2]?.attack);
    expect(actions[1]?.attack).toBe(actions[3]?.attack);
    expect(facts.filter(fact => fact.kind === 'phaseStarted' && fact.target === owner.id)).toHaveLength(1);
    expect(snapshot.entities.find(entity => entity.definition.id === part.id)).toMatchObject({ hp: 1000, phase: 2 });
  });

  it('dispatches fixed candidates in order against each newly committed revision', () => {
    const seen: string[] = [];
    const d = testModifier('D', [
      { kind: 'hpChanged', run: () => { seen.push('D on original'); return []; } },
      { kind: 'modifierAdded', run: ({ modifier }) => { if (modifier?.id === 'D') seen.push('D on nested'); return []; } },
    ]);
    const battle = new BattleRuntime(scenario([
      testModifier('A', [{ kind: 'hpChanged', run: () => {
        seen.push('A');
        return [{ kind: 'removeModifier', id: 'B', reason: 'test' }, d];
      } }]),
      testModifier('B', [{ kind: 'hpChanged', run: () => { seen.push('B'); return []; } }]),
      testModifier('C', [{ kind: 'hpChanged', run: (event, view) => {
        expect(event.amount).toBe(-10);
        expect(view.revision).toBeGreaterThan(event.revision);
        expect(view.modifiers.map(({ id }) => id)).toEqual(['A', 'C', 'D']);
        seen.push('C');
        return [];
      } }]),
      { kind: 'loseHp', source: 'target', target: 'ally', amount: 10 },
    ]));
    expect(battle.advance().status).toBe('waiting');
    expect(seen).toEqual(['A', 'C', 'D on nested']);
  });

  it('rolls back a failed batch while retaining earlier revisions', () => {
    const battle = new BattleRuntime(scenario([
      { kind: 'points', amount: 1 },
      { kind: 'batch', effects: [{ kind: 'points', amount: -2 }, { kind: 'unsupported', reason: 'test blocker' }] },
    ]));
    expect(battle.advance()).toMatchObject({ status: 'blocked', diagnostic: 'test blocker', points: 4 });
    expect(battle.history().filter(({ kind, label }) => kind === 'event' && label === 'pointsSpent')).toHaveLength(0);
  });

  it('enforces declared enemy capacity at setup and rolls back an invalid spawn batch', () => {
    const starting = scenario([], [actor('target', 'enemy'), actor('other', 'enemy')]);
    expect(() => new BattleRuntime({ ...starting, enemyCapacity: 1 })).toThrow('Enemy formation capacity exceeded: 2 / 1');
    expect(() => new BattleRuntime({ ...starting, enemyCapacity: -1 })).toThrow('Invalid enemy formation capacity');

    const spawn = { kind: 'spawn', entity: actor('extra', 'enemy', { profile: 'target' }) } as const;
    const original = scenario([{ kind: 'batch', effects: [{ kind: 'points', amount: -1 }, spawn] }]);
    const battle = new BattleRuntime({ ...original, enemyCapacity: 1 });
    const snapshot = battle.advance();
    expect(snapshot).toMatchObject({ status: 'blocked', diagnostic: 'Enemy formation capacity exceeded: 2 / 1', points: 3 });
    expect(snapshot.entities.map(({ definition }) => definition.id)).toEqual(['ally', 'target']);
    expect(snapshot.queue.map(({ entity }) => entity)).not.toContain('extra');
    expect(battle.history().some(({ label, detail }) => label === 'entitySpawned' &&
      (detail as { target?: string }).target === 'extra')).toBe(false);
  });

  it('checks capacity after all effects in one transaction', () => {
    const definition = scenario([{ kind: 'batch', effects: [
      { kind: 'spawn', entity: actor('replacement', 'enemy', { profile: 'target' }) },
      { kind: 'loseHp', source: 'ally', target: 'target', amount: 1000 },
    ] }]);
    const snapshot = new BattleRuntime({ ...definition, enemyCapacity: 1 }).advance();
    expect(snapshot).toMatchObject({ status: 'waiting', enemyCapacity: 1 });
    expect(snapshot.queue.map(({ entity }) => entity)).toContain('replacement');
    expect(snapshot.queue.map(({ entity }) => entity)).not.toContain('target');
  });

  it('enforces the execution budget on nested rule steps', () => {
    const loop: Step = { kind: 'compute', run: () => [loop] };
    const battle = new BattleRuntime(scenario([{ kind: 'points', amount: 1 }, loop]), { budget: 12 });
    expect(battle.advance()).toMatchObject({ status: 'blocked', points: 4 });
    expect(battle.snapshot().diagnostic).toContain('预算');
  });

  it('keeps per-target hit decisions, break state and replay deterministic', () => {
    const definition = scenario([{ kind: 'attack', attack: {
      actor: 'ally', category: 'basic', label: 'Test', element: 'quantum', hits: [
        { targets: ['target', 'other'], scaling: { stat: 'atk', ratio: 0.5 }, toughness: 30 },
        { targets: ['target', 'other'], scaling: { stat: 'atk', ratio: 0.5 }, toughness: 30 },
      ],
    } }], ['target', 'other'].map((id) => actor(id, 'enemy', { toughness: 60, weaknesses: ['quantum'] })));
    const battle = new BattleRuntime(definition, { mode: 'observed' });
    const decisions: string[] = [];
    for (const selected of ['no', 'yes', 'yes', 'no']) {
      const waiting = battle.advance();
      expect(waiting.window?.kind).toBe('decision');
      decisions.push(waiting.window!.id);
      const before = battle.snapshot();
      expect(() => battle.submit(waiting.window!.id, 'invalid')).toThrow();
      expect(battle.snapshot()).toEqual(before);
      battle.submit(waiting.window!.id, selected);
    }
    expect(new Set(decisions).size).toBe(4);
    battle.advance();
    expect(battle.history().filter(({ kind, label }) => kind === 'damage' && label === '量子击破')).toHaveLength(2);
    const replay = battle.exportReplay();
    expect(BattleRuntime.replay(definition, replay).history()).toEqual(battle.history());
    expect(() => BattleRuntime.replay(definition, { ...replay, inputs: replay.inputs.slice(0, -1) })).toThrow();
  });

  it('ends an attack after its entangled shared-HP target enters Limbo', () => {
    const hit = (label: string, flat: number): Step => ({ kind: 'attack', attack: {
      actor: 'ally', category: 'basic', label, element: 'quantum', hits: [{ targets: ['proxy'], flat, crit: false }],
    } });
    const definition = scenario([
      { kind: 'modifier', modifier: {
        id: 'entangle', key: 'weakness-break:quantum', name: 'Entanglement', holder: 'proxy', source: 'ally', stacks: 1,
        breakEffect: { actor: 'ally', target: 'proxy', element: 'quantum', attack: 'previous', hit: 1, cause: 'previous',
          attackerLevel: 80, breakEffect: 0, maxToughness: 60 },
      } },
      hit('Nonlethal', 20),
      hit('Phase depletion', 10_000),
    ], [
      actor('pool', 'enemy', { phaseHp: [1000], occupiesFormation: false, natural: false }),
      actor('proxy', 'enemy', { hpOwner: 'pool', toughness: 60, natural: false }),
    ]);
    const battle = new BattleRuntime(definition);
    const after = battle.advance();
    expect(after.status).toBe('waiting');
    expect(after.entities.find(unit => unit.definition.id === 'proxy')).toMatchObject({
      hp: 1000, phase: 2, lifecycle: 'alive',
    });
    expect(after.modifiers).toHaveLength(0);
    const history = battle.history();
    expect(history.filter(entry => entry.label === 'modifierChanged')).toHaveLength(1);
    const depleted = history.findIndex(entry => entry.label === 'phaseDepleted');
    const ended = history.findIndex((entry, index) => index > depleted && entry.label === 'attackEnded');
    const restored = history.findIndex(entry => entry.kind === 'phaseStarted');
    expect(depleted).toBeGreaterThan(-1);
    expect(ended).toBeGreaterThan(depleted);
    expect(restored).toBeGreaterThan(ended);
    expect(BattleRuntime.replay(definition, battle.exportReplay()).history()).toEqual(history);

    const legacy = new BattleRuntime({ ...definition, legacyInactiveEntanglementRefresh: true });
    expect(legacy.advance()).toMatchObject({ status: 'blocked', diagnostic: 'Inactive modifier holder proxy' });
  });

  it('clears a summoner and its child before later target selection', () => {
    const battle = new BattleRuntime(scenario([
      { kind: 'spawn', entity: actor('child', 'enemy', { profile: 'target', summoner: 'target' }) },
      { kind: 'loseHp', source: 'ally', target: 'target', amount: 1000 },
    ]));
    expect(battle.advance().status).toBe('waveCleared');
    expect(battle.snapshot().entities.filter(({ definition, hp }) => definition.team === 'enemy' && hp > 0)).toEqual([]);
    expect(battle.history()).toContainEqual(expect.objectContaining({
      label: 'entityDied', detail: expect.objectContaining({ target: 'child', reason: 'summonerDied' }),
    }));
  });

  it('settles the natural turn before a zero-AV successor reads speed', () => {
    const original = scenario([{ kind: 'modifier', modifier: {
      id: 'speed', key: 'speed', name: 'Speed', holder: 'target', source: 'ally',
      lifetime: { entity: 'ally', turns: 1 },
      resolved: [{
        id: 'speed:contribution', target: { entity: 'target', stat: 'spd' },
        source: { effectId: 'speed', instanceId: 'speed', entity: 'ally' },
        layer: 'convertible', operation: 'add', value: 25,
      }],
    } }]);
    const battle = new BattleRuntime({
      ...original, entities: original.entities.map((entity) => ({ ...entity, initialAgRatio: 0 })),
    });
    const allyInput = battle.advance().window!;
    expect(allyInput.actor).toBe('ally');
    battle.submit(allyInput.id, 'wait');
    const enemy = battle.advance();
    expect(enemy).toMatchObject({ av: 0, active: 'target', modifiers: [] });
    expect(battle.inspect('target').find(({ effective }) => effective.ref.stat === 'spd')?.effective.value).toBe(80);
    expect(battle.history().filter(({ kind }) => kind === 'turnStarted').map(({ detail }) => detail)).toEqual([{ delta: 0 }, { delta: 0 }]);
  });

  it('leaves ultimate energy untouched until a fresh legal target is submitted', () => {
    const original = scenario([]);
    const battle = new BattleRuntime({
      ...original,
      entities: [actor('ally', 'ally', { initialEnergy: 100 }), ...original.entities.slice(1)],
      profiles: [{
        id: 'ally',
        skills: [...original.profiles[0]!.skills, {
          id: 'ultimate', name: 'Ultimate', category: 'ultimate', energyCost: 100,
          targets: () => [{ id: 'target', label: 'Target' }], plan: () => [],
        }],
      }, original.profiles[1]!],
    });
    const oldWindow = battle.advance().window!;
    battle.queueUltimate('ally', 'ultimate', battle.snapshot().window?.id);
    expect(battle.snapshot().entities[0]?.energy).toBe(100);
    const target = battle.advance().window!;
    expect(target.kind).toBe('target');
    expect(target).toMatchObject({ origin: 'ultimateTarget', ultimate: 'queue' });
    expect(() => battle.submit(oldWindow.id, 'wait')).toThrow();
    expect(() => battle.queueUltimate('ally', 'ultimate', battle.snapshot().window?.id)).toThrow();
    expect(battle.snapshot().entities[0]?.energy).toBe(100);
    battle.submit(target.id, 'target');
    expect(battle.advance().entities[0]?.energy).toBe(0);
  });

  it('reopens a natural target window with current options after its own actor inserts an ultimate', () => {
    const original = scenario([], [actor('target', 'enemy'), actor('other', 'enemy')]);
    const definition: BattleDefinition = {
      ...original,
      entities: [actor('ally', 'ally', { initialEnergy: 100 }), ...original.entities.slice(1)],
      profiles: [{ id: 'ally', skills: [
        { id: 'basic', name: 'Basic', category: 'basic', targets: (view) => view.entities
          .filter(({ definition, hp }) => definition.team === 'enemy' && hp > 0)
          .map(({ definition }) => ({ id: definition.id, label: definition.name })), plan: () => [] },
        { id: 'ultimate', name: 'Ultimate', category: 'ultimate', energyCost: 100,
          plan: () => [{ kind: 'loseHp', source: 'ally', target: 'target', amount: 1000 }] },
      ] }, ...original.profiles.slice(1)],
    };
    const battle = new BattleRuntime(definition);
    const select = battle.advance().window!;
    battle.submit(select.id, 'basic');
    const old = battle.advance().window!;
    battle.queueUltimate('ally', 'ultimate', battle.snapshot().window?.id);
    const next = battle.advance().window!;
    expect(next).toMatchObject({ origin: 'ordinaryTarget', context: old.context, options: [{ id: 'other' }] });
    expect(() => battle.submit(old.id, 'other')).toThrow();
    expect(() => battle.submit(next.id, 'target')).toThrow();
    expect(battle.history().filter(({ kind }) => kind === 'turnStarted')).toHaveLength(1);
  });

  it('interrupts an enemy natural selection and resumes its same turn before it can act', () => {
    const original = scenario([], [actor('target', 'enemy', { initialAgRatio: 0 })]);
    const battle = new BattleRuntime({
      ...original,
      entities: [actor('ally', 'ally', { initialEnergy: 100 }), ...original.entities.slice(1)],
      profiles: [{ id: 'ally', skills: [{ id: 'ultimate', name: 'Ultimate', category: 'ultimate', energyCost: 100,
        plan: () => [] }] }, ...original.profiles.slice(1)],
    });
    const old = battle.advance().window!;
    expect(old).toMatchObject({ kind: 'enemy', origin: 'naturalSkill', ultimate: 'interrupt' });
    battle.queueUltimate('ally', 'ultimate', battle.snapshot().window?.id);
    const next = battle.advance().window!;
    expect(next).toMatchObject({ kind: 'enemy', context: old.context });
    expect(next.id).not.toBe(old.id);
    expect(battle.history().filter(({ kind }) => kind === 'turnStarted')).toHaveLength(1);
  });

  it('queues an ultimate at an observed hit without interrupting the attack', () => {
    const original = scenario([{ kind: 'attack', attack: {
      actor: 'ally', category: 'basic', label: 'Multi-hit', element: 'quantum',
      hits: [{ targets: ['target'], flat: 25 }, { targets: ['target'], flat: 25 }],
    } }]);
    const battle = new BattleRuntime({
      ...original,
      entities: [actor('ally', 'ally', { initialEnergy: 100 }), ...original.entities.slice(1)],
      profiles: [{ id: 'ally', skills: [...original.profiles[0]!.skills,
        { id: 'ultimate', name: 'Ultimate', category: 'ultimate', energyCost: 100, plan: () => [] }] },
      ...original.profiles.slice(1)],
    }, { mode: 'observed' });
    const first = battle.advance().window!;
    expect(first).toMatchObject({ origin: 'observation', ultimate: 'queue' });
    battle.queueUltimate('ally', 'ultimate', battle.snapshot().window?.id);
    expect(battle.advance().window).toEqual(first);
    battle.submit(first.id, 'no');
    const second = battle.advance().window!;
    expect(battle.history().some(({ kind }) => kind === 'requestStarted')).toBe(false);
    battle.submit(second.id, 'no');
    battle.advance();
    const order = battle.history().filter(({ kind }) => kind === 'damage' || kind === 'requestStarted');
    expect(order.map(({ kind }) => kind)).toEqual(['damage', 'damage', 'requestStarted']);
  });
});

describe('wave settlement', () => {
  const reward: Step = { kind: 'enqueue', request: { actor: 'ally', label: 'reward', kind: 'ability',
    phase: 'waveEnd', steps: [{ kind: 'energy', entity: 'ally', amount: 2 }] } };
  const nextWaves = [{ entities: [actor('next', 'enemy', { profile: 'target' })] }];
  const kill: Step = { kind: 'fixedDamage', source: 'ally', target: 'target', amount: 1000 };

  it.each([true, false])('drains waveEnd after a system action with next wave %s', next => {
    const definition = { ...scenario([reward, kill]), ...(next ? { nextWaves } : {}) };
    const battle = new BattleRuntime(definition);
    const state = battle.advance();
    expect(state.status).toBe(next ? 'waiting' : 'waveCleared');
    expect(state.entities[0]!.energy).toBe(12);
    expect(state.requests).toEqual([]);
    expect(battle.history().filter(e => e.label === 'waveClearing')).toHaveLength(1);
    expect(BattleRuntime.replay(definition, battle.exportReplay()).snapshot()).toEqual(state);
  });

  it.each(['basic', 'skill', 'followUp', 'additional'] as const)('settles %s before wave change', kind => {
    const strike: Step = { kind: 'attack', attack: { actor: 'ally', label: kind, element: 'ice',
      category: kind === 'additional' ? 'extra' : kind,
      ...(kind === 'additional' ? { damageKind: 'additional' as const } : {}),
      hits: [1, 2].map(() => ({ targets: ['target'], flat: 1000000, crit: false })) } };
    const base = scenario([reward, { kind: 'enqueue', request: { actor: 'ally', kind: 'followUp',
      phase: 'waveEnd', label: 'invalid', eligible: () => false, steps: [{ kind: 'energy', entity: 'ally', amount: 30 }] } }]);
    const action: Step = kind === 'followUp' ? { kind: 'enqueue', request: {
      actor: 'ally', kind: 'followUp', label: 'follow', steps: [strike] } } : strike;
    const battle = new BattleRuntime({ ...base, nextWaves, profiles: [
      { id: 'ally', skills: [{ id: 'move', category: kind === 'skill' ? 'skill' : 'basic', name: 'move', plan: () => [action] }] },
      base.profiles[1]!,
    ] });
    battle.submit(battle.advance().window!.id, 'move');
    const state = battle.advance();
    expect(state.wave, state.diagnostic).toBe(2);
    expect(state.entities[0]!.energy).toBe(12);
    expect(state.requests).toEqual([]);
    const events = battle.history();
    expect(events.filter(e => e.label === 'waveClearing')).toHaveLength(1);
    expect(events.find(e => e.kind === 'requestCancelled' && e.label === 'invalid')).toBeDefined();
    const gains = events.filter(e => e.label === 'energyChanged');
    expect(gains.map(e => e.detail)).toMatchObject([{ amount: 10, gain: { origin: 'defeat' } }, { amount: 2 }]);
    const boundary = kind === 'additional' ? 'actionCompleted' : 'attackEnded';
    expect(gains[0]!.sequence).toBeLessThan(events.find(e => e.label === boundary)!.sequence);
    const rewardAt = gains[1]!.sequence;
    expect(events.find(e => e.label === 'actionCompleted')!.sequence).toBeLessThan(rewardAt);
    expect(rewardAt).toBeLessThan(events.find(e => e.kind === 'turnEnded')!.sequence);
  });
});

it('isolates shared opening, computed and listener effects from historical reads and other runtimes', () => {
  const values = { n: 1 };
  const amount = { kind: 'energy' as const, entity: 'ally', amount: 3 };
  const grant = (id: string): Effect => ({ kind: 'modifier', modifier: {
    id, key: id, name: id, source: 'ally', holder: 'ally', values,
  } });
  const definition = scenario([
    grant('opening'), { kind: 'compute', run: () => [grant('computed'), amount] },
    testModifier('trigger', [{ kind: 'hpChanged', run: () => [grant('listener')] }]),
    { kind: 'loseHp', source: 'ally', target: 'ally', amount: 1 },
  ]);
  const left = new BattleRuntime(definition);
  const right = new BattleRuntime(definition);
  const snapshot = left.advance();
  expect(snapshot.status, snapshot.diagnostic).toBe('waiting');
  expect(right.advance()).toEqual(snapshot);
  const id = left.inspectionCheckpoints().at(-1)!.id;
  const before = left.checkpoint(id)!;
  const trace = left.history();
  const inspection = left.inspectEntity('ally', id);
  expect(snapshot.modifiers.filter(m => m.values?.n === 1)).toHaveLength(3);
  values.n = 9;
  amount.amount = 99;
  expect(left.checkpoint(id)).toEqual(before);
  expect(left.history()).toEqual(trace);
  expect(left.inspectEntity('ally', id)).toEqual(inspection);
  expect(right.snapshot()).toEqual(snapshot);
  left.submit(snapshot.window!.id, 'wait');
  left.advance();
  expect(left.checkpoint(id)).toEqual(before);
  expect(right.snapshot()).toEqual(snapshot);
});

it.each(['mode', 'seed', 'budget'] as const)('requires explicit %s on persisted replays', field => {
  const definition = scenario([]);
  const battle = new BattleRuntime(definition);
  battle.advance();
  const replay = battle.exportReplay();
  expect(replay).toMatchObject({ mode: 'seeded', seed: 1, budget: 100_000 });
  expect(BattleRuntime.replay(definition, replay).snapshot()).toEqual(battle.snapshot());
  const incomplete = { ...replay };
  Reflect.deleteProperty(incomplete, field);
  expect(() => BattleRuntime.replay(definition, incomplete)).toThrow();
  expect(() => BattleRuntime.replay(definition, Object.assign(incomplete, { [field]: null }))).toThrow();
});

it('binds replay identity before the first action, including future waves, without display metadata', () => {
  const base = scenario([]);
  const replay = new BattleRuntime(base).exportReplay();
  const [ally, enemy] = base.entities;
  for (const change of [
    { points: 2 }, { pointLimit: 6 }, { worldLevel: 4 }, { enemySteering: true },
    { entities: [{ ...ally!, slot: 2 }, enemy!] },
    { entities: [{ ...ally!, initialEnergy: 15 }, enemy!] },
    { entities: [ally!, { ...enemy!, level: 70 }] },
    { opening: [{ kind: 'loseHp' as const, source: 'ally', target: 'ally', amount: 1 }] },
    { nextWaves: [{ entities: [{ ...enemy!, id: 'second' }] }] },
  ]) {
    expect(() => BattleRuntime.replay({ ...base, ...change }, replay)).toThrow(/版本/);
  }
  const display = { ...base, entities: [{ ...ally!, name: '显示' }, enemy!], tolerance: 123, observations: [] };
  expect(BattleRuntime.replay(display, replay).exportReplay()).toEqual(replay);
});

it('retains numeric modifier parameters even when named like presentation fields', () => {
  expect(inputFingerprint({ id: 123, name: 'display', params: [1] })).toBe(inputFingerprint({ id: 123, params: [1] }));
  const make = (label: number) => scenario([{ kind: 'modifier', modifier: {
    id: 'values', key: 'values', name: 'values', source: 'ally', holder: 'ally', values: { label },
  } }]);
  const battle = new BattleRuntime(make(1));
  expect(battle.advance().modifiers[0]!.values?.label).toBe(1);
  expect(() => BattleRuntime.replay(make(2), battle.exportReplay())).toThrow(/版本/);
});

it('rejects ambiguous identities and invalid energy before any action', () => {
  const base = scenario([]);
  const p = base.profiles[0]!;
  const skill = p.skills[0]!;
  for (const value of [-1, Infinity, NaN]) {
    expect(() => new BattleRuntime({ ...base, profiles: [{ ...p, skills: [{ ...skill, energyCost: value }] }] }))
      .toThrow(/energy cost/);
    expect(() => new BattleRuntime({ ...base, entities: [actor('ally', 'ally', { energyMax: value })] }))
      .toThrow(/energy maximum/);
  }
  expect(() => new BattleRuntime({ ...base, profiles: [{ ...p, skills: [skill, { ...skill, category: 'ultimate' }] }] }))
    .toThrow(/duplicate skill/);
});

it.each(['seeded', 'observed'] as const)('rejects ambiguous random candidates before selection in %s mode', mode => {
  for (const ids of [['duplicate', 'duplicate'], ['']]) {
    const battle = new BattleRuntime(scenario([{ kind: 'choose', input: 'random', label: 'invalid',
      options: () => ids.map(id => ({ id, label: id })), select: () => [{ kind: 'points', amount: 1 }],
    }]), { mode });
    expect(battle.advance()).toMatchObject({ status: 'blocked', points: 3 });
    expect(battle.history().some(e => e.kind === 'decision')).toBe(false);
  }
});
