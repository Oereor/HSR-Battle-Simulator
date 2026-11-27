import { describe, expect, it } from 'vitest';
import { BattleEngine } from '../src/index.js';
import type { ActionInput, BattleConfig, BattleEvent, EventType } from '../src/model.js';
import { chooseSyntheticAction, runSyntheticBattle, syntheticBattle } from '../src/synthetic.js';

type Event<T extends EventType> = Extract<BattleEvent, { readonly type: T }>;

function findEvent<T extends EventType>(
  trace: readonly BattleEvent[],
  type: T,
  predicate: (event: Event<T>) => boolean = () => true,
): Event<T> {
  const result = trace.find((event): event is Event<T> => event.type === type && predicate(event as Event<T>));
  if (result === undefined) throw new Error(`Missing ${type} event`);
  return result;
}

describe('synthetic relay battle', () => {
  it('runs a complete battle with separate turns, attacks, callbacks and phase cleanup', () => {
    const { result, state, trace } = runSyntheticBattle({ seed: 41 });
    expect(result).toEqual({ kind: 'finished', outcome: 'allies' });
    expect(state).toMatchObject({
      phase: 'core', outcome: 'allies', pendingRequests: [],
      teamBP: { allies: { value: 2, max: 5 } },
    });
    expect(state.entities.map(entity => [entity.definitionId, entity.kind, entity.alive])).toEqual([
      ['navigator', 'avatar', true],
      ['ceramic-shell', 'monster', false],
      ['mobile-relay', 'servant', true],
      ['ceramic-core', 'monster', false],
    ]);
    expect(state.entities[0]).toMatchObject({
      energy: { value: 6 }, special: { charge: { value: 3 } }, entityBP: { value: 2 },
    });
    expect(state.entities[2]).toMatchObject({ summoner: 'e1' });
    expect(state.modifiers.map(modifier => [modifier.definitionId, modifier.variables])).toEqual([
      ['break-witness', {}], ['pressure-dial', { triggered: true }],
    ]);

    const basic = findEvent(trace, 'attackStarted', event => event.skillId === 'double-tap');
    expect(basic).toMatchObject({ actor: 'e1', data: { hits: 2 } });
    expect(basic.attackId).toBeDefined();
    expect(trace
      .filter((event): event is Event<'hitEnded'> => event.type === 'hitEnded' && event.attackId === basic.attackId)
      .map(({ hitId, actionId, executionId, data }) => [hitId, actionId, executionId, data.index]))
      .toEqual([
        [expect.any(String), basic.actionId, basic.executionId, 0],
        [expect.any(String), basic.actionId, basic.executionId, 1],
      ]);
    const breakEvent = findEvent(trace, 'broken');
    expect(breakEvent).toMatchObject({ actor: 'e1', target: 'e2', actionId: basic.actionId });
    const triggered = findEvent(trace, 'abilityStarted', event => event.abilityId === 'record-break');
    const witness = state.modifiers.find(modifier => modifier.definitionId === 'break-witness');
    expect(triggered).toMatchObject({ causeId: breakEvent.id, modifierId: witness?.id, actionId: basic.actionId });
    expect(triggered.executionId).not.toBe(basic.executionId);
    const entityPoints = trace
      .filter((event): event is Event<'resourceChanged'> =>
        event.type === 'resourceChanged' && event.data.resource.kind === 'entityBP');
    expect(entityPoints.map(event => event.data.value)).toEqual([1, 2]);
    expect(entityPoints[1]?.causeId).toBe(entityPoints[0]?.id);

    expect(trace.filter(event => event.type === 'attackStarted' && event.skillId === 'rig-relay')).toEqual([]);
    const paid = trace
      .filter((event): event is Event<'resourceChanged'> =>
        event.type === 'resourceChanged' && event.data.reason === 'payment');
    expect(paid.map(({ skillId, data }) => [skillId, data.resource, data.delta])).toEqual([
      ['rig-relay', { kind: 'special', key: 'charge' }, -3],
      ['resonant-pulse', { kind: 'energy' }, -6],
    ]);
    const relaySpawned = findEvent(trace, 'entitySpawned', event => event.data.definitionId === 'mobile-relay');
    expect(trace.indexOf(paid[0]!)).toBeLessThan(trace.indexOf(relaySpawned));
    const heal = findEvent(trace, 'healed', event => event.abilityId === 'relay-shield');
    expect(heal).toMatchObject({ target: 'e1', data: { amount: 2 } });
    const shield = findEvent(trace, 'shieldChanged', event => event.abilityId === 'relay-shield');
    expect(shield.data.value).toBeGreaterThanOrEqual(3);
    expect(shield.data.value).toBeLessThan(4);
    const enemyCoreHit = findEvent(trace, 'damage', event => event.actor === 'e4');
    expect(enemyCoreHit.data.absorbed).toBeCloseTo(shield.data.value);
    expect(enemyCoreHit.data.amount).toBeCloseTo(6 - shield.data.value);

    const queued = trace.filter(event => event.type === 'requestQueued');
    const started = trace.filter(event => event.type === 'requestStarted');
    expect(queued.map(event => event.data.kind)).toEqual(['insertAction', 'insertAbility', 'insertAction']);
    expect(started.map(event => event.requestId)).toEqual([queued[1]?.requestId, queued[0]?.requestId]);
    expect(started.map(event => event.time)).toEqual([1, 1]);
    const cancelled = findEvent(trace, 'requestCancelled');
    expect(cancelled.requestId).toBe(queued[2]?.requestId);
    expect(cancelled.data.reason).toBe('activation');
    const ticketRemoved = findEvent(trace, 'modifierRemoved', event => event.data.definitionId === 'reserve-ticket');
    expect(ticketRemoved.causeId).toBe(cancelled.id);

    const shellDeath = findEvent(trace, 'entityDied', event => event.target === 'e2');
    const phase = findEvent(trace, 'phaseChanged');
    expect(phase).toMatchObject({ causeId: shellDeath.id, data: { from: 'shell', to: 'core' } });
    const coreSpawn = findEvent(trace, 'entitySpawned', event => event.data.definitionId === 'ceramic-core');
    expect(trace.indexOf(coreSpawn)).toBeLessThan(trace.indexOf(cancelled));

    const advance = findEvent(trace, 'actionAdvanced');
    expect(advance).toMatchObject({ target: 'e3', time: 1 });
    expect(advance.data.delta).toBeLessThan(0);
    const relayTurn = findEvent(trace, 'turnStarted', event => event.actor === 'e3');
    expect(relayTurn.data.kind).toBe('natural');
    expect(relayTurn.time).toBeGreaterThan(advance.time);
    expect(relayTurn.time).toBeLessThan(1.5);
    const buffApplied = findEvent(trace, 'modifierAdded', event => event.data.definitionId === 'calibrated');
    const buffExpired = findEvent(trace, 'modifierRemoved', event => event.data.definitionId === 'calibrated');
    const relayHit = findEvent(trace, 'damage', event => event.actor === 'e3');
    expect(relayHit).toMatchObject({ target: 'e4', data: { amount: 42 } });
    expect(buffExpired).toMatchObject({ modifierId: buffApplied.modifierId, data: { reason: 'expired' } });
    expect(trace.indexOf(relayHit)).toBeLessThan(trace.indexOf(buffExpired));

    const seen = new Set<string>();
    for (const event of trace) {
      expect(seen.has(event.id)).toBe(false);
      if (event.causeId !== undefined) expect(seen.has(event.causeId)).toBe(true);
      seen.add(event.id);
    }
  });

  it('uses team BP only when the special-resource alternative cannot pay', () => {
    const config = {
      ...syntheticBattle,
      entities: syntheticBattle.entities.map(entity => entity.id === 'navigator'
        ? { ...entity, special: { charge: { value: 0, max: 2 } } }
        : entity),
    };
    const engine = new BattleEngine(config, { seed: 41 });
    expect(engine.run(chooseSyntheticAction)).toEqual({ kind: 'finished', outcome: 'allies' });
    const payments = engine.trace().filter(event =>
      event.type === 'resourceChanged' && event.data.reason === 'payment' && event.skillId === 'rig-relay',
    );
    expect(payments.map(event => event.data)).toEqual([
      {
        resource: { kind: 'teamBP' }, team: 'allies', delta: -1, value: 0, reason: 'payment',
        before: 1, requested: -1, max: 5, previousMax: 5, poolKey: JSON.stringify(['teamBP', 'allies']),
      },
    ]);
    expect(engine.snapshot().entities[0]?.special.charge).toEqual({ value: 2, max: 2 });
    expect(engine.snapshot().teamBP.allies.value).toBe(1);
  });

  it('prevents a skill from using the energy it would generate during its own execution', () => {
    const config = {
      ...syntheticBattle,
      skills: syntheticBattle.skills.map(skill => skill.id === 'double-tap'
        ? { ...skill, costs: [[{ resource: { kind: 'energy' } as const, amount: 6 }]] }
        : skill),
    };
    const engine = new BattleEngine(config);
    const request = engine.request({ kind: 'insertAbility', actor: 'e1', skill: 'double-tap', targets: ['e2'] });
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e1' });
    expect(findEvent(engine.trace(), 'requestCancelled').requestId).toBe(request);
    expect(engine.trace().some(event => event.type === 'resourceChanged' || event.type === 'skillStarted')).toBe(false);
    expect(engine.snapshot().entities[0]?.energy?.value).toBe(0);
    expect(engine.snapshot().entities[1]?.health?.hp).toBe(50);
  });

  it('replays byte-identically from the same seed and isolates observation from the result', () => {
    const inputs: { readonly actor: string; readonly input: ActionInput }[] = [];
    const originalEngine = new BattleEngine(syntheticBattle, { seed: 41 });
    const originalResult = originalEngine.run((state, actor) => {
      const input = chooseSyntheticAction(state, actor);
      inputs.push({ actor, input });
      return input;
    });
    const first = { result: originalResult, state: originalEngine.snapshot(), trace: originalEngine.trace() };
    const observed: BattleEvent[] = [];
    const replayEngine = new BattleEngine(syntheticBattle, {
      seed: 41,
      observer: event => {
        observed.push(structuredClone(event));
        if (event.type === 'damage') Reflect.set(event.data, 'amount', 999);
      },
    });
    let cursor = 0;
    const replayResult = replayEngine.run((_state, actor) => {
      const command = inputs[cursor++];
      if (command === undefined) throw new Error(`Unexpected replay input for ${actor}`);
      expect(actor).toBe(command.actor);
      return command.input;
    });
    expect(cursor).toBe(inputs.length);
    const replay = { result: replayResult, state: replayEngine.snapshot(), trace: replayEngine.trace() };
    expect(JSON.stringify(replay)).toBe(JSON.stringify(first));
    expect(observed).toEqual(first.trace);
    const silent = runSyntheticBattle({ seed: 41, trace: false });
    expect(silent).toEqual({ result: first.result, state: first.state, trace: [] });
    const different = runSyntheticBattle({ seed: 42 });
    const getShield = (trace: readonly BattleEvent[]) =>
      findEvent(trace, 'shieldChanged', event => event.abilityId === 'relay-shield').data.value;
    expect(getShield(different.trace)).not.toBe(getShield(first.trace));
    expect(different.result).toEqual(first.result);
  });

  it('keeps an ultimate restricted until every modifier source is cleared', () => {
    const config: BattleConfig = {
      initial: ['anchor', 'anchor', 'pilot', 'decoy'],
      entities: [
        { id: 'anchor', kind: 'avatar', team: 'allies', hp: 10 },
        { id: 'pilot', kind: 'avatar', team: 'allies', hp: 10, skills: ['brace'] },
        { id: 'decoy', kind: 'monster', team: 'enemies', hp: 10 },
      ],
      abilities: [
        { id: 'fasten', tasks: [{ type: 'addModifier', target: { kind: 'selected' }, modifier: 'tether' }] },
        {
          id: 'release',
          tasks: [{ type: 'removeModifier', target: { kind: 'selected' }, modifier: 'tether', onlyFromActor: true }],
        },
        {
          id: 'brace',
          tasks: [{ type: 'shield', target: { kind: 'self' }, amount: { kind: 'literal', value: 1 } }],
        },
      ],
      modifiers: [{ id: 'tether', stacking: 'refresh', flags: ['noUltimate'] }],
      skills: [{ id: 'brace', ability: 'brace', kind: 'ultimate' }],
    };
    const engine = new BattleEngine(config);
    function issue(actor: string, ability: string) {
      engine.request({ kind: 'insertAbility', actor, ability, targets: ['e3'] });
      expect(engine.run()).toEqual({ kind: 'stalled' });
    }
    issue('e1', 'fasten');
    issue('e2', 'fasten');
    const restraints = engine.snapshot().modifiers;
    expect(restraints).toMatchObject([{ owner: 'e3', source: 'e1' }, { owner: 'e3', source: 'e2' }]);
    expect(restraints[0]?.id).not.toBe(restraints[1]?.id);
    expect(restraints[0]?.sourceExecutionId).toBeDefined();
    expect(restraints[1]?.sourceExecutionId).toBeDefined();

    issue('e1', 'release');
    expect(engine.snapshot().modifiers.map(modifier => modifier.id)).toEqual([restraints[1]?.id]);
    const blocked = engine.request({ kind: 'insertAbility', actor: 'e3', skill: 'brace' });
    expect(engine.run()).toEqual({ kind: 'stalled' });
    expect(findEvent(engine.trace(), 'requestCancelled').requestId).toBe(blocked);
    expect(engine.snapshot().entities[2]?.health?.shield).toBe(0);

    issue('e2', 'release');
    const allowed = engine.request({ kind: 'insertAbility', actor: 'e3', skill: 'brace' });
    expect(engine.run()).toEqual({ kind: 'stalled' });
    expect(findEvent(engine.trace(), 'requestCompleted', event => event.requestId === allowed)).toBeDefined();
    expect(engine.snapshot().modifiers).toEqual([]);
    expect(engine.snapshot().entities[2]?.health?.shield).toBe(1);
  });
});
