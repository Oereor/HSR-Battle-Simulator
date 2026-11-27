import { describe, expect, it } from 'vitest';
import {
  BattleEngine,
  type AbilityDefinition, type BattleConfig, type BattleEvent, type EventType, type Expression,
  type ModifierDefinition, type Resource, type Scalar, type Scope, type Target, type Task,
} from '../src/index.js';

const self = { kind: 'self' } as const;
const selected = { kind: 'selected' } as const;
const eventActor = { kind: 'eventActor' } as const;
const individual = (id: string): Target => ({ kind: 'entity', id });
const energy = { kind: 'energy' } as const;
const teamBP = { kind: 'teamBP' } as const;
const literal = (value: Scalar): Expression => ({ kind: 'literal', value });
const read = (scope: Scope, name: string): Expression => ({ kind: 'var', scope, name });
const plus = (left: Expression, right: Expression): Expression => ({ kind: 'binary', op: '+', left, right });
const change = (resource: Resource, delta: Expression, target: Target = self): Task =>
  ({ type: 'resource', target, resource, delta });
const apply = (modifier: string, target: Target = selected): Task => ({ type: 'addModifier', modifier, target });
const empty: AbilityDefinition = { id: 'pass', tasks: [] };
const guide = { id: 'guide', kind: 'avatar', team: 'allies', hp: 30 } as const;
const rival = { id: 'rival', kind: 'monster', team: 'enemies', hp: 30 } as const;
const turn = { gauge: 10, initial: 0 } as const;
const speed = { speed: 10 } as const;

function fixture(config: Partial<BattleConfig> = {}): BattleConfig {
  return {
    phase: 'ready',
    initial: ['guide', 'rival'],
    entities: [guide, rival],
    abilities: [empty],
    teamBP: { allies: { value: 0, max: 100 } },
    ...config,
  };
}

function events<K extends EventType>(engine: BattleEngine, type: K): Extract<BattleEvent, { type: K }>[] {
  return engine.trace().filter((event): event is Extract<BattleEvent, { type: K }> => event.type === type);
}

function raw(engine: BattleEngine, actor: string, ability: string, targets: readonly string[] = []): string {
  return engine.request({ kind: 'insertAbility', actor, ability, targets });
}

describe('independent expansion acceptance', () => {
  it('keeps separately sourced restrictions and applies owner/end and source/start timers together', () => {
    const config = fixture({
      initial: ['guide', 'guide', 'courier', 'rival'],
      entities: [
        { ...guide, skills: ['wait'] },
        { id: 'courier', kind: 'avatar', team: 'allies', hp: 30, stats: speed, action: turn,
          skills: ['wait', 'signal'], energy: { value: 0, max: 20 } },
        rival,
      ],
      skills: [
        { id: 'wait', kind: 'basic', ability: 'pass' },
        { id: 'signal', kind: 'ultimate', ability: 'signal' },
      ],
      abilities: [
        empty,
        { id: 'lay', tasks: [apply('seal')] },
        { id: 'clock', tasks: [apply('permit')] },
        { id: 'withdraw', tasks: [
          { type: 'removeModifier', target: selected, modifier: 'seal', onlyFromActor: true, dispel: true },
        ] },
        { id: 'signal', tasks: [change(energy, literal(4))] },
      ],
      modifiers: [
        { id: 'seal', stacking: 'refresh', duration: 2, flags: ['noUltimate'],
          timing: { event: 'turnEnded', subject: 'owner', turn: 'natural', skill: 'nonUltimate' },
          onCreate: [{ type: 'addModifier', target: self, modifier: 'tether', ownedByModifier: true }],
          onDestroy: [change(energy, literal(2))],
        },
        { id: 'tether', categories: ['child'], onDestroy: [change(energy, literal(1))] },
        { id: 'permit', duration: 1, timing: { event: 'turnStarted', subject: 'source', turn: 'insertAction' } },
      ],
    });
    const engine = new BattleEngine(config);
    raw(engine, 'e1', 'lay', ['e3']);
    raw(engine, 'e2', 'lay', ['e3']);
    raw(engine, 'e1', 'clock', ['e3']);
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e3' });
    const coats = engine.snapshot().modifiers.filter(m => m.definitionId === 'seal');
    expect(coats.map(m => [m.owner, m.source, m.remaining])).toEqual([['e3', 'e1', 2], ['e3', 'e2', 2]]);
    expect(engine.snapshot().modifiers.filter(m => m.definitionId === 'tether').map(m => m.parentId))
      .toEqual(coats.map(m => m.id));

    raw(engine, 'e1', 'withdraw', ['e3']);
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e3' });
    const afterDispel = engine.snapshot();
    expect(afterDispel.modifiers.filter(m => m.definitionId === 'seal')).toMatchObject([{ id: coats[1]?.id }]);
    expect(afterDispel.modifiers.filter(m => m.definitionId === 'tether').map(m => m.parentId)).toEqual([coats[1]?.id]);
    expect(afterDispel.entities[2]?.energy?.value).toBe(3);
    expect(events(engine, 'modifierRemoved').map(e => [e.data.definitionId, e.data.reason]))
      .toEqual([['seal', 'dispelled'], ['tether', 'parentRemoved']]);

    const restricted = engine.request({ kind: 'insertAbility', actor: 'e3', skill: 'signal' });
    engine.request({ kind: 'insertAction', actor: 'e2', skill: 'wait' });
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e3' });
    expect(events(engine, 'requestCancelled').find(e => e.requestId === restricted)?.data.reason).toMatch(/restricted/);
    expect(engine.snapshot().modifiers.find(m => m.definitionId === 'permit')?.remaining).toBe(1);
    engine.request({ kind: 'insertAction', actor: 'e1', skill: 'wait' });
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e3' });
    expect(engine.snapshot().modifiers.find(m => m.definitionId === 'permit')).toBeUndefined();
    expect(engine.snapshot().modifiers.find(m => m.definitionId === 'seal')?.remaining).toBe(2);

    engine.submit({ skill: 'wait' });
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e3' });
    expect(engine.snapshot().modifiers.find(m => m.definitionId === 'seal')?.remaining).toBe(1);
    engine.submit({ skill: 'wait' });
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e3' });
    expect(engine.snapshot().modifiers).toEqual([]);
    expect(engine.snapshot().entities[2]?.energy?.value).toBe(6);
    const unrestricted = engine.request({ kind: 'insertAbility', actor: 'e3', skill: 'signal' });
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e3' });
    expect(events(engine, 'requestCompleted').find(e => e.requestId === unrestricted)?.data.status).toBe('completed');
    expect(engine.snapshot().entities[2]?.energy?.value).toBe(10);
    expect(events(engine, 'modifierRemoved').filter(e => e.modifierId === coats[1]?.id)).toHaveLength(1);
  });

  it('isolates ability parameters, locals and callback scopes while consuming event payload', () => {
    const reader: ModifierDefinition = {
      id: 'reception',
      variables: { token: 4 },
      callbacks: [{
        event: 'damage',
        variables: { token: 1 },
        when: { kind: 'event', ids: { abilityId: 'relay' } },
        tasks: [
          { type: 'set', scope: 'callback', name: 'token', value: plus(read('callback', 'token'), literal(1)) },
          change(teamBP, plus({ kind: 'eventValue', event: 'damage', field: 'amount' },
            plus(read('callback', 'token'), read('modifier', 'token')))),
        ],
      }],
    };
    const config = fixture({
      initial: ['guide', 'station', 'rival'],
      entities: [guide, { id: 'station', kind: 'battleEvent', team: 'allies', modifiers: ['reception'] }, rival],
      modifiers: [reader],
      abilities: [
        { id: 'broadcast', variables: { token: 10 }, parameters: { token: 6 },
          tasks: [
            { type: 'triggerAbility', ability: 'relay', args: { token: read('parameter', 'token') } },
            change(teamBP, read('execution', 'token')),
          ],
        },
        { id: 'relay', variables: { token: 3 }, parameters: { token: 9 },
          tasks: [
            { type: 'damage', target: selected, amount: plus(read('parameter', 'token'), read('execution', 'token')) },
            { type: 'damage', target: selected, amount: read('parameter', 'token') },
          ],
        },
      ],
    });
    const engine = new BattleEngine(config);
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'broadcast', args: { token: 2 }, targets: ['e3'] });
    expect(engine.run().kind).toBe('stalled');
    expect(engine.snapshot().entities[2]?.health?.hp).toBe(23);
    expect(engine.snapshot().teamBP.allies.value).toBe(29);
    const [parent, child] = events(engine, 'abilityStarted');
    expect(child).toMatchObject({ abilityId: 'relay', parentExecutionId: parent?.executionId, actionId: parent?.actionId });
    expect(child?.executionId).not.toBe(parent?.executionId);
    const damage = events(engine, 'damage');
    const payouts = events(engine, 'resourceChanged');
    expect(payouts.map(e => [e.actor, e.data.delta, e.abilityId])).toEqual([
      ['e2', 11, 'relay'], ['e2', 8, 'relay'], ['e1', 10, 'broadcast'],
    ]);
    expect(payouts.slice(0, 2).map(e => e.causeId)).toEqual(damage.map(e => e.id));
    expect(payouts[0]?.callbackId).toBeDefined();
    expect(payouts[0]?.callbackId).not.toBe(payouts[1]?.callbackId);
  });

  it('changes pending priorities from an ability and runs stale cancellation once', () => {
    const config = fixture({
      skills: [{ id: 'wait', kind: 'basic', ability: 'ordinary' }],
      entities: [{ ...guide, skills: ['wait'] }, rival],
      abilities: [
        { id: 'queue', tasks: [
          { type: 'insertAbility', ability: 'promoted', priority: -3, saveAs: 'promoted' },
          { type: 'insertAbility', ability: 'first-peer', priority: 8 },
          { type: 'insertAbility', ability: 'second-peer', priority: 8 },
          { type: 'insertAction', skill: 'wait', priority: 1000 },
          { type: 'insertAbility', ability: 'stale', priority: 5,
            activate: { kind: 'phase', phase: 'ready' }, onCancel: [change(teamBP, literal(7))] },
          { type: 'setRequestPriority', request: read('execution', 'promoted'), priority: literal(9) },
          { type: 'setPhase', phase: 'changed' },
        ] },
        ...['promoted', 'first-peer', 'second-peer', 'ordinary', 'stale'].map(id => ({ id, tasks: [] })),
      ],
    });
    const engine = new BattleEngine(config);
    raw(engine, 'e1', 'queue');
    expect(engine.run().kind).toBe('stalled');
    expect(events(engine, 'abilityStarted').map(event => event.abilityId))
      .toEqual(['queue', 'promoted', 'first-peer', 'second-peer', 'ordinary']);
    const [cancelled] = events(engine, 'requestCancelled');
    expect(cancelled).toMatchObject({ actor: 'e1', data: { reason: 'activation' } });
    expect(events(engine, 'requestCancelled')).toHaveLength(1);
    expect(events(engine, 'requestCompleted').map(e => e.requestId)).not.toContain(cancelled?.requestId);
    expect(events(engine, 'resourceChanged')).toMatchObject([{ causeId: cancelled?.id, data: { delta: 7 } }]);
    expect(engine.snapshot().pendingRequests).toEqual([]);
    expect(engine.snapshot().teamBP.allies.value).toBe(7);
  });
});

describe('independent settlement acceptance', () => {
  it('resizes resource capacity and pays a target-dependent mixed fee atomically', () => {
    const cell = { kind: 'special', key: 'cell' } as const;
    const config = fixture({
      entities: [
        { ...guide, skills: ['crossing'], energy: { value: 2, max: 5 }, special: { cell: { value: 2, max: 5 } } },
        { ...rival, stats: { defense: 3 } },
      ],
      skills: [{
        id: 'crossing', kind: 'skill', ability: 'cross', target: 'enemy',
        costs: [[
          { resource: teamBP, amount: 2 },
          { resource: energy, amount: { kind: 'stat', target: selected, stat: 'defense' } },
          { resource: cell, amount: 1 },
        ]],
      }],
      abilities: [
        { id: 'cross', tasks: [{ type: 'damage', target: selected, amount: literal(10) }] },
        { id: 'shrink', tasks: [{ type: 'resizeResource', target: self, resource: energy, capacity: literal(1) }] },
        { id: 'refill', tasks: [
          { type: 'resizeResource', target: self, resource: energy, capacity: literal(6) },
          change(energy, literal(3)),
        ] },
      ],
      teamBP: { allies: { value: 3, max: 5 } },
    });
    let engine: BattleEngine;
    const payments: unknown[] = [];
    engine = new BattleEngine(config, { observer: event => {
      if (event.type !== 'resourceChanged' || event.data.reason !== 'payment') return;
      const state = engine.snapshot();
      payments.push([state.teamBP.allies.value, state.entities[0]?.energy?.value, state.entities[0]?.special.cell?.value]);
    } });

    const attempt = () => engine.request({ kind: 'insertAbility', actor: 'e1', skill: 'crossing', targets: ['e2'] });
    expect(engine.legalActions('e1', 'insertAbility')).toEqual([]);
    const failed = attempt();
    expect(engine.run().kind).toBe('stalled');
    expect(events(engine, 'requestCancelled').find(e => e.requestId === failed)?.data.reason).toMatch(/unaffordable/);
    expect(engine.snapshot().teamBP.allies.value).toBe(3);
    expect(engine.snapshot().entities[0]?.special.cell?.value).toBe(2);
    expect(payments).toEqual([]);

    raw(engine, 'e1', 'shrink');
    raw(engine, 'e1', 'refill');
    expect(engine.run().kind).toBe('stalled');
    expect(events(engine, 'resourceChanged').filter(e => e.data.reason === 'resize').map(e => e.data))
      .toMatchObject([{ previousMax: 5, max: 1, before: 2, value: 1, delta: -1 },
        { previousMax: 1, max: 6, before: 1, value: 1, delta: 0 }]);
    expect(engine.legalActions('e1', 'insertAbility')).toMatchObject([{ skill: 'crossing', targets: ['e2'] }]);
    const accepted = attempt();
    expect(engine.run().kind).toBe('stalled');
    expect(events(engine, 'requestCompleted').find(e => e.requestId === accepted)?.data.status).toBe('completed');
    expect(payments).toEqual([[1, 1, 1], [1, 1, 1], [1, 1, 1]]);
    expect(events(engine, 'resourceChanged').filter(e => e.data.reason === 'payment').map(e => [e.data.resource.kind, e.data.delta]))
      .toEqual([['teamBP', -2], ['energy', -3], ['special', -1]]);
    expect(engine.snapshot().entities[1]?.health?.hp).toBe(20);
  });

  it('runs a summoned servant from its own action gauge and preserves a suspended natural turn', () => {
    const config = fixture({
      entities: [
        { ...guide, stats: speed, action: turn, skills: ['wait'] },
        rival,
        { id: 'courier', kind: 'servant', team: 'allies', stats: speed, action: { gauge: 20, initial: 4 }, skills: ['deliver'] },
      ],
      skills: [
        { id: 'wait', kind: 'basic', ability: 'pass' },
        { id: 'deliver', kind: 'skill', ability: 'letter' },
      ],
      abilities: [empty, { id: 'summon', tasks: [{ type: 'spawn', definition: 'courier' }] },
        { id: 'letter', tasks: [change(teamBP, literal(1))] }],
    });
    const engine = new BattleEngine(config);
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e1' });
    raw(engine, 'e1', 'summon');
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e1' });
    expect(engine.snapshot().entities[2]).toMatchObject({ id: 'e3', kind: 'servant', summoner: 'e1', action: { remaining: 4 } });
    engine.submit({ skill: 'wait' });
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e3' });
    expect(engine.snapshot().clock).toBeCloseTo(0.4);
    expect(engine.snapshot().entities[0]?.action?.remaining).toBe(6);
    engine.submit({ skill: 'deliver' });
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e1' });
    expect(events(engine, 'abilityStarted').map(e => [e.actor, e.abilityId]))
      .toEqual([['e1', 'summon'], ['e1', 'pass'], ['e3', 'letter']]);
    expect(engine.snapshot().teamBP.allies.value).toBe(1);
  });

  it('keeps committed payment while ending an action killed at its start callback', () => {
    const config = fixture({
      initial: ['guide', 'reserve', 'rival'],
      entities: [
        { ...guide, hp: 15, stats: speed, action: turn, skills: ['carry'], energy: { value: 4, max: 4 } },
        { ...guide, id: 'reserve' },
        { ...rival, modifiers: ['ambush'] },
      ],
      skills: [{ id: 'carry', kind: 'basic', ability: 'carry', costs: [[{ resource: energy, amount: 3 }]] }],
      abilities: [{ id: 'carry', tasks: [change(teamBP, literal(99))] }],
      modifiers: [{
        id: 'ambush',
        callbacks: [{ event: 'actionStarted', when: { kind: 'isEventActor', target: individual('e1') }, tasks: [
          { type: 'damage', target: eventActor, amount: literal(15) },
        ] }],
      }],
    });
    const engine = new BattleEngine(config);
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e1' });
    engine.submit({ skill: 'carry' });
    expect(engine.run().kind).toBe('stalled');
    expect(engine.snapshot().entities[0]).toMatchObject({ alive: false, energy: { value: 1 } });
    expect(engine.snapshot().teamBP.allies.value).toBe(0);
    expect(events(engine, 'resourceChanged')).toMatchObject([{ data: { reason: 'payment', delta: -3 } }]);
    const [started] = events(engine, 'actionStarted');
    expect(events(engine, 'entityDied')).toMatchObject([{ target: 'e1', actionId: started?.actionId }]);
    expect(events(engine, 'actionInterrupted')).toMatchObject([{ actionId: started?.actionId }]);
    expect(events(engine, 'actionEnded')).toMatchObject([{ actionId: started?.actionId, data: { status: 'interrupted' } }]);
    expect(events(engine, 'skillStarted')).toEqual([]);
    expect(events(engine, 'turnEnded')).toMatchObject([{ actionId: started?.actionId }]);
  });

  it('cancels the remaining body when the actor dies between ability tasks', () => {
    const config = fixture({
      initial: ['guide', 'reserve', 'rival'],
      entities: [{ ...guide, hp: 3 }, { ...guide, id: 'reserve' }, { ...rival, modifiers: ['breaker'] }],
      abilities: [{
        id: 'channel',
        tasks: [change(teamBP, literal(2)), change(teamBP, literal(90))],
        onCancel: [change(teamBP, literal(1), individual('e2'))],
        onComplete: [change(teamBP, literal(30), individual('e2'))],
      }],
      modifiers: [{
        id: 'breaker',
        callbacks: [{ event: 'resourceChanged', when: { kind: 'isEventActor', target: individual('e1') }, tasks: [
          { type: 'damage', target: eventActor, amount: literal(3) },
        ] }],
      }],
    });
    const engine = new BattleEngine(config);
    const issued = raw(engine, 'e1', 'channel');
    expect(engine.run().kind).toBe('stalled');
    const [cancelled] = events(engine, 'abilityCancelled');
    expect(cancelled).toMatchObject({ abilityId: 'channel', requestId: issued });
    expect(events(engine, 'resourceChanged').map(event => [event.data.delta, event.causeId]))
      .toEqual([[2, events(engine, 'abilityStarted')[0]?.id], [1, cancelled?.id]]);
    expect(events(engine, 'abilityEnded')).toEqual([]);
    expect(events(engine, 'requestCompleted')).toMatchObject([{ requestId: issued, data: { status: 'interrupted' } }]);
    expect(engine.snapshot().teamBP.allies.value).toBe(3);
  });
});

describe('composed ability interruption', () => {
  const effects = [change(teamBP, literal(2)), change(teamBP, literal(90), individual('e2'))];
  const template: Task = { type: 'template', template: 'nested', args: {} };
  const branch: Task = { type: 'if', predicate: { kind: 'phase', phase: 'ready' }, then: effects };

  it.each([
    { form: 'template', policy: 'requiresActor', tasks: [template], expected: 3, status: 'interrupted' },
    { form: 'conditional', policy: 'requiresActor', tasks: [branch], expected: 3, status: 'interrupted' },
    { form: 'template', policy: 'committed', tasks: [template], expected: 97, status: 'completed' },
  ] as const)('applies $policy in a $form after the actor dies', ({ policy, tasks, expected, status }) => {
    const config = fixture({
      initial: ['guide', 'guide', 'rival'],
      entities: [{ ...guide, hp: 3 }, { ...rival, modifiers: ['breaker'] }],
      abilities: [{
        id: 'channel', actorPolicy: policy, tasks,
        onCancel: [change(teamBP, literal(1), individual('e2'))],
        onComplete: [change(teamBP, literal(5), individual('e2'))],
      }],
      templates: [{ id: 'nested', parameters: [], tasks: effects }],
      modifiers: [{
        id: 'breaker',
        callbacks: [{ event: 'resourceChanged', when: { kind: 'isEventActor', target: individual('e1') }, tasks: [
          { type: 'damage', target: eventActor, amount: literal(3) },
        ] }],
      }],
    });
    const engine = new BattleEngine(config);
    const requestId = raw(engine, 'e1', 'channel');
    expect(engine.run().kind).toBe('stalled');
    expect(engine.snapshot().entities[0]?.alive).toBe(false);
    expect(engine.snapshot().teamBP.allies.value).toBe(expected);
    expect(events(engine, 'requestCompleted')).toMatchObject([{ requestId, data: { status } }]);
  });
});
