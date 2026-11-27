import { describe, expect, it } from 'vitest';
import { AdapterError, BattleEngine, compileModifierTaskFragment, SourceDocument, type Task } from '../src/index.js';

const alias = { $type: 'RPG.GameCore.TargetAlias', Alias: 'sample' };
const add = { $type: 'RPG.GameCore.AddModifier', ModifierName: { Value: 'tag' }, TargetType: alias };
const remove = { $type: 'RPG.GameCore.RemoveSelfModifier' };
const bindings = { targetAliases: { sample: { kind: 'selected' } }, modifiers: { tag: '::test::marker' } } as const;
const source = (task: unknown) => SourceDocument.parse('sample/fragment.json', 'v3', JSON.stringify([task])).at('/0');

function executable(result: ReturnType<typeof compileModifierTaskFragment>): Task {
  if (result.status !== 'converted') throw new Error('Expected task conversion');
  return result.value;
}

describe('modifier task fragments', () => {
  it('compiles literal names and nested targets in one conversion with source records', () => {
    const input = source({ ...add,
      TargetType: { $type: 'RPG.GameCore.TargetConcat', Targets: [alias, alias] },
    });
    const result = compileModifierTaskFragment(input, bindings);
    expect(executable(result)).toEqual({
      type: 'addModifier', modifier: '::test::marker',
      target: { kind: 'union', from: [{ kind: 'selected' }, { kind: 'selected' }] }, sourceRef: input.source,
    });
    expect(result.records.map(({ domain, source }) => [domain, source.pointer])).toEqual([
      ['target', '/0/TargetType/Targets/0'], ['target', '/0/TargetType/Targets/1'], ['target', '/0/TargetType'], ['task', '/0'],
    ]);
    expect(compileModifierTaskFragment(source(remove))).toMatchObject({
      status: 'converted', value: { type: 'removeSelfModifier', sourceRef: { pointer: '/0' } },
      records: [{ domain: 'task', method: { kind: 'inferred' } }],
    });
  });

  it.each([
    [add, {}, 'missing-symbol', '/0/ModifierName/Value'],
    [add, { modifiers: { tag: '::test::marker' } }, 'missing-symbol', '/0/TargetType/Alias'],
    [add, { ...bindings, modifiers: { tag: '' } }, 'invalid-output', '/0/ModifierName/Value'],
    [{ ...add, Chance: 1 }, bindings, 'unsupported-field', '/0/Chance'],
    [{ ...add, ModifierName: { Value: 'tag', 'Shadow/Key': 'other' } }, bindings, 'unsupported-field', '/0/ModifierName/Shadow~1Key'],
    [{ ...add, ModifierName: {} }, bindings, 'invalid-shape', '/0/ModifierName/Value'],
    [{ ...add, ModifierName: 'tag' }, bindings, 'invalid-shape', '/0/ModifierName'],
    [{ $type: add.$type, ModifierName: 'tag' }, bindings, 'invalid-shape', '/0/TargetType'],
    [{ ...remove, MuteVisualStateRecover: false }, bindings, 'unsupported-field', '/0/MuteVisualStateRecover'],
  ] as const)('reports malformed or unsupported fields at their original pointers %#', (node, options, code, pointer) => {
    expect(() => compileModifierTaskFragment(source(node), options)).toThrow(expect.objectContaining({
      name: AdapterError.name, diagnostic: expect.objectContaining({ code, source: { file: 'sample/fragment.json', revision: 'v3', pointer } }),
    }));
  });

  it('rejects computed modifier bindings without evaluating them', () => {
    let reads = 0;
    const modifiers = { get tag() { reads++; return '::test::marker'; } };
    expect(() => compileModifierTaskFragment(source(add), { ...bindings, modifiers })).toThrow(expect.objectContaining({
      diagnostic: expect.objectContaining({ code: 'invalid-output', source: expect.objectContaining({ pointer: '/0/ModifierName/Value' }) }),
    }));
    expect(reads).toBe(0);
  });

  it.each([
    [executable(compileModifierTaskFragment(source(remove))), 'No current modifier'],
    [executable(compileModifierTaskFragment(source(add), bindings)), 'Unknown modifier ::test::marker'],
  ] as const)('fails with source provenance on missing runtime context or definition %#', (task, message) => {
    const engine = new BattleEngine({
      entities: [
        { id: 'actor', kind: 'avatar', team: 'allies', hp: 10 },
        { id: 'target', kind: 'monster', team: 'enemies', hp: 10 },
      ],
      initial: ['actor', 'target'], abilities: [{ id: 'probe', tasks: [task] }],
    });
    engine.request({ actor: 'e1', kind: 'insertAbility', ability: 'probe' });
    expect(() => engine.run()).toThrow(expect.objectContaining({ message, diagnostic: expect.objectContaining({
      code: 'execution', context: expect.objectContaining({ sourceRef: task.sourceRef }),
    }) }));
    expect(engine.snapshot().modifiers).toEqual([]);
  });
});
