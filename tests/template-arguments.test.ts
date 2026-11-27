import { describe, expect, it } from 'vitest';
import { BattleEngine, compileTemplateArguments, scopeNames, SourceDocument, type PostfixBinding } from '../src/index.js';

const fixed = (Value: number) => ({ IsDynamic: false, FixedValue: { Value } });
const postfix = (bytes: readonly number[], DynamicHashes: number[]) => ({ IsDynamic: true,
  PostfixExpr: { OpCodes: Buffer.from(bytes).toString('base64'), FixedValues: [], DynamicHashes },
});
const input = (value: unknown) => SourceDocument.parse('authored/arguments.json', 'v1', JSON.stringify({ DynamicValues: value })).at('/DynamicValues');

describe('template scalar arguments', () => {
  it('executes mixed Postfix inputs in the caller scopes and preserves the outer template parameter', () => {
    const args = compileTemplateArguments(input({
      'Explicit/Rate': fixed(2), Input: postfix([0x01, 0x00, 0x01, 0x01, 0x04, 0x11], [-9, 8]),
    }), new Map([['Explicit/Rate', 'rate'], ['Input', 'scopedValue']]), new Map<number, PostfixBinding>([
      [-9, { scope: 'template', name: 'parent' }], [8, 'power'],
    ]));
    expect(args.parameters).toEqual(['rate', 'scopedValue']);
    expect(args.records.map(({ value }) => value.pointer)).toEqual([
      '/DynamicValues/Explicit~1Rate/FixedValue/Value', '/DynamicValues/Input/PostfixExpr',
    ]);
    expect(args.records[1]?.instructions?.map(step => [step.byteOffset, step.operation])).toEqual([
      [0, 'parameter'], [2, 'parameter'], [4, 'multiply'], [5, 'result'],
    ]);
    const selected = { kind: 'selected' } as const;
    const fromTemplate = (name: string) => ({ kind: 'var', scope: 'template', name }) as const;
    const engine = new BattleEngine({
      entities: [
        { id: 'probe', kind: 'avatar', team: 'allies', hp: 30 }, { id: 'bench', kind: 'monster', team: 'enemies', hp: 30 },
      ],
      initial: ['probe', 'bench'],
      abilities: [{ id: 'move', parameters: { power: 4 }, tasks: [
        { type: 'template', template: 'outer', args: { parent: { kind: 'literal', value: 3 } } },
      ] }],
      templates: [{ id: 'outer', parameters: ['parent'], tasks: [
        { type: 'template', template: 'consumer', args: args.args },
        { type: 'damage', target: selected, amount: fromTemplate('parent') },
      ] }, { id: 'consumer', parameters: args.parameters, tasks: [
        { type: 'damage', target: selected,
          amount: { kind: 'binary', op: '+', left: fromTemplate('rate'), right: fromTemplate('scopedValue') } },
      ] }],
    });
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'move', targets: ['e2'] });
    expect(engine.run().kind).toBe('stalled');
    expect(engine.trace().filter(event => event.type === 'damage').map(event => [event.template?.templateId, event.data.amount]))
      .toEqual([['consumer', 14], ['outer', 3]]);
  });

  it.each([
    [{ gain: fixed(3), 'other/~': fixed(4) }, [['gain', 'delta']], 'unsupported-field', '/DynamicValues/other~1~0'],
    [{}, [['gain', 'delta']], 'invalid-shape', '/DynamicValues/gain'],
    [{ gain: { ...fixed(3), IsDynamic: 'false' } }, [['gain', 'delta']], 'invalid-shape', '/DynamicValues/gain/IsDynamic'],
    [{ gain: { ...fixed(3), PostfixExpr: {} } }, [['gain', 'delta']], 'unsupported-field', '/DynamicValues/gain/PostfixExpr'],
    [{ gain: { IsDynamic: false, FixedValue: { Value: '3' } } }, [['gain', 'delta']], 'invalid-shape', '/DynamicValues/gain/FixedValue/Value'],
    [{ a: fixed(1), b: fixed(2) }, [['a', 'same'], ['b', 'same']], 'duplicate-symbol', '/DynamicValues/b'],
    [{ a: fixed(1) }, [['a', '']], 'invalid-output', '/DynamicValues/a'],
  ] as const)('preserves source diagnostics for argument shape and formal bindings %#', (value, formals, code, pointer) => {
    expect(() => compileTemplateArguments(input(value), new Map<string, string>(formals))).toThrow(expect.objectContaining({
      diagnostic: expect.objectContaining({ code, source: { file: 'authored/arguments.json', revision: 'v1', pointer } }),
    }));
  });

  it('locates a missing Postfix binding and preserves malformed/opcode diagnostic priority', () => {
    const formals = new Map([['p', 'parameter']]);
    const expression = input({ p: postfix([0x01, 0, 0x11], [8]) });
    expect(() => compileTemplateArguments(expression, formals)).toThrow(expect.objectContaining({
      diagnostic: expect.objectContaining({ code: 'missing-parameter', byteOffset: 0,
        source: expect.objectContaining({ pointer: '/DynamicValues/p/PostfixExpr/DynamicHashes/0' }) }),
    }));
    const invalid = new Map([[8, { scope: 'target', name: 'power' } as unknown as PostfixBinding]]);
    expect(() => compileTemplateArguments(expression, formals, invalid)).toThrow(expect.objectContaining({
      diagnostic: expect.objectContaining({ code: 'invalid-output', byteOffset: 0,
        source: expect.objectContaining({ pointer: '/DynamicValues/p/PostfixExpr/DynamicHashes/0' }) }),
    }));
    expect(() => compileTemplateArguments(input({ p: postfix([0x01, 0, 0x0a], [8]) }), formals, invalid)).toThrow(expect.objectContaining({
      diagnostic: expect.objectContaining({ code: 'unsupported-opcode', byteOffset: 2,
        source: expect.objectContaining({ pointer: '/DynamicValues/p/PostfixExpr/OpCodes' }) }),
    }));
  });

  it('rejects a computed scope binding without evaluating the accessor', () => {
    let reads = 0;
    const binding = { scope: 'execution', get name() { reads++; return 'secret'; } } as const;
    const expression = input({ p: postfix([0x01, 0, 0x11], [8]) });
    expect(() => compileTemplateArguments(expression, new Map([['p', 'value']]), new Map([[8, binding]])))
      .toThrow(expect.objectContaining({ diagnostic: expect.objectContaining({ code: 'invalid-output', byteOffset: 0 }) }));
    expect(reads).toBe(0);
    expect(Object.isFrozen(scopeNames)).toBe(true);
  });

  it('records candidate division when the template argument adapter explicitly enables it', () => {
    const expression = input({ p: postfix([0x01, 0, 0x01, 1, 0x05, 0x11], [8, 9]) });
    const formals = new Map([['p', 'value']]);
    const bindings = new Map([[8, 'left'], [9, 'right']]);
    expect(() => compileTemplateArguments(expression, formals, bindings)).toThrow(/Unsupported|outside the candidate subset/);
    const output = compileTemplateArguments(expression, formals, bindings, { division: 'candidate' });
    expect(output.args.value).toMatchObject({ kind: 'binary', op: '/' });
    expect(output.records[0]?.instructions?.[2]).toMatchObject({ operation: 'divide', byteOffset: 4 });
  });
});
