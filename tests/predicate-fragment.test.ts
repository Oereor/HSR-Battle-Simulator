import { describe, expect, it } from 'vitest';
import {
  BattleEngine, compilePredicateFragment, compileTaskTemplateFragment, SourceDocument, TaskTemplateSourceScope,
  type PredicateFragmentBindings, type Scalar, type Task,
} from '../src/index.js';

const type = (name: string) => 'RPG.GameCore.' + name;
const fixed = (Value: number) => ({ IsDynamic: false, FixedValue: { Value } });
const alias = (Alias: string) => ({ $type: type('TargetAlias'), Alias });
const comparison = (CompareType: string, CompareValue = fixed(3)) => ({
  $type: type('ByCompareDynamicValue'), CompareType, CompareValue, DynamicKey: { Value: 'Counter' },
});
const mark = (name: string) => ({ type: 'setPhase', phase: name }) as const;
const input = (raw: unknown) => SourceDocument.parse('original/predicates.json', 'v1', JSON.stringify({ rule: raw })).at('/rule');
const lexical: PredicateFragmentBindings = {
  policy: 'projectVariable', variables: new Map([['Counter', { scope: 'execution', name: 'count' }]]),
};
const entity: PredicateFragmentBindings = {
  policy: 'projectVariable', entityVariables: true, variables: new Map([['Counter', { scope: 'entity', name: 'count' }]]),
  targetAliases: { recipient: { kind: 'selected' } },
};
const scopedChoice = { ...comparison('Equal'), ContextScope: 'TargetEntity', TargetType: alias('recipient') };

function run(task: Task, count: Scalar, targets: readonly string[] = ['e2']) {
  const engine = new BattleEngine({
    entities: [
      { id: 'host', kind: 'avatar', team: 'allies', hp: 20 },
      { id: 'dummy', kind: 'monster', team: 'enemies', hp: 20, variables: { count } },
    ],
    initial: ['host', 'dummy', 'dummy'], abilities: [{ id: 'try', variables: { count }, tasks: [task] }],
  });
  engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'try', targets });
  return engine;
}

function branch(raw: unknown, bindings = lexical): Task {
  const source = input(raw);
  const result = compilePredicateFragment(source, bindings);
  if (result.status !== 'converted') throw new Error('Expected a converted predicate');
  return { type: 'if', predicate: result.value, then: [mark('pass')], else: [mark('fail')], sourceRef: source.source };
}

describe('numeric variable predicates', () => {
  it.each([
    ['Equal', [false, true, false]], ['NotEqual', [true, false, true]], ['Less', [true, false, false]],
    ['LessEqual', [true, true, false]], ['Greater', [false, false, true]], ['GreaterEqual', [false, true, true]],
  ] as const)('executes %s below, at, and above the boundary', (operator, expects) => {
    const task = branch(comparison(operator));
    expects.forEach((pass, i) => {
      const engine = run(task, i + 2);
      expect(engine.run().kind).toBe('stalled');
      expect(engine.snapshot().phase).toBe(pass ? 'pass' : 'fail');
    });
  });

  it('requires a numeric value for equality, while authored scalar equality still accepts booleans', () => {
    const guarded = run(branch(comparison('Equal')), true);
    expect(() => guarded.run()).toThrow(expect.objectContaining({
      message: 'Expected numeric expression', diagnostic: expect.objectContaining({
        context: expect.objectContaining({ sourceRef: input(comparison('Equal')).source }),
      }),
    }));
    const authored = run({ type: 'if', predicate: {
      kind: 'compare', op: 'eq', left: { kind: 'var', scope: 'execution', name: 'count' }, right: { kind: 'literal', value: true },
    }, then: [mark('yes')] }, true);
    expect(authored.run().kind).toBe('stalled');
    expect(authored.snapshot().phase).toBe('yes');
  });

  it('honors the target for both entity and lexical slots', () => {
    const entityTask = branch(scopedChoice, entity);
    const valid = run(entityTask, 3);
    expect(valid.run().kind).toBe('stalled');
    expect(valid.snapshot().phase).toBe('pass');
    for (const targets of [[], ['e2', 'e3']]) {
      const invalid = run(entityTask, 3, targets);
      expect(() => invalid.run()).toThrow(/Expected exactly one target/);
    }
    const explicitTarget = branch({ ...comparison('Equal'), TargetType: alias('recipient') }, {
      ...lexical, targetAliases: entity.targetAliases!,
    });
    const owner = run(explicitTarget, 3, ['e1']);
    expect(owner.run().kind).toBe('stalled');
    expect(owner.snapshot().phase).toBe('pass');
    expect(() => run(explicitTarget, 3).run()).toThrow(/Variable target does not match execution scope owner/);
  });

  it('short-circuits ordered logical groups before accessing unavailable slots', () => {
    const unavailable = { ...comparison('Equal'), DynamicKey: 'Missing' };
    const bindings: PredicateFragmentBindings = { ...lexical, variables: new Map([
      ...lexical.variables!, ['Missing', { scope: 'modifier', name: 'unavailable' }],
    ]) };
    const negative = { $type: type('ByNot'), Predicate: comparison('Equal') };
    const all = { $type: type('ByAnd'), PredicateList: [negative, unavailable] };
    const any = { $type: type('ByAny'), PredicateList: [comparison('Equal'), unavailable] };
    for (const [condition, outcome] of [[all, 'fail'], [any, 'pass']] as const) {
      const execution = run(branch(condition, bindings), 3);
      expect(execution.run().kind).toBe('stalled');
      expect(execution.snapshot().phase).toBe(outcome);
    }
    expect(() => run(branch(any, bindings), 2).run()).toThrow(/Unavailable variable scope modifier/);
  });

  it.each([
    [{ ...scopedChoice, TargetType: undefined }, entity, 'invalid-shape', '/rule/TargetType'],
    [scopedChoice, lexical, 'unsupported-field', '/rule/ContextScope'],
    [{ ...comparison('Equal'), ContextScope: 'ContextCaster' }, lexical, 'unsupported-field', '/rule/ContextScope'],
    [{ ...comparison('Equal'), Inverse: true }, lexical, 'unsupported-field', '/rule/Inverse'],
    [{ ...comparison('Equal'), CompareType: undefined }, lexical, 'invalid-shape', '/rule/CompareType'],
    [comparison('Approximate'), lexical, 'unsupported-field', '/rule/CompareType'],
    [{ ...comparison('Equal'), DynamicKey: { Custom: true, Key: 12 } }, lexical, 'unsupported-field', '/rule/DynamicKey/Custom'],
    [{ $type: type('ByAnd'), PredicateList: [] }, lexical, 'invalid-shape', '/rule/PredicateList'],
    [{ $type: type('ByAny'), PredicateList: [comparison('Equal'), { $type: type('Other') }] }, lexical,
      'unsupported-type', '/rule/PredicateList/1/$type'],
  ] as const)('reports precise source diagnostics %#', (raw, bindings, code, pointer) => {
    expect(() => compilePredicateFragment(input(raw), bindings)).toThrow(expect.objectContaining({
      diagnostic: expect.objectContaining({ code, source: expect.objectContaining({ pointer }) }),
    }));
  });

  it('requires explicitly bound numeric Postfix operands with original pointer and byte offset', () => {
    const raw = { ...comparison('Equal'), CompareValue: {
      IsDynamic: true, PostfixExpr: { OpCodes: 'AQAR', FixedValues: [], DynamicHashes: [42] },
    } };
    expect(() => compilePredicateFragment(input(raw), lexical)).toThrow(expect.objectContaining({
      diagnostic: expect.objectContaining({ code: 'missing-parameter', byteOffset: 0,
        source: expect.objectContaining({ pointer: '/rule/CompareValue/PostfixExpr/DynamicHashes/0' }) }),
    }));
    const task = branch(raw, { ...lexical, parameters: new Map([[42, { scope: 'execution', name: 'count' }]]) });
    const engine = run(task, 9);
    expect(engine.run().kind).toBe('stalled');
    expect(engine.snapshot().phase).toBe('pass');
  });
});

describe('converted conditional template', () => {
  const add = (Value: string) => ({ $type: type('AddModifier'), ModifierName: { Value }, TargetType: alias('recipient') });
  const conditional = { $type: type('PredicateTaskList'), Predicate: scopedChoice, SuccessTaskList: [add('win')], FailedTaskList: [add('loss')] };
  function link(task: unknown) {
    const doc = SourceDocument.parse('original/conditional-template.json', 'v1', JSON.stringify({
      call: { $type: type('IncludeTaskListTemplate'), Name: 'choice' }, templates: [{ Name: 'choice', TaskList: [task] }],
    }));
    return compileTaskTemplateFragment(doc.at('/call'), new TaskTemplateSourceScope([doc.at('/templates')]), {
      predicates: entity, targetAliases: entity.targetAliases!, modifiers: { win: 'green', loss: 'red' },
    });
  }

  it('links both source branches and runs exactly the selected one', () => {
    const compiled = link(conditional);
    expect(compiled.records.filter(record => record.domain === 'predicate').map(record => record.source.pointer))
      .toEqual(['/templates/0/TaskList/0/Predicate']);
    const engine = new BattleEngine({
      entities: [{ id: 'host', kind: 'avatar', team: 'allies', hp: 20 },
        { id: 'one', kind: 'monster', team: 'enemies', hp: 20, variables: { count: 3 } },
        { id: 'two', kind: 'monster', team: 'enemies', hp: 20, variables: { count: 7 } }],
      initial: ['host', 'one', 'two'], abilities: [{ id: 'try', tasks: [compiled.call] }],
      templates: compiled.templates, modifiers: [{ id: 'green' }, { id: 'red' }],
    });
    for (const target of ['e2', 'e3']) {
      engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'try', targets: [target] });
      expect(engine.run().kind).toBe('stalled');
    }
    expect(engine.trace().filter(event => event.type === 'modifierAdded')
      .map(event => [event.target, event.data.definitionId, event.sourceRef?.pointer])).toEqual([
      ['e2', 'green', '/templates/0/TaskList/0/SuccessTaskList/0'],
      ['e3', 'red', '/templates/0/TaskList/0/FailedTaskList/0'],
    ]);
  });

  it('diagnoses an unsupported effect even in the branch a probe would skip', () => {
    expect(() => link({ ...conditional, FailedTaskList: [{ $type: type('Unknown') }] })).toThrow(expect.objectContaining({
      diagnostic: expect.objectContaining({ code: 'unsupported-type',
        source: expect.objectContaining({ pointer: '/templates/0/TaskList/0/FailedTaskList/0/$type' }) }),
    }));
  });
});
