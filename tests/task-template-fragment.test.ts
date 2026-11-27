import { describe, expect, it } from 'vitest';
import {
  BattleEngine, compileTaskTemplateFragment, compileTaskTemplateFragments, SourceDocument, TaskTemplateSourceScope, type TaskListTemplate,
} from '../src/index.js';

const include = (Name: string) => ({ $type: 'RPG.GameCore.IncludeTaskListTemplate', Name });
const alias = (Alias: string) => ({ $type: 'RPG.GameCore.TargetAlias', Alias });
const add = (Value: string) => ({ $type: 'RPG.GameCore.AddModifier', ModifierName: { Value }, TargetType: alias('bound') });
const taskList = (Name: string, TaskList: readonly unknown[]) => ({ Name, TaskList });
const document = (value: unknown, file = 'original/templates.json', revision = 'v1') =>
  SourceDocument.parse(file, revision, JSON.stringify(value));
const call = (value: unknown, revision = 'v1') => document(value, 'original/call.json', revision).at();
const bindings = {
  modifiers: { first: 'first', inner: 'inner', last: 'last' },
  targetAliases: { bound: { kind: 'selected' }, primary: { kind: 'primary' }, group: { kind: 'enemies' } },
} as const;

const entities = [
  { id: 'source', kind: 'avatar', team: 'allies', hp: 10 },
  { id: 'rival', kind: 'monster', team: 'enemies', hp: 10 },
] as const;

describe('raw template linking', () => {
  it('reuses the child definition while preserving each invocation and target list', () => {
    const source = document({
      TaskListTemplate: [taskList('outer', [add('first'), { ...include('child'), ParamTarget: alias('primary') }, include('child'), add('last')])],
      GlobalTemplates: [taskList('child', [add('inner')])],
    });
    const scope = new TaskTemplateSourceScope([source.at('/TaskListTemplate'), source.at('/GlobalTemplates')]);
    const input = call({ ...include('outer'), ParamTarget: alias('group') });
    const compiled = compileTaskTemplateFragment(input, scope, bindings);
    expect(compiled.templates.map(template => template.sourceRef?.pointer)).toEqual(['/GlobalTemplates/0', '/TaskListTemplate/0']);
    expect(compiled.records.filter(record => record.source.pointer === '/GlobalTemplates/0/TaskList/0')).toHaveLength(1);

    const engine = new BattleEngine({
      entities, initial: ['source', 'rival', 'rival'], templates: compiled.templates,
      abilities: [{ id: 'entry', tasks: [compiled.call,
        { type: 'damage', target: { kind: 'selected' }, amount: { kind: 'literal', value: 1 } }] }],
      modifiers: [{ id: 'first' }, { id: 'inner', stacking: 'independent' }, { id: 'last' }],
    });
    engine.request({ actor: 'e1', kind: 'insertAbility', ability: 'entry', targets: ['e3'] });
    expect(engine.run()).toEqual({ kind: 'stalled' });
    const added = engine.trace().filter(event => event.type === 'modifierAdded');
    expect(added.map(({ target, data }) => [data.definitionId, target])).toEqual([
      ['first', 'e2'], ['first', 'e3'], ['inner', 'e2'], ['inner', 'e2'], ['inner', 'e3'], ['last', 'e2'], ['last', 'e3'],
    ]);
    const outer = added[0]?.template;
    const nested = added.filter(event => event.data.definitionId === 'inner');
    expect(outer).toMatchObject({ call: input.source, definition: { pointer: '/TaskListTemplate/0' } });
    expect(nested.map(e => e.template?.call?.pointer)).toEqual([
      '/TaskListTemplate/0/TaskList/1', '/TaskListTemplate/0/TaskList/2', '/TaskListTemplate/0/TaskList/2',
    ]);
    expect(nested.map(event => event.template?.parentId)).toEqual([outer?.id, outer?.id, outer?.id]);
    expect(new Set(nested.map(event => event.template?.id)).size).toBe(2);
    expect(nested.every(e => e.sourceRef?.pointer === '/GlobalTemplates/0/TaskList/0')).toBe(true);
    const damage = engine.trace().filter(event => event.type === 'damage');
    expect(damage).toMatchObject([{ target: 'e3' }]);
    expect(damage[0]).not.toHaveProperty('template');
  });

  it.each([
    [include('missing'), [], 'missing-symbol', '/Name'],
    [include('t'), [taskList('t', []), taskList('t', [])], 'ambiguous-symbol', '/Name'],
    [include('t'), [taskList('t', [include('t')])], 'reference-cycle', '/0/TaskList/0/Name'],
    [include('t'), [taskList('t', [include('u')]), taskList('u', [include('t')])], 'reference-cycle', '/1/TaskList/0/Name'],
    [{ ...include('t'), DynamicValues: {} }, [taskList('t', [])], 'unsupported-field', '/DynamicValues'],
    [include('t'), [{ ...taskList('t', []), DynamicStrings: {} }], 'unsupported-field', '/0/DynamicStrings'],
    [include('t'), [taskList('t', [{ $type: 'RPG.GameCore.UnknownTask' }])], 'unsupported-type', '/0/TaskList/0/$type'],
  ] as const)('reports invalid links and unsupported subgraphs before returning any IR %#', (root, list, code, pointer) => {
    const scope = new TaskTemplateSourceScope([document(list).at()]);
    expect(() => compileTaskTemplateFragment(call(root), scope)).toThrow(expect.objectContaining({
      diagnostic: expect.objectContaining({ code, source: expect.objectContaining({ pointer }) }),
    }));
  });

  it('rejects duplicate containers and mixing source revisions', () => {
    const container = document([taskList('t', [])]).at();
    expect(() => new TaskTemplateSourceScope([container, container])).toThrow(/supplied twice/);
    const different = document([], 'original/new.json', 'v2').at();
    expect(() => new TaskTemplateSourceScope([container, different])).toThrow(/must share a revision/);
    const scope = new TaskTemplateSourceScope([container]);
    expect(() => compileTaskTemplateFragment(call(include('t'), 'v2'), scope)).toThrow(expect.objectContaining({
      diagnostic: expect.objectContaining({ code: 'invalid-shape', source: expect.objectContaining({ revision: 'v2', pointer: '/Name' }) }),
    }));
  });

  it('deduplicates same-bound calls and keeps separately bound definitions composable', () => {
    const source = document([taskList('mark', [add('first')])]).at();
    const scope = new TaskTemplateSourceScope([source]);
    const first = call({ ...include('mark'), ParamTarget: alias('primary') });
    const last = document(include('mark'), 'original/another-call.json').at();
    const batch = compileTaskTemplateFragments([first, last], scope, bindings);
    expect(batch.templates).toHaveLength(1);
    expect(batch.calls.map(task => task.template)).toEqual([batch.templates[0]?.id, batch.templates[0]?.id]);
    expect(batch.records.filter(record => record.source.file === source.source.file && record.domain === 'task')).toHaveLength(1);
    expect(compileTaskTemplateFragment(last, scope, bindings).call.template).toBe(batch.templates[0]?.id);
    const alternate = compileTaskTemplateFragment(last, scope, { ...bindings, modifiers: { first: 'last' } });
    expect(alternate.call.template).not.toBe(batch.templates[0]?.id);
    const engine = new BattleEngine({ entities, initial: ['source', 'rival'],
      templates: [...batch.templates, ...alternate.templates],
      abilities: [{ id: 'entry', tasks: [batch.calls[0]!, alternate.call] }], modifiers: [{ id: 'first' }, { id: 'last' }],
    });
    engine.request({ actor: 'e1', kind: 'insertAbility', ability: 'entry', targets: ['e2'] });
    expect(engine.run().kind).toBe('stalled');
    expect(engine.snapshot().modifiers.map(modifier => modifier.definitionId)).toEqual(['first', 'last']);
  });

  it('cancels with the owning ability targets while recording the failing template invocation', () => {
    const self = { kind: 'self' } as const;
    const selected = { kind: 'selected' } as const;
    const literal = (value: number) => ({ kind: 'literal', value } as const);
    const sourceRef = call(include('retarget')).source;
    const engine = new BattleEngine({
      entities, initial: ['source', 'source', 'rival'],
      templates: [{ id: 'retarget', parameters: [], tasks: [
        { type: 'damage', target: self, amount: literal(10) },
        { type: 'damage', target: selected, amount: literal(9) },
      ] }],
      abilities: [{ id: 'entry', tasks: [{ type: 'template', template: 'retarget', args: {}, targets: { kind: 'enemies' }, sourceRef }],
        onCancel: [{ type: 'damage', target: selected, amount: literal(1) }],
      }],
    });
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'entry', targets: ['e2'] });
    expect(engine.run().kind).toBe('stalled');
    expect(engine.snapshot().entities.map(entity => entity.health?.hp)).toEqual([0, 9, 10]);
    const trace = engine.trace();
    const cancelled = trace.find(event => event.type === 'abilityCancelled');
    expect(cancelled).toMatchObject({ targets: ['e2'], template: { call: sourceRef } });
    const cleanup = trace.find(event => event.type === 'damage' && event.target === 'e2');
    expect(cleanup).toMatchObject({ causeId: cancelled?.id, targets: ['e2'] });
    expect(cleanup).not.toHaveProperty('template');
  });

  it.each(['x', [1], [''], Array(1)])('rejects malformed authored runtime template parameters %#', value => {
    const template: TaskListTemplate = { id: 'broken', parameters: value as readonly string[], tasks: [] };
    expect(() => new BattleEngine({ entities, initial: [], abilities: [], templates: [template] })).toThrow(/Invalid parameters in template/);
  });
});
