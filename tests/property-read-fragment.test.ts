import { describe, expect, it } from 'vitest';
import {
  BattleEngine, compilePropertyReadFragment, compileTaskTemplateFragment, SourceDocument, TaskTemplateSourceScope,
  type PropertyReadBindings, type Task,
} from '../src/index.js';
import { validPropertyAssignment } from '../src/property-read-fragment.js';

const target = { $type: 'RPG.GameCore.TargetAlias', Alias: 'Chosen' };
const read = { $type: 'RPG.GameCore.SetDynamicValueByProperty', DynamicKey: 'RawMetric', ReadTargetType: target, Value: 'MaxStance' };
const bindings: PropertyReadBindings = {
  targetAliases: { Chosen: { kind: 'selected' } }, properties: new Map([['MaxStance', 'maxToughness']]),
  variables: new Map([['RawMetric', { scope: 'execution', name: 'plate', type: 'declare' }]]),
};
const explicitScope: PropertyReadBindings = { ...bindings,
  variables: new Map([['RawMetric', { scope: 'modifier', type: 'set', name: 'plate', sourceScope: 'ContextModifier' }]]),
};
const source = (data: unknown) => SourceDocument.parse('original/read.json', 'v1', JSON.stringify({ Task: data })).at('/Task');
const self = { kind: 'self' } as const;
const selected = { kind: 'selected' } as const;
const literal = (value: number) => ({ kind: 'literal', value }) as const;
const from = (name: string) => ({ kind: 'var', scope: 'execution', name }) as const;
const actor = { id: 'observer', kind: 'avatar', team: 'allies', hp: 20, energy: { value: 0, max: 100 } } as const;
const rival = { id: 'plate', kind: 'monster', team: 'enemies', hp: 20, toughness: 9, stats: { attack: 5 } } as const;

function compile(data: unknown, options: PropertyReadBindings = bindings): Task {
  const result = compilePropertyReadFragment(source(data), options);
  if (result.status !== 'converted') throw new Error('Expected property read');
  return result.value;
}

describe('isolated property reads', () => {
  it('reads a live stat from a selected entity and writes to the explicit execution slot', () => {
    const input = source({ ...read, Value: 'Attack' });
    const result = compilePropertyReadFragment(input, { ...bindings, properties: new Map([['Attack', 'attack']]) });
    expect(result).toMatchObject({ status: 'converted', value: { type: 'declare', scope: 'execution', name: 'plate',
      value: { kind: 'stat', stat: 'attack', target: selected }, sourceRef: input.source } });
    expect(result.records.map(record => record.source.pointer)).toEqual(['/Task/ReadTargetType', '/Task']);
    if (result.status !== 'converted') throw new Error('Expected property read');
    const engine = new BattleEngine({
      entities: [actor, rival], initial: ['observer', 'plate'], modifiers: [{ id: 'raise', stats: { attack: 2 } }],
      abilities: [{ id: 'measure', tasks: [
        { type: 'addModifier', modifier: 'raise', target: selected }, result.value,
        { type: 'resource', resource: { kind: 'energy' }, delta: from('plate'), target: self },
      ] }],
    });
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'measure', targets: ['e2'] });
    expect(engine.run().kind).toBe('stalled');
    expect(engine.snapshot().entities[0]?.energy?.value).toBe(7);
  });

  it('composes a property read within a linked public template and distinguishes maximum from current', () => {
    const document = SourceDocument.parse('original/templates.json', 'v1', JSON.stringify({
      TaskListTemplate: [{ Name: 'measure', TaskList: [read] }],
      Call: { $type: 'RPG.GameCore.IncludeTaskListTemplate', Name: 'measure' },
    }));
    const scope = new TaskTemplateSourceScope([document.at('/TaskListTemplate')]);
    const linked = compileTaskTemplateFragment(document.at('/Call'), scope, { targetAliases: bindings.targetAliases!, propertyReads: bindings });
    const engine = new BattleEngine({
      entities: [actor, rival], initial: ['observer', 'plate'], templates: linked.templates,
      abilities: [{ id: 'measure', tasks: [
        { type: 'toughness', target: selected, amount: literal(4) }, linked.call,
        { type: 'resource', resource: { kind: 'energy' }, delta: from('plate'), target: self },
      ] }],
    });
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'measure', targets: ['e2'] });
    expect(engine.run().kind).toBe('stalled');
    expect(engine.snapshot().entities[1]?.toughness).toEqual({ value: 5, max: 9 });
    expect(engine.snapshot().entities[0]?.energy?.value).toBe(9);
  });

  it('validates an explicit source scope and updates only the selected project modifier slot', () => {
    const task = compile({ ...read, ContextScope: 'ContextModifier' }, explicitScope);
    const engine = new BattleEngine({
      entities: [actor, rival], initial: ['observer', 'plate'],
      modifiers: [{ id: 'record', variables: { plate: 0 }, onCreate: [task] }],
      abilities: [{ id: 'measure', variables: { plate: 2 }, tasks: [
        { type: 'addModifier', modifier: 'record', target: self },
        { type: 'resource', resource: { kind: 'energy' }, delta: from('plate'), target: self },
      ] }],
    });
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'measure', targets: ['e2'] });
    expect(engine.run().kind).toBe('stalled');
    expect(engine.snapshot().modifiers[0]?.variables.plate).toBe(9);
    expect(engine.snapshot().entities[0]?.energy?.value).toBe(2);
  });

  it('preserves a pre-existing slot when the entity value is missing', () => {
    const task = compile({ ...read, ContextScope: 'ContextModifier' }, explicitScope);
    const engine = new BattleEngine({
      entities: [actor, { id: 'empty', kind: 'monster', team: 'enemies', hp: 20 }], initial: ['observer', 'empty'],
      modifiers: [{ id: 'record', variables: { plate: 123 }, onCreate: [task] }],
      abilities: [{ id: 'measure', tasks: [{ type: 'addModifier', modifier: 'record', target: self }] }],
    });
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'measure', targets: ['e2'] });
    expect(() => engine.run()).toThrow(/has no maxToughness value/);
    expect(engine.snapshot().modifiers[0]?.variables.plate).toBe(123);
  });

  it('rejects inherited and computed write fields without evaluating accessors', () => {
    const task = compile(read);
    let accesses = 0;
    expect(validPropertyAssignment(Object.create(task))).toBe(false);
    expect(validPropertyAssignment({ ...task, get value() { accesses++; return null; } })).toBe(false);
    const computed: PropertyReadBindings = { ...bindings, variables: new Map([['RawMetric', {
      type: 'declare', scope: 'execution', get name() { accesses++; return 'plate'; },
    }]]) };
    expect(() => compile(read, computed)).toThrow(expect.objectContaining({
      diagnostic: expect.objectContaining({ code: 'invalid-output', source: expect.objectContaining({ pointer: '/Task/DynamicKey' }) }),
    }));
    expect(accesses).toBe(0);
  });

  it.each([
    [read, {}, 'unsupported-field', '/Task/Value'],
    [read, { ...bindings, variables: new Map() }, 'missing-parameter', '/Task/DynamicKey'],
    [{ ...read, ContextScope: 'ContextModifier' }, bindings, 'unsupported-field', '/Task/ContextScope'],
    [{ ...read, ContextScope: 'TargetEntity' }, { ...bindings,
      variables: new Map([['RawMetric', { scope: 'execution', type: 'declare', name: 'plate', sourceScope: 'TargetEntity' } as const]]),
    }, 'unsupported-field', '/Task/ContextScope'],
    [{ ...read, ContextScope: 'ContextAbility' }, explicitScope, 'unsupported-field', '/Task/ContextScope'],
    [read, explicitScope, 'invalid-shape', '/Task/ContextScope'],
    [{ ...read, ReadTargetType: { $type: 'RPG.GameCore.TargetFetchUniqueNameEntity' } }, bindings, 'unsupported-type', '/Task/ReadTargetType/$type'],
    [{ ...read, Value: ' ' }, bindings, 'invalid-shape', '/Task/Value'],
    [{ ...read, Unknown: true }, bindings, 'unsupported-field', '/Task/Unknown'],
  ] as const)('retains source errors for properties, scopes, selection and extra fields %#', (value, options, code, pointer) => {
    expect(() => compilePropertyReadFragment(source(value), options)).toThrow(expect.objectContaining({
      diagnostic: expect.objectContaining({ code, source: { file: 'original/read.json', revision: 'v1', pointer } }),
    }));
  });

  it.each([
    [[], 'Expected exactly one target, got 0'],
    [['e2', 'e3'], 'Expected exactly one target, got 2'],
    [['e3'], 'Entity e3 has no maxToughness value'],
  ] as const)('fails closed when the property read has invalid entity cardinality or unavailable state %#', (targets, message) => {
    const engine = new BattleEngine({
      entities: [actor, rival, { id: 'missing', kind: 'monster', team: 'enemies', hp: 10 }], initial: ['observer', 'plate', 'missing'],
      abilities: [{ id: 'measure', tasks: [compile(read), { type: 'resource', resource: { kind: 'energy' }, delta: from('plate'), target: self }] }],
    });
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'measure', targets });
    expect(() => engine.run()).toThrow(expect.objectContaining({ message, diagnostic: expect.objectContaining({
      code: 'execution', context: expect.objectContaining({ sourceRef: source(read).source }),
    }) }));
    expect(engine.snapshot().entities[0]?.energy?.value).toBe(0);
  });
});
