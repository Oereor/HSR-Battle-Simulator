import { describe, expect, it } from 'vitest';
import { BattleEngine, BattleError, type BattleConfig, type EventType, type ModifierDefinition, type Task } from '../src/index.js';

const self = { kind: 'self' } as const;
const selected = { kind: 'selected' } as const;
const literal = (value: number | string) => ({ kind: 'literal', value }) as const;
const at = (id: string) => ({ kind: 'entity', id }) as const;
const damage = (id: string, amount: number): Task => ({ type: 'damage', target: at(id), amount: literal(amount) });
const phase = (name: string): Task => ({ type: 'setPhase', phase: name });
const ally = { id: 'pilot', kind: 'avatar', team: 'allies', hp: 10, stats: { attack: 3, speed: 1 }, skills: ['move'] } as const;
const enemy = { id: 'backstop', kind: 'monster', team: 'enemies', hp: 10 } as const;

function config(overrides: Partial<BattleConfig> = {}): BattleConfig {
  return {
    entities: [ally, enemy],
    initial: ['pilot', 'backstop'],
    abilities: [{ id: 'move', tasks: [] }],
    skills: [{ id: 'move', kind: 'skill', ability: 'move' }],
    ...overrides,
  };
}

function errorFrom(callback: () => unknown): BattleError {
  try {
    callback();
  } catch (error) {
    expect(error).toBeInstanceOf(BattleError);
    return error as BattleError;
  }
  throw new Error('Expected a BattleError');
}

function lethalObserver(event: 'actionPreparing' | 'actionStarted'): ModifierDefinition {
  return { id: 'tripwire', callbacks: [{ event, tasks: [damage('e1', 10)] }] };
}

describe('action execution and request terminal states', () => {
  it.each(['actionPreparing', 'actionStarted'] as const)('distinguishes source death during %s', stage => {
    const engine = new BattleEngine(config({
      entities: [ally, { ...enemy, modifiers: ['tripwire'] }],
      abilities: [{ id: 'move', tasks: [damage('e2', 3)] }],
      skills: [{ id: 'move', kind: 'skill', ability: 'move', costs: [[{ amount: 1, resource: { kind: 'teamBP' } }]] }],
      teamBP: { allies: { value: 1, max: 1 } },
      modifiers: [lethalObserver(stage)],
    }));
    const id = engine.request({ actor: 'e1', skill: 'move', kind: 'insertAction', onCancel: [phase('cancelled-cleanup')] });
    expect(engine.run()).toEqual({ kind: 'finished', outcome: 'enemies' });

    const trace = engine.trace();
    const requestTrace = trace.filter(event => event.requestId === id);
    const terminal = requestTrace.filter(event => event.type === 'requestCompleted' || event.type === 'requestCancelled');
    expect(terminal).toHaveLength(1);
    expect(trace.filter(event => event.type === 'skillStarted' || event.type === 'abilityStarted')).toHaveLength(0);
    expect(engine.snapshot().entities[1]?.health?.hp).toBe(10);
    expect(engine.snapshot().pendingRequests).toEqual([]);
    expect(engine.cancel(id)).toBe(false);
    if (stage === 'actionPreparing') {
      expect(terminal[0]?.type).toBe('requestCancelled');
      expect(trace.filter(event => event.type === 'actionStarted' || event.type === 'resourceChanged')).toHaveLength(0);
      expect(engine.snapshot().teamBP.allies.value).toBe(1);
      expect(engine.snapshot().phase).toBe('cancelled-cleanup');
    } else {
      expect(terminal[0]).toMatchObject({ type: 'requestCompleted', data: { status: 'interrupted' } });
      expect(trace.filter(event => event.type === 'actionInterrupted')).toHaveLength(1);
      expect(trace.filter(event => event.type === 'actionEnded')).toMatchObject([{ data: { status: 'interrupted' } }]);
      expect(trace.filter(event => event.type === 'resourceChanged')).toMatchObject([{ data: { reason: 'payment', delta: -1 } }]);
      expect(engine.snapshot().teamBP.allies.value).toBe(0);
      expect(engine.snapshot().phase).toBe('start');
    }
  });

  it('completes committed hit instructions, then cancels unstarted ability tasks after retaliation', () => {
    const engine = new BattleEngine(config({
      entities: [ally, { ...enemy, modifiers: ['retaliation'] }],
      abilities: [{ id: 'move', tasks: [
        { type: 'attack', target: selected, hits: [{ power: literal(1) }, { power: literal(1) }] },
        phase('unstarted'),
      ], onCancel: [phase('ability-cleanup')] }],
      modifiers: [{ id: 'retaliation', callbacks: [{
        event: 'damage', when: { kind: 'isEventTarget', target: self },
        tasks: [damage('e1', 10)],
      }] }],
    }));
    const id = engine.request({ actor: 'e1', ability: 'move', kind: 'insertAbility', targets: ['e2'] });
    expect(engine.run()).toEqual({ kind: 'finished', outcome: 'enemies' });
    expect(engine.snapshot().entities[1]?.health?.hp).toBe(4);
    expect(engine.snapshot().phase).toBe('ability-cleanup');
    const trace = engine.trace();
    expect(trace.filter(event => event.type === 'hitEnded').map(event => event.data.index)).toEqual([0, 1]);
    expect(trace.filter(event => event.type === 'abilityCancelled')).toHaveLength(1);
    expect(trace.filter(event => event.type === 'requestCompleted' && event.requestId === id))
      .toMatchObject([{ data: { status: 'interrupted' } }]);
  });
});

describe('skill preparation before commitment', () => {
  const teamBP = { kind: 'teamBP' } as const;
  const preparedSkill = {
    id: 'move', kind: 'skill', ability: 'move', prepareAbility: 'calibrate', target: 'enemy',
    costs: [[{ amount: 1, resource: teamBP }]],
  } as const;
  const funds = { allies: { value: 1, max: 2 } } as const;
  const amount = { kind: 'var', scope: 'parameter', name: 'amount' } as const;

  it('settles the preparation ability, its nested call and callbacks before committing the entry', () => {
    const engine = new BattleEngine(config({
      entities: [ally, { ...enemy, modifiers: ['watch'] }],
      abilities: [
        { id: 'calibrate', parameters: { amount: 2 }, tasks: [
          { type: 'triggerAbility', ability: 'sample', args: { amount } },
        ], onComplete: [phase('prepared')] },
        { id: 'sample', parameters: { amount: 1 }, tasks: [{ type: 'damage', target: selected, amount }] },
        { id: 'move', parameters: { amount: 9 }, tasks: [{ type: 'damage', target: selected, amount }] },
      ],
      skills: [preparedSkill], teamBP: funds,
      modifiers: [{ id: 'watch', callbacks: [{ event: 'skillPreparationEnded', tasks: [phase('acknowledged')] }] }],
    }));
    const id = engine.request({ actor: 'e1', kind: 'insertAction', skill: 'move', targets: ['e2'], args: { amount: 3 } });
    while (!engine.trace().some(event => event.type === 'skillPreparationStarted')) {
      expect(engine.step()).toEqual({ kind: 'progress' });
    }
    expect(engine.cancel(id)).toBe(false);
    expect(engine.snapshot().teamBP.allies.value).toBe(1);
    expect(engine.run()).toEqual({ kind: 'stalled' });
    const fullTrace = engine.trace();
    const trace = fullTrace.filter(event => event.requestId === id);
    expect(trace.map(event => event.type)).toEqual([
      'requestQueued', 'skillTargetsSelected', 'actionPreparing', 'skillPreparationStarted', 'abilityStarted',
      'abilityStarted', 'damage', 'abilityEnded', 'phaseChanged', 'abilityEnded', 'skillPreparationEnded',
      'requestStarted', 'turnStarted', 'actionStarted', 'resourceChanged', 'skillStarted', 'abilityStarted', 'damage',
      'abilityEnded', 'skillEnded', 'actionEnded', 'turnEnded', 'requestCompleted',
    ]);
    const preparation = trace.find(event => event.type === 'skillPreparationStarted');
    const preparationEnded = trace.find(event => event.type === 'skillPreparationEnded');
    const [calibration, sample, entry] = trace.filter(event => event.type === 'abilityStarted');
    expect(preparation).toMatchObject({ abilityStage: 'preparation', data: { ability: 'calibrate' }, skillId: 'move' });
    expect(calibration).toMatchObject({ causeId: preparation?.id, abilityId: 'calibrate', abilityStage: 'preparation' });
    expect(sample).toMatchObject({ parentExecutionId: calibration?.executionId, abilityStage: 'preparation' });
    const calibrationEnd = trace.find(event => event.type === 'abilityEnded' && event.abilityId === 'calibrate');
    expect(preparationEnded).toMatchObject({ causeId: calibrationEnd?.id, data: { ability: 'calibrate', status: 'completed' } });
    expect(trace.find(event => event.type === 'requestStarted')).toMatchObject({ causeId: preparationEnded?.id });
    const acknowledgement = fullTrace[fullTrace.indexOf(preparationEnded!) + 1];
    expect(acknowledgement).toMatchObject({
      type: 'phaseChanged', causeId: preparationEnded?.id, actionId: preparation?.actionId,
      abilityStage: 'preparation', data: { to: 'acknowledged' },
    });
    expect(new Set(trace.slice(1).map(event => event.actionId))).toEqual(new Set([preparation?.actionId]));
    expect(entry).toMatchObject({ abilityId: 'move', actionId: preparation?.actionId });
    expect(entry).not.toHaveProperty('abilityStage');
    expect(entry).not.toHaveProperty('parentExecutionId');
    expect(trace.filter(event => event.type === 'damage').map(event => event.data.amount)).toEqual([2, 3]);
    expect(trace.filter(event => event.type === 'resourceChanged')).toMatchObject([{ data: { delta: -1, reason: 'payment' } }]);
    expect(engine.snapshot().phase).toBe('acknowledged');
  });

  it('keeps a preempted preparation frame and rechecks affordability at commitment', () => {
    const engine = new BattleEngine(config({
      abilities: [
        { id: 'calibrate', tasks: [{ type: 'insertAbility', ability: 'drain' }, phase('prepared')] },
        { id: 'drain', tasks: [{ type: 'resource', target: self, resource: teamBP, delta: literal(-1) }] },
        { id: 'move', tasks: [phase('entry')] },
      ], skills: [preparedSkill], teamBP: funds,
    }), { scheduler: { canPreempt: (candidate, window) => candidate.request.ability === 'drain' || window === 'idle' } });
    const id = engine.request({ actor: 'e1', kind: 'insertAction', skill: 'move', targets: ['e2'], onCancel: [phase('cancelled')] });
    expect(engine.run()).toEqual({ kind: 'stalled' });
    const trace = engine.trace();
    const drained = trace.find(event => event.type === 'abilityStarted' && event.abilityId === 'drain');
    const prepared = trace.find(event => event.type === 'skillPreparationEnded');
    expect(drained).not.toHaveProperty('abilityStage');
    expect(trace.indexOf(drained!)).toBeLessThan(trace.indexOf(prepared!));
    expect(trace.filter(event => event.type === 'requestCancelled')).toMatchObject([
      { requestId: id, actionId: prepared?.actionId, causeId: prepared?.id, data: { reason: 'Skill is unaffordable' } },
    ]);
    expect(trace.filter(event => event.type === 'resourceChanged')).toMatchObject([{ data: { delta: -1, reason: 'task' } }]);
    expect(trace.filter(event => event.requestId === id).map(event => event.type)).not.toContain('requestStarted');
    expect(trace.filter(event => event.type === 'skillStarted')).toEqual([]);
    expect(engine.snapshot().phase).toBe('cancelled');
  });

  it.each(['actionPreparing', 'skillPreparationStarted', 'abilityStarted'] as const)(
    'settles a lethal %s callback without payment or entry', stage => {
      const engine = new BattleEngine(config({
        entities: [ally, { ...enemy, modifiers: ['tripwire'] }],
        abilities: [{ id: 'calibrate', tasks: [phase('body')], onCancel: [phase('ability cleanup')] },
          { id: 'move', tasks: [phase('entry')] }],
        skills: [preparedSkill], teamBP: funds,
        modifiers: [{ id: 'tripwire', callbacks: [{ event: stage, tasks: [damage('e1', 10)] }] }],
      }));
      const id = engine.request({ actor: 'e1', kind: 'insertAction', skill: 'move', targets: ['e2'], onCancel: [phase('request cleanup')] });
      expect(engine.run()).toEqual({ kind: 'finished', outcome: 'enemies' });
      const trace = engine.trace();
      expect(trace.filter(event => event.type === 'requestCancelled')).toMatchObject([{ requestId: id }]);
      expect(trace.filter(event => ['requestStarted', 'requestCompleted', 'actionStarted', 'skillStarted', 'resourceChanged'].includes(event.type)))
        .toEqual([]);
      expect(trace.filter(event => event.type === 'abilityStarted')).toHaveLength(stage === 'abilityStarted' ? 1 : 0);
      const preparationEnd = trace.filter(event => event.type === 'skillPreparationEnded');
      if (stage === 'actionPreparing') {
        expect(preparationEnd).toEqual([]);
      } else {
        const cancelled = trace.find(event => event.type === 'abilityCancelled');
        expect(preparationEnd).toMatchObject([{ causeId: cancelled?.id, data: { status: 'interrupted' } }]);
      }
      expect(trace.filter(event => event.type === 'phaseChanged').map(event => event.data.to)).toEqual(
        stage === 'actionPreparing' ? ['request cleanup'] : ['ability cleanup', 'request cleanup'],
      );
      expect(engine.snapshot().teamBP.allies.value).toBe(1);
    },
  );

  it('closes a natural turn once when a preparation callback removes the selected target', () => {
    const engine = new BattleEngine(config({
      entities: [{ ...ally, action: { gauge: 1, initial: 0 } }, { ...enemy, modifiers: ['watch'] }],
      initial: ['pilot', 'backstop', 'backstop'],
      abilities: [{ id: 'calibrate', tasks: [] }, { id: 'move', tasks: [phase('entry')] }],
      skills: [preparedSkill], teamBP: funds,
      modifiers: [{ id: 'watch', callbacks: [{ event: 'skillPreparationEnded', tasks: [{ type: 'removeEntity', target: selected }] }] }],
    }));
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e1' });
    engine.submit({ skill: 'move', targets: ['e2'] });
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e1' });
    const trace = engine.trace();
    const prepared = trace.find(event => event.type === 'skillPreparationEnded');
    expect(trace.filter(event => event.type === 'actionInterrupted')).toMatchObject([
      { actionId: prepared?.actionId, causeId: prepared?.id, data: { reason: 'Illegal skill targets' } },
    ]);
    expect(trace.filter(event => event.type === 'turnEnded')).toMatchObject([{ actionId: prepared?.actionId }]);
    expect(trace.filter(event => event.type === 'actionStarted' || event.type === 'resourceChanged')).toEqual([]);
    expect(engine.legalActions('e1')[0]?.targets).toEqual(['e3']);
    expect(engine.snapshot().teamBP.allies.value).toBe(1);
  });
});

describe('execution budget diagnostics', () => {
  it('preserves requests and an unconsumed instruction across budget rejection', () => {
    const engine = new BattleEngine(config(), { maxOperations: 1 });
    const id = engine.request({ actor: 'e1', ability: 'move', kind: 'insertAbility' });
    const before = engine.inspectExecution();
    expect(before.frames[0]).toMatchObject({ kind: 'instruction', instruction: { op: 'battleStart' } });

    expect(errorFrom(() => engine.step()).diagnostic.code).toBe('budget');
    expect(engine.inspectExecution()).toEqual(before);
    expect(engine.snapshot().pendingRequests).toEqual([id]);
    expect(engine.trace().filter(event => event.requestId === id).map(event => event.type)).toEqual(['requestQueued']);
  });

  it('preserves a ready request if the budget blocks activation', () => {
    const engine = new BattleEngine(config(), { maxOperations: 2 });
    engine.step();
    const id = engine.request({ actor: 'e1', ability: 'move', kind: 'insertAbility' });

    expect(errorFrom(() => engine.step()).diagnostic.code).toBe('budget');
    expect(engine.snapshot().pendingRequests).toEqual([id]);
    expect(engine.trace().filter(event => event.requestId === id).map(event => event.type)).toEqual(['requestQueued']);
  });

  it('retains a pending request if its activation predicate throws', () => {
    const engine = new BattleEngine(config());
    const id = engine.request({
      actor: 'e1', ability: 'move', kind: 'insertAbility',
      activate: {
        kind: 'compare', op: 'eq',
        left: { kind: 'var', scope: 'execution', name: 'missing' },
        right: literal(1),
      },
      onCancel: [phase('should-not-run')],
    });
    expect(errorFrom(() => engine.run()).message).toMatch(/Unavailable variable scope execution/);
    expect(engine.snapshot().pendingRequests).toEqual([id]);
    expect(engine.snapshot().phase).toBe('start');
    expect(engine.trace().filter(event => event.requestId === id).map(event => event.type)).toEqual(['requestQueued']);
  });

  it('preserves a submitted natural command if budget blocks preparing the action', () => {
    // Initialization, natural reservation, and the turn-start tick each spend
    // one operation. Reaching the input window itself does not spend one.
    const engine = new BattleEngine(config({
      entities: [{ ...ally, action: { gauge: 1, initial: 0 } }, enemy],
    }), { maxOperations: 3 });
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e1' });
    const command = { skill: 'move' };
    engine.submit(command);
    expect(engine.inspectExecution().natural?.input).toEqual(command);

    expect(errorFrom(() => engine.step()).diagnostic.code).toBe('budget');
    expect(engine.inspectExecution().natural?.input).toEqual(command);
  });
});

describe('preemption through public execution and scheduler interfaces', () => {
  it('uses a hit window to suspend a parent and start ready requests by current priority', () => {
    const input = config({ abilities: [
      { id: 'move', tasks: [
        { type: 'insertAbility', ability: 'first', priority: 1, saveAs: 'queued' },
        { type: 'insertAbility', ability: 'second', priority: 2 },
        { type: 'setRequestPriority', request: { kind: 'var', scope: 'execution', name: 'queued' }, priority: literal(3) },
        { type: 'attack', target: at('e2'), hits: [{ power: literal(1) }] },
        phase('parent-resumed'),
      ] },
      { id: 'first', tasks: [phase('first-interrupt')] },
      { id: 'second', tasks: [phase('second-interrupt')] },
    ] });
    const suspended: Array<{ window: string; instruction: unknown }> = [];
    const engine = new BattleEngine(input, { scheduler: {
      canPreempt: ({ request }, window) => {
        if (window === 'hit') {
          const now = engine.inspectExecution();
          const frame = now.frames[0];
          suspended.push({ window: now.window, instruction: frame?.kind === 'instruction' ? frame.instruction.op : undefined });
          return request.ability === 'first' || request.ability === 'second';
        }
        return window === 'idle';
      },
    } });
    engine.request({ actor: 'e1', ability: 'move', kind: 'insertAbility' });

    expect(engine.run()).toEqual({ kind: 'stalled' });
    expect(suspended).toContainEqual({ window: 'hit', instruction: 'hitDamage' });
    const trace = engine.trace();
    expect(trace.filter(event => event.type === 'abilityStarted').map(event => event.abilityId))
      .toEqual(['move', 'first', 'second']);
    const ordered = trace.filter(event => ['phaseChanged', 'hitStarted', 'damage', 'hitEnded'].includes(event.type));
    expect(ordered.map(event => event.type === 'phaseChanged' ? event.data.to : event.type))
      .toEqual(['hitStarted', 'first-interrupt', 'second-interrupt', 'damage', 'hitEnded', 'parent-resumed']);
    expect(trace.filter(event => event.type === 'requestCompleted').map(event => event.requestId))
      .toEqual(['r2', 'r3', 'r1']);
  });

  it('gives scheduler policies copied payloads and source identities', () => {
    const engine = new BattleEngine(config({ abilities: [{ id: 'move', tasks: [
      { type: 'damage', target: selected, amount: literal(3) },
    ] }] }), { scheduler: {
      priority: candidate => {
        Reflect.set(candidate.request.targets!, 0, 'e1');
        Reflect.set(candidate.request.source, 'actor', 'e2');
        return candidate.priority;
      },
    } });
    const id = engine.request({ actor: 'e1', ability: 'move', kind: 'insertAbility', targets: ['e2'] });
    expect(engine.run()).toEqual({ kind: 'stalled' });
    expect(engine.trace().filter(event => event.type === 'requestStarted' && event.requestId === id))
      .toMatchObject([{ actor: 'e1', targets: ['e2'] }]);
    expect(engine.snapshot().entities.map(entity => entity.health?.hp)).toEqual([10, 7]);
  });

  it('holds the execution lock when an engine priority policy tries to issue another request', () => {
    const attempts: BattleError[] = [];
    const engine = new BattleEngine(config(), { scheduler: {
      priority: request => {
        attempts.push(errorFrom(() => engine.request({ actor: 'e1', ability: 'move', kind: 'insertAbility' })));
        return request.priority;
      },
    } });
    const id = engine.request({ actor: 'e1', ability: 'move', kind: 'insertAbility' });
    expect(engine.updateRequestPriority(id, 7)).toBe(true);
    expect(engine.run()).toEqual({ kind: 'stalled' });
    expect(attempts.length).toBeGreaterThan(0);
    expect(attempts.every(error => error.diagnostic.code === 'input' && error.message.includes('Reentrant'))).toBe(true);
    expect(engine.trace().filter(event => event.type === 'requestQueued').map(event => event.requestId)).toEqual([id]);
  });

  it('retains ready requests and records the policy exception when an override throws', () => {
    const engine = new BattleEngine(config(), { scheduler: {
      priority: () => { throw new Error('priority policy failed'); },
    } });
    const id = engine.request({ actor: 'e1', ability: 'move', kind: 'insertAbility' });
    expect(errorFrom(() => engine.run()).diagnostic).toMatchObject({ code: 'execution', message: 'priority policy failed' });
    expect(engine.snapshot().pendingRequests).toEqual([id]);
    expect(engine.trace().filter(event => event.requestId === id).map(event => event.type)).toEqual(['requestQueued']);
  });
});

describe('input validation and diagnostic ownership', () => {
  it('keeps natural reservation independent from input error payloads', () => {
    const engine = new BattleEngine(config({
      entities: [{ ...ally, action: { gauge: 1, initial: 0 } }, enemy],
    }));
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e1' });
    const error = errorFrom(() => engine.submit({ skill: 'missing' }));
    expect(error.diagnostic.context?.actor).toBe('e1');
    Reflect.set(error.diagnostic.context!, 'actor', 'e2');
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e1' });
    engine.submit({ skill: 'move' });
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e1' });
  });

  it('keeps callback errors detached from trace event data and retained diagnostics', () => {
    const engine = new BattleEngine(config({
      entities: [ally, { ...enemy, modifiers: ['fault'] }],
      modifiers: [{ id: 'fault', callbacks: [{
        event: 'damage',
        tasks: [{ type: 'set', scope: 'callback', name: 'missing', value: literal(1) }],
      }] }],
      abilities: [{ id: 'move', tasks: [damage('e2', 2)] }],
    }));
    engine.request({ actor: 'e1', ability: 'move', kind: 'insertAbility' });
    const err = errorFrom(() => engine.run());
    const event = err.diagnostic.context?.event;
    expect(event?.type).toBe('damage');
    Reflect.set(event!.data, 'amount', 400);
    Reflect.set(err.diagnostic, 'message', 'injected');
    expect(engine.trace().filter(event => event.type === 'damage')).toMatchObject([{ data: { amount: 2 } }]);
    expect(engine.diagnostics()[0]?.message).toMatch(/Invalid variable write/);
    expect(engine.diagnostics()[0]?.context?.event).toMatchObject({ data: { amount: 2 } });
  });

  it('rejects a duplicate template parameter before evaluating any argument', () => {
    let draws = 0;
    expect(() => new BattleEngine(config({
      templates: [{ id: 'bad', parameters: ['x', 'x'], tasks: [] }],
      abilities: [{ id: 'move', tasks: [{ type: 'template', template: 'bad', args: { x: { kind: 'random' }, extra: literal(2) } }] }],
    }), { rng: { next: () => { draws++; return 0.25; } } })).toThrow(/Duplicate parameters/);
    expect(draws).toBe(0);
  });

  it('evaluates a valid template argument once even if used repeatedly', () => {
    let draws = 0;
    const x = { kind: 'var', scope: 'template', name: 'x' } as const;
    const engine = new BattleEngine(config({
      templates: [{ id: 'good', parameters: ['x'], tasks: [
        { type: 'damage', target: at('e2'), amount: x },
        { type: 'damage', target: at('e2'), amount: x },
      ] }],
      abilities: [{ id: 'move', tasks: [{ type: 'template', template: 'good', args: { x: { kind: 'random' } } }] }],
    }), { rng: { next: () => ++draws / 4 } });
    engine.request({ actor: 'e1', ability: 'move', kind: 'insertAbility' });

    expect(engine.run()).toEqual({ kind: 'stalled' });
    expect(draws).toBe(1);
    expect(engine.trace().filter(event => event.type === 'damage').map(event => event.data.amount)).toEqual([0.25, 0.25]);
    expect(engine.snapshot().entities[1]?.health?.hp).toBe(9.5);
  });

  it.each([
    { type: 'spawn', definition: 'pilot', saveAs: 'id' },
    { type: 'insertAbility', ability: 'move', saveAs: 'id' },
  ] as const satisfies readonly Task[])('preflights saveAs scope before committing $type', task => {
    const engine = new BattleEngine(config({
      entities: [{ ...ally, modifiers: ['wrong-scope'] }, enemy],
      modifiers: [{ id: 'wrong-scope', onCreate: [task] }],
    }));
    expect(errorFrom(() => engine.run()).message).toMatch(/Unavailable variable scope execution/);
    expect(engine.snapshot().entities).toHaveLength(2);
    expect(engine.snapshot().pendingRequests).toEqual([]);
    expect(engine.trace().filter(event => event.type === 'entitySpawned' || event.type === 'requestQueued')).toEqual([]);
  });

  it('rejects an unknown predicate without taking either branch', () => {
    const malformed = { kind: 'future-predicate' };
    const engine = new BattleEngine(config({
      abilities: [{ id: 'move', tasks: [
        { type: 'if', predicate: malformed, then: [phase('wrong')], else: [phase('also-wrong')] } as unknown as Task,
      ] }],
    }));
    engine.request({ actor: 'e1', ability: 'move', kind: 'insertAbility' });
    expect(errorFrom(() => engine.run()).message).toMatch(/Unsupported predicate future-predicate/);
    expect(engine.snapshot().phase).toBe('start');
  });

  it('rejects an unknown Modifier stacking policy during configuration validation', () => {
    const malformed = { id: 'unknown', stacking: 'future-stacking' };
    expect(() => new BattleEngine(config({ modifiers: [malformed as unknown as ModifierDefinition] })))
      .toThrow(/unsupported stacking policy/);
  });
});

it('publishes independent attack targets while keeping the skill selection intact', () => {
  const engine = new BattleEngine(config({
    entities: [ally, { ...enemy, modifiers: ['observer'] }],
    initial: ['pilot', 'backstop', 'backstop'],
    skills: [{ id: 'move', kind: 'skill', ability: 'move', target: 'enemy' }],
    abilities: [{ id: 'move', tasks: [{ type: 'attack', target: at('e3'), hits: [{ power: literal(1) }] }] }],
    modifiers: [{ id: 'observer', callbacks: [{
      event: 'attackStarted', when: { kind: 'isEventActor', target: at('e1') },
      tasks: [{ type: 'shield', target: { kind: 'eventTargets' }, amount: literal(1) }],
    }] }],
  }));
  engine.request({ actor: 'e1', skill: 'move', kind: 'insertAbility', targets: ['e2'] });
  expect(engine.run()).toEqual({ kind: 'stalled' });
  const trace = engine.trace();
  const one = (type: EventType) => trace.find(event => event.type === type);
  expect(one('skillTargetsSelected')?.targets).toEqual(['e2']);
  expect(one('attackStarted')?.targets).toEqual(['e3']);
  expect(one('attackEnded')?.targets).toEqual(['e3']);
  expect(one('hitStarted')?.target).toBe('e3');
  expect(engine.snapshot().entities.slice(1).map(entity => entity.health?.hp)).toEqual([10, 9]);
});
