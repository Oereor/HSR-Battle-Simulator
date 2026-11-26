import { describe, expect, it } from 'vitest';
import {
  BattleEngine, BattleError, type BattleConfig, type Expression, type ModifierDefinition, type Task,
} from '../src/index.js';

const self = { kind: 'self' } as const;
const selected = { kind: 'selected' } as const;
const literal = (value: number | string | boolean): Expression => ({ kind: 'literal', value });
const energy = { kind: 'energy' } as const;
const gain = (amount = 1): Task => ({ type: 'resource', target: self, resource: energy, delta: literal(amount) });
const trigger = (ability: string): Task => ({ type: 'triggerAbility', ability });

function config(extra: Partial<BattleConfig> = {}): BattleConfig {
  return {
    entities: [
      { id: 'actor', kind: 'avatar', team: 'allies', hp: 20, stats: { speed: 1 }, action: { gauge: 10, initial: 0 },
        energy: { value: 0, max: 20 }, skills: ['move'] },
      { id: 'enemy', kind: 'monster', team: 'enemies', hp: 20, stats: { defense: 2 },
        action: { gauge: 10 }, energy: { value: 0, max: 20 } },
    ],
    abilities: [{ id: 'move', tasks: [] }],
    skills: [{ id: 'move', kind: 'skill', ability: 'move' }],
    initial: ['actor', 'enemy'],
    ...extra,
  };
}

describe('execution contracts', () => {
  it('runs inserted work before an already reserved natural skill and recharges gauge at commit', () => {
    const engine = new BattleEngine(config({
      abilities: [
        { id: 'move', tasks: [{ type: 'advance', target: self, fraction: literal(0.5) }] },
        { id: 'interlude', tasks: [gain()] },
      ],
    }));
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e1' });
    engine.submit({ skill: 'move' });
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'interlude' });
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e1' });
    expect(engine.snapshot().clock).toBe(5);
    const trace = engine.trace();
    expect(trace.filter(event => event.type === 'abilityStarted').map(event => event.abilityId)).toEqual(['interlude', 'move']);
    expect(trace.filter(event => event.type === 'turnStarted').map(event => event.data.kind)).toEqual(['natural', 'natural']);
  });

  it('handles preflight, explicit cancellation, and activation cleanup exactly once', () => {
    const engine = new BattleEngine(config({ abilities: [{ id: 'move', tasks: [gain(10)] }] }));
    const draft = { kind: 'insertAbility', actor: 'e1', ability: 'move', onCancel: [gain()] } as const;
    const missingPhase = { kind: 'phase', phase: 'missing' } as const;
    const precheck = engine.request({ ...draft, precheck: missingPhase });
    const explicit = engine.request(draft);
    const activation = engine.request({ ...draft, activate: missingPhase });
    expect(engine.cancel(precheck)).toBe(false);
    expect(engine.cancel(explicit)).toBe(true);
    expect(engine.cancel(explicit)).toBe(false);
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e1' });
    expect(engine.snapshot().entities[0]?.energy?.value).toBe(3);
    expect(engine.trace().filter(event => event.type === 'requestCancelled').map(event => [event.requestId, event.data.reason]))
      .toEqual([[precheck, 'precheck'], [explicit, 'explicit'], [activation, 'activation']]);
    expect(engine.trace().filter(event => event.type === 'requestStarted')).toEqual([]);
  });

  it('isolates execution and template variables and reads properties for each hit target', () => {
    const engine = new BattleEngine(config({
      initial: ['actor', 'enemy', 'enemy'],
      abilities: [
        { id: 'move', variables: { count: 1 }, tasks: [
          { type: 'set', scope: 'execution', name: 'count', value: literal(5) },
          { type: 'template', template: 'helper', args: { count: literal(2) } },
          { type: 'resource', target: self, resource: energy, delta: { kind: 'var', scope: 'execution', name: 'count' } },
          { type: 'attack', target: { kind: 'enemies' }, hits: [{ power: { kind: 'stat', target: { kind: 'hitTarget' }, stat: 'defense' } }] },
        ] },
        { id: 'nested', variables: { count: 1 }, tasks: [
          { type: 'resource', target: self, resource: energy, delta: { kind: 'var', scope: 'execution', name: 'count' } },
        ] },
      ],
      templates: [{ id: 'helper', parameters: ['count'], tasks: [
        { type: 'resource', target: self, resource: energy, delta: { kind: 'var', scope: 'template', name: 'count' } },
        trigger('nested'),
      ] }],
    }), { damage: ({ power }) => power });
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e1' });
    engine.submit({ skill: 'move' });
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e1' });
    expect(engine.snapshot().entities[0]?.energy?.value).toBe(8);
    expect(engine.snapshot().entities.slice(1).map(entity => entity.health?.hp)).toEqual([18, 18]);
    const starts = engine.trace().filter(event => event.type === 'abilityStarted');
    expect(starts[0]?.executionId).not.toBe(starts[1]?.executionId);
    expect(starts[1]?.causeId).toBe(starts[0]?.id);
    expect(engine.trace().filter(event => event.type === 'hitStarted').map(event => event.target)).toEqual(['e2', 'e3']);
  });

  it('freezes listener membership at emission, skips removals, and permits nested emissions', () => {
    const modifiers: readonly ModifierDefinition[] = [
      { id: 'high', callbacks: [{
        event: 'resourceChanged', priority: 10,
        tasks: [
          { type: 'removeSelfModifier' },
          { type: 'removeModifier', target: self, modifier: 'removed' },
          { type: 'addModifier', target: self, modifier: 'new' },
          gain(2),
        ],
      }] },
      { id: 'removed', callbacks: [{ event: 'resourceChanged', tasks: [gain(19)] }] },
      { id: 'new', callbacks: [{ event: 'resourceChanged', tasks: [{ type: 'removeSelfModifier' }, gain(4)] }] },
    ];
    const base = config();
    const actor = { ...base.entities[0]!, modifiers: ['removed', 'high'] };
    const engine = new BattleEngine(config({
      entities: [actor, base.entities[1]!], modifiers,
      abilities: [{ id: 'move', tasks: [gain(1)] }],
    }));
    engine.run();
    engine.submit({ skill: 'move' });
    engine.run();
    const gains = engine.trace().filter(event => event.type === 'resourceChanged');
    expect(gains.map(event => event.data.delta)).toEqual([1, 2, 4]);
    expect(gains[1]?.causeId).toBe(gains[0]?.id);
    expect(gains[2]?.causeId).toBe(gains[1]?.id);
    expect(engine.snapshot().modifiers).toEqual([]);
  });

  it('fails observably when recursive ability frames consume the execution budget', () => {
    const engine = new BattleEngine(config({ abilities: [{ id: 'move', tasks: [trigger('move')] }] }), { maxOperations: 32 });
    engine.run();
    engine.submit({ skill: 'move' });
    expect(() => engine.run()).toThrow(BattleError);
    expect(engine.diagnostics()).toMatchObject([{ code: 'budget', operation: 33, context: { abilityId: 'move' } }]);
    expect(() => engine.step()).toThrow(BattleError);
    expect(engine.trace().filter(event => event.type === 'abilityStarted').length).toBeGreaterThan(4);
  });

  it('isolates observer input, exceptions, reentrant mutations and the observation toggle', () => {
    let engine: BattleEngine;
    const base = config({
      abilities: [{ id: 'move', tasks: [{ type: 'damage', target: selected, amount: literal(20) }] }],
      skills: [{ id: 'move', kind: 'basic', ability: 'move', target: 'enemy' }],
    });
    engine = new BattleEngine(base, {
      trace: false,
      observer: event => {
        Reflect.set(event.data, 'amount', -1000);
        engine.request({ actor: 'e1', kind: 'insertAbility', ability: 'move' });
      },
    });
    const plain = new BattleEngine(base);
    const choose = () => ({ skill: 'move', targets: ['e2'] });
    expect(engine.run(choose)).toEqual(plain.run(choose));
    expect(engine.snapshot()).toEqual(plain.snapshot());
    expect(engine.trace()).toEqual([]);
    expect(engine.diagnostics()).toHaveLength(plain.trace().length);
    expect(engine.diagnostics().every(diagnostic => diagnostic.code === 'observer')).toBe(true);
    expect(plain.trace().filter(event => event.type === 'attackStarted')).toHaveLength(0);
  });

  it('rejects bad client input without poisoning the battle and reports a clock stall', () => {
    const base = config();
    const engine = new BattleEngine(base);
    expect(() => engine.request({ kind: 'insertAbility', actor: 'missing', ability: 'move' })).toThrow(BattleError);
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e1' });
    expect(() => engine.submit({ skill: 'missing' })).toThrow(BattleError);
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e1' });
    expect(engine.diagnostics()).toEqual([]);
    const stalled = new BattleEngine({ ...base, entities: base.entities.map(entity => ({ ...entity, stats: { speed: 0 }, action: { gauge: 10 } })) });
    expect(stalled.run()).toEqual({ kind: 'stalled' });
    expect(stalled.snapshot().clock).toBe(0);
  });
});

describe('state ownership and lifecycle', () => {
  it('caps same-source stacks, refreshes duration and retains per-instance identity', () => {
    const add: Task = { type: 'addModifier', target: self, modifier: 'boost' };
    const engine = new BattleEngine(config({
      abilities: [
        { id: 'move', tasks: [] },
        { id: 'buff', tasks: [add, add, add] },
        { id: 'refresh', tasks: [add] },
      ],
      modifiers: [{ id: 'boost', stacking: 'stack', maxStacks: 2, duration: 2, stats: { speed: 2 } }],
    }));
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'buff' });
    engine.run();
    const first = engine.snapshot().modifiers[0];
    expect(first).toMatchObject({ stacks: 2, remaining: 2, owner: 'e1', source: 'e1' });
    expect(first?.sourceExecutionId).toBeDefined();
    expect(engine.trace().filter(event => event.type === 'modifierRefreshed').map(event => event.data.stacks)).toEqual([2, 2]);
    engine.submit({ skill: 'move' });
    engine.run();
    expect(engine.snapshot().clock).toBe(2);
    expect(engine.snapshot().modifiers[0]?.remaining).toBe(1);
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'refresh' });
    engine.run();
    expect(engine.snapshot().modifiers[0]).toEqual(first);
  });

  it('explicitly removes an entity, cleans up its modifiers and cancels its pending work', () => {
    const base = config();
    const engine = new BattleEngine(config({
      entities: [base.entities[0]!, { ...base.entities[1]!, modifiers: ['tag'] }],
      modifiers: [{ id: 'tag' }],
      abilities: [
        { id: 'move', tasks: [] },
        { id: 'leave', tasks: [
          { type: 'removeEntity', target: selected },
          { type: 'removeEntity', target: selected },
        ] },
      ],
    }));
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'leave', targets: ['e2'] });
    const affected = engine.request({ kind: 'insertAbility', actor: 'e2', ability: 'move' });
    expect(engine.run()).toEqual({ kind: 'finished', outcome: 'allies' });
    const trace = engine.trace();
    expect(trace.filter(event => event.type === 'entityDied')).toEqual([]);
    expect(trace.filter(event => event.type === 'entityRemoved')).toHaveLength(1);
    const removed = trace.find(event => event.type === 'entityRemoved');
    expect(trace.find(event => event.type === 'modifierRemoved')).toMatchObject({
      causeId: removed?.id, target: 'e2', data: { reason: 'removed' },
    });
    expect(trace.find(event => event.type === 'requestCancelled')).toMatchObject({ requestId: affected });
    expect(engine.snapshot().entities[1]).toMatchObject({ id: 'e2', alive: false, removed: true, health: { hp: 20 } });
    expect(engine.snapshot().modifiers).toEqual([]);
    expect(engine.snapshot().pendingRequests).toEqual([]);
  });
});

describe('request settlement boundaries', () => {
  it('closes a reserved natural turn if an inserted ability ends the battle before skill commit', () => {
    const engine = new BattleEngine(config({
      abilities: [
        { id: 'move', tasks: [gain()] },
        { id: 'finish', tasks: [{ type: 'damage', target: selected, amount: literal(20) }] },
      ],
    }));
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e1' });
    engine.submit({ skill: 'move' });
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'finish', targets: ['e2'] });
    expect(engine.run()).toEqual({ kind: 'finished', outcome: 'allies' });
    expect(engine.trace().filter(event => event.type === 'turnEnded')).toHaveLength(1);
    expect(engine.trace().filter(event => event.type === 'skillStarted')).toHaveLength(0);
    expect(engine.snapshot().entities[0]?.energy?.value).toBe(0);
    expect(engine.snapshot().clock).toBe(0);
  });

  it('allows a raw inserted ability to proceed and resolve unavailable targets at effect time', () => {
    const engine = new BattleEngine(config({
      initial: ['actor', 'enemy', 'enemy'],
      abilities: [
        { id: 'move', tasks: [] },
        { id: 'finish', tasks: [{ type: 'damage', target: selected, amount: literal(20) }] },
        { id: 'follow', tasks: [{ type: 'damage', target: selected, amount: literal(10) }, gain(2)] },
      ],
    }));
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'finish', targets: ['e2'] });
    const follow = engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'follow', targets: ['e2', 'e3'] });
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e1' });
    expect(engine.trace().filter(event => event.type === 'damage').map(event => event.target)).toEqual(['e2', 'e3']);
    expect(engine.trace().find(event => event.type === 'requestCompleted' && event.requestId === follow)).toBeDefined();
    expect(engine.snapshot().entities[0]?.energy?.value).toBe(2);
  });

  it('validates all cost alternatives before the first turn', () => {
    expect(() => new BattleEngine(config({
      skills: [{ id: 'move', kind: 'skill', ability: 'move', costs: [[], [{ amount: -1, resource: energy }]] }],
    }))).toThrow(/nonnegative/);
  });
});

it('publishes queued requests after they enter the scheduler', () => {
  const snapshots: string[][] = [];
  const engine = new BattleEngine(config(), {
    observer: event => {
      if (event.type === 'requestQueued') snapshots.push([...engine.snapshot().pendingRequests]);
    },
  });
  const first = engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'move' });
  const second = engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'move' });
  expect(snapshots).toEqual([[first], [first, second]]);
});

it('gives exactly tied natural actions the same clock even after division roundoff', () => {
  const base = config();
  const ally = { ...base.entities[0]!, stats: { speed: 49 }, action: { gauge: 10, initial: 1 } };
  const engine = new BattleEngine(config({
    entities: [ally, base.entities[1]!],
    initial: ['actor', 'actor', 'enemy'],
  }));
  expect(engine.run()).toEqual({ kind: 'input', actor: 'e1' });
  engine.submit({ skill: 'move' });
  expect(engine.run()).toEqual({ kind: 'input', actor: 'e2' });
  expect(engine.trace().filter(event => event.type === 'clockAdvanced')).toHaveLength(1);
  expect(engine.trace().filter(event => event.type === 'turnStarted').map(event => event.time)).toEqual([1 / 49, 1 / 49]);
});

it('reopens natural input when an insert invalidates a selected target', () => {
  const engine = new BattleEngine(config({
    initial: ['actor', 'enemy', 'enemy'],
    skills: [{ id: 'move', kind: 'basic', ability: 'move', target: 'enemy' }],
    abilities: [
      { id: 'move', tasks: [{ type: 'damage', target: selected, amount: literal(5) }] },
      { id: 'finish', tasks: [{ type: 'damage', target: selected, amount: literal(20) }] },
    ],
  }));
  engine.run();
  engine.submit({ skill: 'move', targets: ['e2'] });
  engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'finish', targets: ['e2'] });
  expect(engine.run()).toEqual({ kind: 'input', actor: 'e1' });
  expect(engine.diagnostics()).toMatchObject([{ code: 'input', context: { actor: 'e1' } }]);
  expect(engine.trace().filter(event => event.type === 'skillStarted')).toHaveLength(0);
  engine.submit({ skill: 'move', targets: ['e3'] });
  engine.run();
  expect(engine.snapshot().entities[2]?.health?.hp).toBe(15);
});
