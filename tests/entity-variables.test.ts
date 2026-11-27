import { describe, expect, it } from 'vitest';
import {
  BattleEngine, compilePostfixFragment, compileTaskTemplateFragment, compileVariableWriteFragment, SourceDocument, TaskTemplateSourceScope,
  type BattleOptions, type Expression, type PostfixBinding, type Target, type Task, type VariableWriteBindings,
} from '../src/index.js';

const at = (id: string): Target => ({ kind: 'entity', id });
const literal = (value: number | boolean): Expression => ({ kind: 'literal', value });
const slot = (target: Target): Expression => ({ kind: 'entityVariable', name: 'ink', target });
const set = (target: Target, value: Expression): Task => ({ type: 'setEntityVariable', name: 'ink', target, value });
const energy = (delta: Expression): Task => ({ type: 'resource', target: at('e1'), resource: { kind: 'energy' }, delta });
const selected = { kind: 'selected' } as const;
const level = { $type: 'RPG.GameCore.TargetAlias', Alias: 'LevelEntity' };
const declare = { $type: 'RPG.GameCore.DefineDynamicValue', DynamicKey: { Value: 'pool' }, ContextScope: 'TargetEntity',
  TargetType: level, ResetValue: { IsDynamic: false, FixedValue: { Value: 7 } } };
const bindings: VariableWriteBindings = { policy: 'projectVariable', entityVariables: true, targetAliases: { LevelEntity: selected },
  variables: new Map([['pool', { scope: 'entity', name: 'ink' }]]) };
const input = (value: unknown) => SourceDocument.parse('original/variable.json', 'v1', JSON.stringify({ task: value })).at('/task');

function fixture(tasks: readonly Task[], options: BattleOptions = {}) {
  return new BattleEngine({
    entities: [
      { id: 'tester', kind: 'avatar', team: 'allies', hp: 10, energy: { value: 0, max: 30 } },
      { id: 'carrier', kind: 'battleEvent', team: 'allies', hp: 10, variables: { ink: 2 } },
      { id: 'dummy', kind: 'monster', team: 'enemies', hp: 10 },
    ],
    initial: ['tester', 'carrier', 'carrier', 'dummy'], abilities: [{ id: 'run', tasks }],
  }, options);
}

function request(engine: BattleEngine, targets: readonly string[] = []) {
  engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'run', targets });
}

describe('entity instance variables', () => {
  it('preserves instance isolation through callbacks, death, removal and spawning', () => {
    let engine: BattleEngine;
    const observed: unknown[] = [];
    const tasks: Task[] = [
      set(at('e2'), literal(5)),
      { type: 'setPhase', phase: 'observe' },
      { type: 'damage', target: at('e2'), amount: literal(10) },
      { type: 'removeEntity', target: at('e3') },
      { type: 'spawn', definition: 'carrier' },
    ];
    engine = new BattleEngine({
      entities: [
        { id: 'tester', kind: 'avatar', team: 'allies', hp: 10, energy: { value: 0, max: 30 } },
        { id: 'carrier', kind: 'battleEvent', team: 'allies', hp: 10, variables: { ink: 2 }, modifiers: ['probe'] },
        { id: 'dummy', kind: 'monster', team: 'enemies', hp: 10 },
      ],
      initial: ['tester', 'carrier', 'carrier', 'dummy'],
      modifiers: [{ id: 'probe', callbacks: [{ event: 'phaseChanged', tasks: [energy(slot({ kind: 'modifierOwner' }))] }] }],
      abilities: [{ id: 'run', tasks }],
    }, { observer: event => {
      if (event.type === 'damage' || event.type === 'entityDied' || event.type === 'entityRemoved') {
        observed.push([event.type, engine.snapshot().entityVariables]);
      }
    } });
    request(engine);
    expect(engine.run().kind).toBe('stalled');
    expect(engine.trace().filter(event => event.type === 'resourceChanged').map(event => [event.actor, event.data.delta]))
      .toEqual([['e2', 5], ['e3', 2]]);
    expect(observed).toEqual([
      ['damage', { e3: { ink: 2 } }], ['entityDied', { e3: { ink: 2 } }], ['entityRemoved', undefined],
    ]);
    expect(engine.snapshot().entityVariables).toEqual({ e5: { ink: 2 } });
    const snapshot = engine.snapshot().entityVariables! as Record<string, Record<string, number>>;
    snapshot.e5!.ink = 29;
    expect(engine.snapshot().entityVariables).toEqual({ e5: { ink: 2 } });
  });

  it('deduplicates write targets and evaluates the value once in the caller context', () => {
    let draws = 0;
    const target: Target = { kind: 'union', from: [selected, at('e2')] };
    const engine = fixture([set(target, { kind: 'binary', op: '+', left: slot({ kind: 'primary' }), right: { kind: 'random' } })],
      { rng: { next: () => { draws++; return 0.25; } } });
    request(engine, ['e2', 'e3']);
    expect(engine.run().kind).toBe('stalled');
    expect(draws).toBe(1);
    expect(engine.snapshot().entityVariables).toEqual({ e2: { ink: 2.25 }, e3: { ink: 2.25 } });
  });

  it('preflights all slots before evaluating and rejects type changes without a partial write', () => {
    let draws = 0;
    const missing = fixture([set(selected, { kind: 'random' })], { rng: { next: () => { draws++; return 0.5; } } });
    request(missing, ['e2', 'e4']);
    expect(() => missing.run()).toThrow(/Invalid entity variable write e4\.ink/);
    expect(draws).toBe(0);
    expect(missing.snapshot().entityVariables).toEqual({ e2: { ink: 2 }, e3: { ink: 2 } });

    const incompatible = fixture([
      { type: 'declareEntityVariable', target: at('e4'), name: 'ink', value: literal(true) },
      set(selected, literal(9)),
    ]);
    request(incompatible, ['e2', 'e4']);
    expect(() => incompatible.run()).toThrow(/Cannot change variable type ink/);
    expect(incompatible.snapshot().entityVariables).toEqual({ e2: { ink: 2 }, e3: { ink: 2 }, e4: { ink: true } });
  });

  it.each([{ targets: [] }, { targets: ['e2', 'e3'] }, { targets: ['e4'] }])('requires one live, declared read target ($targets)', ({ targets }) => {
    const engine = fixture([energy(slot(selected))]);
    request(engine, targets);
    expect(() => engine.run()).toThrow(/Expected exactly one target|Undeclared entity variable/);
    expect(engine.trace().some(event => event.type === 'resourceChanged')).toBe(false);
  });

  it('rejects malformed definition defaults and leaves special keys as own data', () => {
    const make = (value: unknown) => new BattleEngine({
      entities: [{ id: 'tester', kind: 'avatar', team: 'allies', variables: value as Record<string, number> }],
      initial: ['tester'], abilities: [],
    });
    for (const value of ['mist', [1], null, new Map([['ink', 3]])]) {
      expect(() => make(value)).toThrow(/Entity variable defaults must be a scalar dictionary/);
    }
    const stored = make({ ['__proto__']: 4, constructor: 6 }).snapshot().entityVariables?.e1;
    expect(Object.getPrototypeOf(stored)).toBe(Object.prototype);
    expect(Object.hasOwn(stored!, '__proto__')).toBe(true);
    expect(stored).toEqual({ ['__proto__']: 4, constructor: 6 });
  });
});

describe('source entity variable fragment', () => {
  it('links an entity declaration in a template and binds a later hashed read', () => {
    const document = SourceDocument.parse('original/template.json', 'v1', JSON.stringify({
      Call: { $type: 'RPG.GameCore.IncludeTaskListTemplate', Name: 'initialize' },
      TaskListTemplate: [{ Name: 'initialize', TaskList: [declare] }],
    }));
    const { call, templates } = compileTaskTemplateFragment(document.at('/Call'),
      new TaskTemplateSourceScope([document.at('/TaskListTemplate')]), { targetAliases: bindings.targetAliases!, variableWrites: bindings });
    expect(templates[0]?.tasks[0]).toMatchObject({ type: 'declareEntityVariable', target: selected, name: 'ink' });
    const reading = input({ OpCodes: 'AQAR', FixedValues: [], DynamicHashes: [44] });
    const target = { kind: 'entity', id: 'e4' } as const;
    const compiled = compilePostfixFragment(reading, new Map([[44, { scope: 'entity', name: 'ink', target }]]));
    Object.assign(target, { id: 'e2' });
    expect(compiled.expression).toEqual(slot(at('e4')));
    const engine = new BattleEngine({
      entities: [
        { id: 'tester', kind: 'avatar', team: 'allies', hp: 10, energy: { value: 0, max: 30 } },
        { id: 'carrier', kind: 'battleEvent', team: 'allies', hp: 10 },
        { id: 'dummy', kind: 'monster', team: 'enemies', hp: 10 },
      ],
      initial: ['tester', 'carrier', 'carrier', 'dummy'], templates, abilities: [{ id: 'run', tasks: [call, energy(compiled.expression)] }],
    });
    request(engine, ['e4']);
    expect(engine.run().kind).toBe('stalled');
    expect(engine.snapshot().entityVariables).toEqual({ e4: { ink: 7 } });
    expect(engine.trace().find(event => event.type === 'resourceChanged')?.data.requested).toBe(7);
  });

  it('requires an own opt-in, source scope, write target and an independently bound read target', () => {
    const update = { $type: 'RPG.GameCore.SetDynamicValue', ContextScope: 'TargetEntity', DynamicKey: 'pool',
      Value: { IsDynamic: false, FixedValue: { Value: 7 } } };
    expect(compileVariableWriteFragment(input({ ...update, TargetType: level }), bindings)).toMatchObject({
      status: 'converted', value: { type: 'setEntityVariable', target: selected, name: 'ink' },
    });
    const scopeFields = { policy: 'projectVariable', variables: bindings.variables!, targetAliases: bindings.targetAliases! } as const;
    const missingOptIn = Object.assign(Object.create({ entityVariables: true }), {
      ...scopeFields,
    }) as VariableWriteBindings;
    for (const options of [missingOptIn, scopeFields]) {
      expect(() => compileVariableWriteFragment(input(declare), options)).toThrow(expect.objectContaining({
        diagnostic: expect.objectContaining({ code: 'unsupported-field', source: expect.objectContaining({ pointer: '/task/ContextScope' }) }),
      }));
    }
    for (const [raw, pointer, code] of [[update, '/task/TargetType', 'invalid-shape'],
      [{ ...declare, ContextScope: undefined }, '/task/ContextScope', 'unsupported-field']] as const) {
      expect(() => compileVariableWriteFragment(input(raw), bindings)).toThrow(expect.objectContaining({
        diagnostic: expect.objectContaining({ code, source: expect.objectContaining({ pointer }) }),
      }));
    }
    const invalidTarget = { kind: 'self', forged: true } as unknown as Target;
    const unsafe = Object.defineProperty({ scope: 'entity', name: 'ink' }, 'target', { get() { throw new Error('getter read'); } });
    const proxy = new Proxy({ kind: 'self' }, {});
    const revoked = Proxy.revocable({ scope: 'entity', name: 'ink', target: selected }, {});
    revoked.revoke();
    for (const binding of [{ scope: 'entity', name: 'ink', target: invalidTarget }, unsafe,
      { scope: 'entity', name: 'ink', target: proxy }, revoked.proxy] as PostfixBinding[]) {
      expect(() => compilePostfixFragment(input({ OpCodes: 'AQAR', FixedValues: [], DynamicHashes: [11] }), new Map([[11, binding]])))
        .toThrow(expect.objectContaining({ diagnostic: expect.objectContaining({ code: 'invalid-output', byteOffset: 0,
          source: expect.objectContaining({ pointer: '/task/DynamicHashes/0' }) }) }));
    }
  });

  it('shares a cloned binding and bounds expanded target syntax across loads', () => {
    const key = 11;
    const source = (bytes: readonly number[]) => input({
      OpCodes: Buffer.from(bytes).toString('base64'), FixedValues: [], DynamicHashes: [key],
    });
    const target: Target = { kind: 'union', from: Array.from({ length: 200 }, () => at('e2')) };
    const map = new Map<number, PostfixBinding>([[key, { scope: 'entity', name: 'ink', target }]]);
    const short = compilePostfixFragment(source([1, 0, 1, 0, 2, 17]), map).expression;
    expect(short.kind).toBe('binary');
    if (short.kind === 'binary') {
      expect(short.left).toBe(short.right);
      expect(short.left).toMatchObject({ kind: 'entityVariable', target });
      expect(short.left.kind === 'entityVariable' && short.left.target).not.toBe(target);
    }
    const bytes = (depth: number): number[] => depth === 0 ? [1, 0] : [...bytes(depth - 1), ...bytes(depth - 1), 2];
    const program = bytes(8);
    expect(() => compilePostfixFragment(source([...program, 17]), map)).toThrow(expect.objectContaining({
      diagnostic: expect.objectContaining({ code: 'source-limit', byteOffset: expect.any(Number),
        source: expect.objectContaining({ pointer: '/task/DynamicHashes/0' }) }),
    }));
    expect(() => compilePostfixFragment(source([...program, 0x10, 17]), map)).toThrow(expect.objectContaining({
      diagnostic: expect.objectContaining({ code: 'unsupported-opcode', byteOffset: program.length }),
    }));
    let nested: Target = { kind: 'self' };
    for (let depth = 0; depth < 96; depth++) nested = { kind: 'limit', count: 1, from: nested };
    map.set(key, { scope: 'entity', name: 'ink', target: nested });
    expect(() => compilePostfixFragment(source([1, 0, 17]), map)).toThrow(expect.objectContaining({
      diagnostic: expect.objectContaining({ code: 'source-limit', byteOffset: 2,
        source: expect.objectContaining({ pointer: '/task/OpCodes' }) }),
    }));
  });
});
