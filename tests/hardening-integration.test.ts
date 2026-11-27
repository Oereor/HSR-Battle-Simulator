import { describe, expect, it } from 'vitest';
import {
  AdapterError, BattleEngine, BattleEventScheduler, BattleError, SourceDocument,
  type BattleConfig, type Expression, type Task, type Target,
} from '../src/index.js';

const number = (value: number): Expression => ({ kind: 'literal', value });
const self = { kind: 'self' } as const;
const energy = { kind: 'energy' } as const;
const at = (id: string): Target => ({ kind: 'entity', id });
const hp = (engine: BattleEngine, index: number) => engine.snapshot().entities[index]?.health?.hp;

const entities = [
  { id: 'smith', kind: 'avatar', team: 'allies', hp: 20, energy: { value: 5, max: 5 } },
  { id: 'guard', kind: 'avatar', team: 'allies', hp: 10, energy: { value: 0, max: 10 } },
  { id: 'rover', kind: 'monster', team: 'enemies', hp: 30 },
] as const;

function fixture(config: Partial<BattleConfig> = {}): BattleConfig {
  return { entities, initial: ['smith', 'guard', 'rover'], abilities: [], ...config };
}

describe('cross-system regressions from independent review', () => {
  it('runs a deferred cancellation after its issuing ability ends even if the request actor died', () => {
    const engine = new BattleEngine(fixture({ abilities: [
      { id: 'sequence', tasks: [
        { type: 'insertAbility', actor: at('e2'), ability: 'stale', onCancel: [
          { type: 'resource', target: at('e1'), resource: energy, delta: number(-2) },
        ] },
        { type: 'damage', target: at('e2'), amount: number(10) },
      ] },
      { id: 'stale', tasks: [] },
    ] }));
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'sequence' });
    expect(engine.run()).toEqual({ kind: 'stalled' });
    expect(engine.snapshot().entities[0]?.energy?.value).toBe(3);
    const trace = engine.trace();
    const ended = trace.find(e => e.type === 'abilityEnded');
    const cancelled = trace.find(e => e.type === 'requestCancelled');
    expect(ended?.actor).toBe('e1');
    expect(cancelled?.actor).toBe('e2');
    expect(trace.indexOf(ended!)).toBeLessThan(trace.indexOf(cancelled!));
    expect(trace.filter(e => e.type === 'abilityCancelled')).toEqual([]);
  });

  it('makes a post-commit preemption checkpoint even if nobody subscribes', () => {
    const run = (listener: boolean) => {
      const engine = new BattleEngine(fixture({
        ...(listener ? {
          entities: [{ ...entities[0], modifiers: ['noop'] }, ...entities.slice(1)],
          modifiers: [{ id: 'noop', callbacks: [{ event: 'actionStarted', tasks: [] }] }],
        } : {}),
        abilities: [{ id: 'outer', tasks: [] }, { id: 'inner', tasks: [] }],
      }), {
        scheduler: {
          canPreempt: ({ request }, window) => request.ability === 'outer'
            ? window === 'idle' : window === 'actionStarted',
        },
      });
      engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'inner' });
      engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'outer' });
      expect(engine.run()).toEqual({ kind: 'stalled' });
      return engine.trace().filter(e => e.type === 'abilityStarted').map(e => e.abilityId);
    };
    expect(run(false)).toEqual(['inner', 'outer']);
    expect(run(true)).toEqual(['inner', 'outer']);
  });

  it('preflights request parameters before publishing or allocating an accepted request', () => {
    const engine = new BattleEngine(fixture({ abilities: [{ id: 'survey', tasks: [], parameters: { range: 1 } }] }));
    expect(() => engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'survey', args: { range: true } }))
      .toThrow(/Invalid parameter range/);
    expect(engine.trace()).toEqual([]);
    expect(engine.snapshot().pendingRequests).toEqual([]);
    expect(engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'survey', args: { range: 4 } })).toBe('r1');
    expect(engine.run()).toEqual({ kind: 'stalled' });
  });

  it('finds legal multi-target inputs under dynamic costs and uses the primary payer', () => {
    const engine = new BattleEngine(fixture({
      entities: [{ ...entities[0], skills: ['survey'], action: { gauge: 10, initial: 0 } }, entities[1], { ...entities[2], energy: { value: 5, max: 5 } }],
      initial: ['smith', 'rover', 'rover'],
      skills: [{
        id: 'survey', kind: 'skill', ability: 'survey', target: 'enemy', targetCount: { min: 1, max: 2 },
        costs: [[{ resource: energy, amount: 10 }]],
        costOverrides: [{
          when: { kind: 'compare', op: 'eq', left: { kind: 'count', target: { kind: 'selected' } }, right: number(2) },
          costs: [[{ resource: energy, payer: 'primary', amount: 3 }]],
        }],
      }],
      abilities: [{ id: 'survey', tasks: [] }],
    }));
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e1' });
    expect(engine.legalActions('e1')).toMatchObject([{ skill: 'survey', inputs: [
      { skill: 'survey', targets: ['e2', 'e3'] }, { skill: 'survey', targets: ['e3', 'e2'] },
    ] }]);
    engine.submit({ skill: 'survey', targets: ['e3', 'e2'] });
    expect(engine.run()).toEqual({ kind: 'stalled' });
    expect(engine.snapshot().entities.map(entity => entity.energy?.value)).toEqual([5, 5, 2]);
    expect(engine.trace().find(e => e.type === 'resourceChanged')).toMatchObject({
      actor: 'e1', target: 'e3', data: { reason: 'payment', requested: -3, before: 5, value: 2 },
    });
  });

  it('wraps invalid dynamic cost evaluation in an execution diagnostic without drawing RNG', () => {
    let draws = 0;
    const engine = new BattleEngine(fixture({
      entities: [{ ...entities[0], skills: ['survey'], action: { gauge: 10, initial: 0 } }, ...entities.slice(1)],
      skills: [{ id: 'survey', kind: 'skill', ability: 'survey', costs: [[{ resource: energy, amount: { kind: 'random' } }]] }],
      abilities: [{ id: 'survey', tasks: [] }],
    }), { rng: { next: () => { draws++; return 0; } } });
    expect(() => engine.run()).toThrow(BattleError);
    expect(engine.diagnostics()).toMatchObject([{ code: 'execution', message: expect.stringMatching(/Randomness/), context: { actor: 'e1' } }]);
    expect(draws).toBe(0);
  });

  it('detaches owned restrictions before removal notification and forced cleanup preemption', () => {
    let engine: BattleEngine;
    const childAtRemoval: string[][] = [];
    engine = new BattleEngine(fixture({
      entities: [entities[0], { ...entities[1], modifiers: ['parent'] }, entities[2]],
      modifiers: [
        { id: 'parent', onCreate: [{ type: 'addModifier', target: self, modifier: 'restriction', ownedByModifier: true }] },
        { id: 'restriction', flags: ['noAction'], onDestroy: [{ type: 'resource', target: self, resource: energy, delta: number(2) }] },
      ],
      abilities: [
        { id: 'remove', tasks: [{ type: 'removeModifier', target: at('e2'), modifier: 'parent' }] },
        { id: 'resume', tasks: [{ type: 'resource', target: self, resource: energy, delta: number(3) }] },
      ],
    }), {
      scheduler: {
        canPreempt: ({ request }, window) => request.ability === 'remove' ? window === 'idle' : window === 'cleanup',
      },
      observer: event => {
        if (event.type === 'modifierRemoved' && event.data.definitionId === 'parent') {
          childAtRemoval.push(engine.snapshot().modifiers.map(modifier => modifier.definitionId));
        }
      },
    });
    engine.request({ kind: 'insertAbility', actor: 'e2', ability: 'resume' });
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'remove' });
    expect(engine.run()).toEqual({ kind: 'stalled' });
    expect(childAtRemoval).toEqual([[]]);
    expect(engine.snapshot().entities[1]?.energy?.value).toBe(5);
    expect(engine.trace().filter(e => e.type === 'modifierRemoved').map(e => e.data.definitionId)).toEqual(['parent', 'restriction']);
  });

  it('does not commit any resize or exchange line if another pool is unavailable', () => {
    const checks: readonly Task[] = [
      { type: 'resizeResource', resource: energy, capacity: number(2), target: { kind: 'union', from: [at('e1'), at('e3')] } },
      { type: 'exchangeResources', changes: [
        { target: at('e1'), resource: energy, delta: number(-2) },
        { target: at('e2'), resource: energy, delta: number(11) },
      ] },
    ];
    for (const task of checks) {
      const engine = new BattleEngine(fixture({ abilities: [{ id: 'bad', tasks: [task] }] }));
      engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'bad' });
      expect(() => engine.run()).toThrow(BattleError);
      expect(engine.snapshot().entities[0]?.energy).toEqual({ value: 5, max: 5 });
      expect(engine.snapshot().entities[1]?.energy).toEqual({ value: 0, max: 10 });
      expect(engine.trace().filter(e => e.type === 'resourceChanged')).toEqual([]);
    }
  });

  it('rejects unknown status definitions before a roll and unknown damage hooks on load', () => {
    const missing = new BattleEngine(fixture({ abilities: [{ id: 'status', tasks: [
      { type: 'applyStatus', target: at('e3'), modifier: 'missing', chance: number(0) },
    ] }] }));
    missing.request({ kind: 'insertAbility', actor: 'e1', ability: 'status' });
    expect(() => missing.run()).toThrow(/Unknown modifier/);
    expect(missing.trace().filter(e => e.type === 'statusAttempted')).toEqual([]);
    expect(() => new BattleEngine(fixture({ modifiers: [
      { id: 'wrong', damageHooks: [{ as: 'attacker', adjustment: { kind: 'unknown', value: number(2) } }] },
    ] } as unknown as Partial<BattleConfig>))).toThrow(/Unsupported damage hook/);
  });

  it('never lets a standalone scheduler policy mutate nested request data', () => {
    type Request = { id: string; kind: 'insertAbility'; targets: string[] };
    const scheduler = new BattleEventScheduler<Request>({
      eligible: ({ request }) => { request.targets[0] = 'corrupt'; return true; },
    });
    scheduler.enqueue({ id: 'first', kind: 'insertAbility', targets: ['f1'] });
    expect(scheduler.take('idle')?.targets).toEqual(['f1']);
  });

  it('rejects silently rounded or underflowing source decimals', () => {
    for (const value of ['1e-9999', '9007199254740993']) {
      try {
        SourceDocument.parse('numbers.json', 'v1', '{"value":' + value + '}');
        throw new Error('Expected a diagnostic');
      } catch (error) {
        expect(error).toBeInstanceOf(AdapterError);
        expect(error).toMatchObject({ diagnostic: { code: 'invalid-json', source: { pointer: '/value' } } });
      }
    }
    expect(SourceDocument.parse('numbers.json', 'v1', '1.2300e-2').at().value).toBe(0.0123);
  });
});

describe('general combat pipeline', () => {
  it('resolves multi-hit typed damage and one receivedAttack, and samples status success after resistance', () => {
    const rolls = [0.2, 0.8, 0.6, 0.3];
    const engine = new BattleEngine(fixture({
      entities: [
        { ...entities[0], stats: { attack: 10, critChance: 0.5, critDamage: 0.5 } }, entities[1],
        { ...entities[2], toughness: 4, stats: { defense: 2, effectResist: 0.5 }, weaknesses: ['teal'],
          resistances: { teal: 0.2 }, modifiers: ['filter'], energy: { value: 0, max: 10 } },
      ],
      modifiers: [
        { id: 'filter', damageHooks: [{
          as: 'defender', when: {
            kind: 'compare', op: 'eq', left: { kind: 'eventValue', event: 'damageProposed', field: 'critical' },
            right: { kind: 'literal', value: true },
          },
          adjustment: { kind: 'multiply', value: number(0.5) },
        }], callbacks: [{
          event: 'receivedAttack', when: { kind: 'isEventTarget', target: self }, tasks: [{
            type: 'resource', target: self, resource: energy, delta: { kind: 'eventValue', event: 'receivedAttack', field: 'hits' },
          }],
        }] },
        { id: 'slow', stats: { speed: -2 }, flags: ['noAction'], duration: 2 },
      ],
      abilities: [{ id: 'pulse', tasks: [
        { type: 'attack', element: 'teal', target: at('e3'), hits: [
          { power: number(1), toughness: number(2) }, { power: number(1), toughness: number(2) },
        ] },
        { type: 'applyStatus', target: at('e3'), modifier: 'slow', chance: number(1) },
        { type: 'applyStatus', target: at('e3'), modifier: 'slow', chance: number(1) },
      ] }],
    }), { rng: { next: () => rolls.shift()! } });
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'pulse' });
    expect(engine.run()).toEqual({ kind: 'stalled' });
    const trace = engine.trace();
    expect(trace.filter(e => e.type === 'damage').map(event => event.data.critical)).toEqual([true, false]);
    expect(trace.filter(e => e.type === 'receivedAttack').map(event => event.data.hits)).toEqual([2]);
    expect(trace.filter(e => e.type === 'broken')).toHaveLength(1);
    expect(trace.filter(e => e.type === 'statusAttempted').map(event => event.data.landed)).toEqual([false, true]);
    expect(hp(engine, 2)).toBeCloseTo(18.8);
    expect(engine.snapshot().entities[2]?.energy?.value).toBe(2);
    expect(engine.snapshot().modifiers.filter(modifier => modifier.definitionId === 'slow')).toHaveLength(1);
    expect(rolls).toEqual([]);
  });

  it('composes custom predicates, targets, expressions and tasks through the same battle commands', () => {
    const energyExpression = { kind: 'extension', name: 'double', arguments: { value: number(2) } } as const;
    const engine = new BattleEngine(fixture({ abilities: [{ id: 'repair', tasks: [{
      type: 'if', predicate: { kind: 'extension', name: 'someoneHurt' },
      then: [{ type: 'extension', name: 'mend', arguments: { amount: energyExpression } }],
    }] }, { id: 'poke', tasks: [{ type: 'damage', target: at('e2'), amount: number(6) }] }] }), {
      extensions: {
        predicates: { someoneHurt: (_args, view) => view.entities().some(e => !!e.health && e.health.hp < e.health.max) },
        expressions: { double: ({ value }) => Number(value) * 2 },
        tasks: { mend: ({ amount }) => [{
          type: 'heal', target: { kind: 'extension', name: 'mostHurt' }, amount: number(Number(amount)),
        }] },
        targets: { mostHurt: (_args, view) => {
          const harmed = view.entities().filter(e => e.health && e.health.hp < e.health.max);
          harmed.forEach(e => { e.alive = false; }); // Detached snapshots.
          return harmed.map(e => e.id);
        } },
      },
    });
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'poke' });
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'repair' });
    expect(engine.run()).toEqual({ kind: 'stalled' });
    expect(hp(engine, 1)).toBe(8);
    expect(engine.snapshot().entities[1]?.alive).toBe(true);
  });
});
