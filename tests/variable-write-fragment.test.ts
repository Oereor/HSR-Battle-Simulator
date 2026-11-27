import { describe, expect, it } from 'vitest';
import {
  BattleEngine, compileTaskTemplateFragment, compileVariableWriteFragment, SourceDocument, TaskTemplateSourceScope,
  type Task, type VariableWriteBindings,
} from '../src/index.js';

const caster = { $type: 'RPG.GameCore.TargetAlias', Alias: 'Caster' };
const fixed = (Value: number) => ({ IsDynamic: false, FixedValue: { Value } });
const declaration = { $type: 'RPG.GameCore.DefineDynamicValue', DynamicKey: { Value: 'raw' }, ResetValue: fixed(3), TargetType: caster };
const update = { $type: 'RPG.GameCore.SetDynamicValue', DynamicKey: 'raw', Value: {
  IsDynamic: true, PostfixExpr: { OpCodes: 'AQAOEQ==', FixedValues: [], DynamicHashes: [16] },
} };
const input = (node: unknown) => SourceDocument.parse('original/variable.json', 'v1', JSON.stringify({ task: node })).at('/task');
const bindings: VariableWriteBindings = {
  policy: 'projectVariable', targetAliases: { Caster: { kind: 'self' } }, postfix: { negation: 'candidate' },
  variables: new Map([['raw', { scope: 'execution', name: 'value' }]]), parameters: new Map([[16, { scope: 'execution', name: 'value' }]]),
};
const actor = { id: 'bench', kind: 'avatar', team: 'allies', hp: 20, energy: { value: 10, max: 20 } } as const;
const enemy = { id: 'other', kind: 'monster', team: 'enemies', hp: 20 } as const;
const energy = (scope: 'execution' | 'template') => ({ type: 'resource', resource: { kind: 'energy' },
  target: { kind: 'self' }, delta: { kind: 'var', scope, name: 'value' },
}) as const;

function write(raw: unknown, options = bindings): Task {
  const converted = compileVariableWriteFragment(input(raw), options);
  if (converted.status !== 'converted') throw new Error('Expected a compiled variable write');
  return converted.value;
}

describe('bound variable writes', () => {
  it('declares a wrapped key and updates it through a bare-key Postfix fragment', () => {
    const initial = write(declaration);
    const next = write(update);
    expect(initial).toMatchObject({ type: 'declare', scope: 'execution', scopeTarget: { kind: 'self' }, value: { kind: 'literal', value: 3 } });
    expect(next).toMatchObject({ type: 'set', scope: 'execution', value: { kind: 'negate', value: { kind: 'var', name: 'value' } } });
    const engine = new BattleEngine({
      entities: [actor, enemy], initial: ['bench', 'other'], abilities: [{ id: 'entry', tasks: [initial, next, energy('execution')] }],
    });
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'entry' });
    expect(engine.run().kind).toBe('stalled');
    expect(engine.snapshot().entities[0]?.energy?.value).toBe(7);
  });

  it('declares in a linked template and keeps an identically named execution variable independent', () => {
    const document = SourceDocument.parse('original/template.json', 'v1', JSON.stringify({
      Call: { $type: 'RPG.GameCore.IncludeTaskListTemplate', Name: 'initialize' },
      TaskListTemplate: [{ Name: 'initialize', TaskList: [{ ...declaration, ContextScope: 'ContextTaskTemplate' }] }],
    }));
    const scope = new TaskTemplateSourceScope([document.at('/TaskListTemplate')]);
    const { call, templates } = compileTaskTemplateFragment(document.at('/Call'), scope, {
      targetAliases: bindings.targetAliases!, variableWrites: { policy: 'projectVariable',
        variables: new Map([['raw', { scope: 'template', name: 'value', sourceScope: 'ContextTaskTemplate' }]]) },
    });
    const [template] = templates;
    expect(template?.tasks[0]).toMatchObject({ type: 'declare', scope: 'template', sourceRef: { pointer: '/TaskListTemplate/0/TaskList/0' } });
    const engine = new BattleEngine({
      entities: [actor, enemy], initial: ['bench', 'other'], templates: [{ ...template!, tasks: [...template!.tasks, energy('template')] }],
      abilities: [{ id: 'entry', variables: { value: 2 }, tasks: [call, energy('execution')] }],
    });
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'entry' });
    expect(engine.run().kind).toBe('stalled');
    expect(engine.trace().filter(event => event.type === 'resourceChanged').map(event => [event.data.delta, event.template?.definition?.pointer]))
      .toEqual([[3, '/TaskListTemplate/0'], [2, undefined]]);
  });

  it('does not write to an execution scope when the bound target selects another entity', () => {
    const task = write(declaration, { ...bindings, targetAliases: { Caster: { kind: 'selected' } } });
    const engine = new BattleEngine({
      entities: [actor, enemy], initial: ['bench', 'other'], abilities: [{ id: 'entry', tasks: [task, energy('execution')] }],
    });
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'entry', targets: ['e2'] });
    expect(() => engine.run()).toThrow(expect.objectContaining({ message: 'Variable target does not match execution scope owner',
      diagnostic: expect.objectContaining({ context: expect.objectContaining({ sourceRef: input(declaration).source }) }) }));
    expect(engine.snapshot().entities[0]?.energy?.value).toBe(10);
  });

  it.each(['queued actor', 'scope owner'] as const)('checks the originating scope owner during cleanup using the %s', carrier => {
    const target = carrier === 'scope owner' ? { kind: 'entity', id: 'e1' } as const : { kind: 'self' } as const;
    const cleanup = write({ ...update, TargetType: caster, Value: fixed(5) }, { ...bindings, targetAliases: { Caster: target } });
    const engine = new BattleEngine({
      entities: [actor, enemy], initial: ['bench', 'other'], abilities: [{ id: 'empty', tasks: [] },
        { id: 'entry', variables: { value: 3 }, tasks: [{ type: 'insertAbility', actor: { kind: 'entity', id: 'e2' },
          ability: 'empty', precheck: { kind: 'phase', phase: 'unavailable' }, onCancel: [cleanup],
        }, energy('execution')] }],
    });
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'entry' });
    if (carrier === 'scope owner') {
      expect(engine.run().kind).toBe('stalled');
      expect(engine.snapshot().entities[0]?.energy?.value).toBe(15);
    } else {
      expect(() => engine.run()).toThrow(/Variable target does not match execution scope owner/);
      expect(engine.snapshot().entities[0]?.energy?.value).toBe(10);
    }
    expect(engine.trace().filter(event => event.type === 'requestCancelled').map(event => event.actor)).toEqual(['e2']);
  });

  it('rejects a bare Postfix slot with a nonnumeric runtime value before assignment', () => {
    const task = write({ ...declaration, ResetValue: { IsDynamic: true,
      PostfixExpr: { OpCodes: 'AQAR', FixedValues: [], DynamicHashes: [8] },
    } }, { ...bindings, parameters: new Map([[8, { scope: 'execution', name: 'flag' }]]) });
    const engine = new BattleEngine({
      entities: [actor, enemy], initial: ['bench', 'other'], abilities: [{ id: 'entry', variables: { flag: true }, tasks: [task, energy('execution')] }],
    });
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'entry' });
    expect(() => engine.run()).toThrow(/Expected numeric expression/);
    expect(engine.snapshot().entities[0]?.energy?.value).toBe(10);
  });

  it.each([
    [declaration, {}, 'unsupported-field', '/task/DynamicKey/Value'],
    [{ $type: declaration.$type, DynamicKey: { Value: 'raw' }, TargetType: caster }, bindings, 'invalid-shape', '/task/ResetValue'],
    [{ ...declaration, DynamicKey: { Custom: true, Key: 'raw' } }, bindings, 'unsupported-field', '/task/DynamicKey/Custom'],
    [{ ...declaration, ContextScope: 'TargetEntity' }, bindings, 'unsupported-field', '/task/ContextScope'],
    [{ ...declaration, ContextScope: 'ContextAbility' }, bindings, 'unsupported-field', '/task/ContextScope'],
    [{ ...declaration, LimitToStandardMode: false }, bindings, 'unsupported-field', '/task/LimitToStandardMode'],
    [update, { ...bindings, postfix: {} }, 'unsupported-opcode', '/task/Value/PostfixExpr/OpCodes'],
  ] as const)('reports unsupported initialization, ownership and shape at the original field %#', (raw, options, code, pointer) => {
    expect(() => compileVariableWriteFragment(input(raw), options)).toThrow(expect.objectContaining({
      diagnostic: expect.objectContaining({ code, source: expect.objectContaining({ pointer }) }),
    }));
  });
});
