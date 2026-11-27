import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AdapterError, type AdapterCode, type ArithmeticExpression, expectArray, expectNumber, expectNumberText, expectObject, expectString,
  readPostfix, SourceAdapter, SourceDocument, SourceNumber, type SourceNode, SymbolTable,
} from '../src/adapter.js';

type Shape =
  | { readonly kind: 'adjust'; readonly delta: number }
  | { readonly kind: 'group'; readonly children: readonly Shape[] }
  | { readonly kind: 'formula'; readonly expression: ArithmeticExpression };

interface Domains { effect: Shape }

function adapter(symbols?: SymbolTable) {
  return new SourceAdapter<Domains>({
    effect: {
      validate: (value): value is Shape => value !== null && typeof value === 'object' && 'kind' in value
        && ['adjust', 'group', 'formula'].includes(String(value.kind)),
      converters: {
        Adjust: {
          fields: { required: ['delta'], optional: ['comment'] },
          method: { kind: 'normalized' },
          convert: ctx => {
            const comment = ctx.optional('comment');
            if (comment) {
              expectString(comment);
              ctx.ignoreField('comment', 'Author annotation');
            }
            return { kind: 'adjust', delta: expectNumber(ctx.field('delta')) };
          },
        },
        Group: {
          fields: { required: ['members'] },
          method: { kind: 'direct' },
          convert: ctx => {
            const children: Shape[] = [];
            for (const member of expectArray(ctx.field('members'))) {
              const converted = ctx.convert('effect', member);
              if (converted.status === 'converted') children.push(converted.value);
            }
            return { kind: 'group', children };
          },
        },
        Alias: {
          fields: { required: ['name'] },
          method: { kind: 'normalized', reason: 'Resolve alias in its definition namespace' },
          convert: ctx => {
            const target = ctx.reference('effect', 'effects', ctx.field('name'));
            if (target.status === 'ignored') throw new TypeError('Alias must resolve to an effect');
            return target.value;
          },
        },
        Formula: {
          fields: { required: ['program'] },
          method: { kind: 'inferred', reason: 'Fixture arithmetic instruction contract' },
          convert: ctx => ({ kind: 'formula', expression: readPostfix(ctx.field('program'), ctx.parameter) }),
        },
      },
      visual: {
        Flash: {
          fields: { required: ['style'] },
          reason: 'Visual metadata only in this original example format',
          validate: node => typeof expectObject(node).style === 'string',
        },
      },
    },
  }, symbols ? { symbols } : {});
}

function source(value: unknown, file = 'fixtures/original.json', revision = 'fixture-v1'): SourceNode {
  return SourceDocument.parse(file, revision, JSON.stringify(value)).at();
}

function rejects(run: () => unknown, code: AdapterCode, pointer: string): void {
  let failure: unknown;
  try {
    run();
  } catch (error) {
    failure = error;
  }
  expect(failure).toBeInstanceOf(AdapterError);
  expect(failure).toMatchObject({ diagnostic: { code, source: { pointer } } });
}

describe('strict source loading', () => {
  it('keeps canonical JSON Pointers, revisions and literal property names', () => {
    const document = SourceDocument.parse('fixtures/input.json', 'fixture-v1', '{"a/~b":[true,null,{"":42}],"__proto__":5}');
    expect(document.at('/a~1~0b/2/')).toEqual({
      source: { file: 'fixtures/input.json', revision: 'fixture-v1', pointer: '/a~1~0b/2/' },
      value: 42,
    });
    expect(document.at('/__proto__').value).toBe(5);
    expect(Object.getPrototypeOf(document.at().value)).toBe(null);
    expect(Object.isFrozen(document.at('/a~1~0b').value)).toBe(true);
    rejects(() => document.at('/a~1~0b/01'), 'invalid-pointer', '/a~1~0b/01');
    rejects(() => document.at('/a~2b'), 'invalid-pointer', '/a~2b');
    rejects(() => document.at('/toString'), 'invalid-pointer', '/toString');
  });

  it('detects duplicates after string decoding and diagnoses malformed/oversized JSON', () => {
    rejects(() => SourceDocument.parse('fixture.json', 'r', '{"a":{"k":1,"\\u006b":2}}'), 'duplicate-key', '/a/k');
    rejects(() => SourceDocument.parse('fixture.json', 'r', '{"bad":[1,]}'), 'invalid-json', '/bad/1');
    rejects(() => SourceDocument.parse('fixture.json', 'r', '{"bad":1e999}'), 'invalid-json', '/bad');
    rejects(() => SourceDocument.parse('fixture.json', 'r', '[1,2]', { maxNodes: 2 }), 'source-limit', '/1');
    rejects(() => SourceDocument.parse('fixture.json', 'r', '[[0]]', { maxDepth: 1 }), 'source-limit', '/0/0');
    rejects(() => SourceDocument.parse('fixture.json', 'r', '"é"', { maxBytes: 3 }), 'source-limit', '');
  });

  it('reads bounded UTF-8 files inside one source root and rejects escaping paths', () => {
    const dir = mkdtempSync(join(tmpdir(), 'source-adapter-'));
    try {
      const root = join(dir, 'root');
      mkdirSync(root);
      writeFileSync(join(root, 'data.json'), '{"n":1}');
      writeFileSync(join(root, 'invalid.json'), Buffer.from([0xc3, 0x28]));
      writeFileSync(join(dir, 'outside.json'), '{}');
      symlinkSync(join(dir, 'outside.json'), join(root, 'jump.json'));
      expect(SourceDocument.load(root, 'data.json', 'r').at('/n').value).toBe(1);
      rejects(() => SourceDocument.load(root, 'data.json', 'r', { maxBytes: 3 }), 'source-limit', '');
      rejects(() => SourceDocument.load(root, 'invalid.json', 'r'), 'source-read', '');
      rejects(() => SourceDocument.load(root, 'jump.json', 'r'), 'source-path', '');
      rejects(() => SourceDocument.load(root, '../outside.json', 'r'), 'source-path', '');
      rejects(() => SourceDocument.load(root, join(root, 'data.json'), 'r'), 'source-path', '');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('domain conversion and provenance', () => {
  it('normalizes equivalent original shapes in separate documents through one registry', () => {
    const first = source({ $type: 'Adjust', delta: 2, comment: 'Demo' }, 'source-a/shape.json', 'shape-a1');
    const second = source({ $type: 'Group', members: [{ $type: 'Flash', style: 'round' }, { $type: 'Adjust', delta: -2 }] },
      'source-b/shape.json', 'shape-b1');
    expect(adapter().convert('effect', first)).toEqual({
      status: 'converted', value: { kind: 'adjust', delta: 2 },
      records: [
        { source: { ...first.source, pointer: '/comment' }, domain: 'effect', type: 'Adjust', ignored: 'field', reason: 'Author annotation' },
        { source: first.source, domain: 'effect', type: 'Adjust', method: { kind: 'normalized' } },
      ],
    });
    expect(adapter().convert('effect', second)).toMatchObject({
      status: 'converted', value: { kind: 'group', children: [{ kind: 'adjust', delta: -2 }] },
      records: [
        { source: { ...second.source, pointer: '/members/0' }, ignored: 'visual' },
        { source: { ...second.source, pointer: '/members/1' }, method: { kind: 'normalized' } },
        { source: second.source, method: { kind: 'direct' } },
      ],
    });
  });

  it('rejects unknown types, inherited names and unexpected fields in every shape', () => {
    const cases: readonly [unknown, AdapterCode, string][] = [
      [{ $type: 'UnknownFx' }, 'unsupported-type', '/$type'],
      [{ $type: 'toString' }, 'unsupported-type', '/$type'],
      [{ $type: 'Adjust', delta: 2, extra: 1 }, 'unsupported-field', '/extra'],
      [{ $type: 'Adjust', delta: '2' }, 'invalid-shape', '/delta'],
      [{ $type: 'Adjust' }, 'invalid-shape', '/delta'],
      [{ $type: 'Flash', style: 'x', extra: 2 }, 'unsupported-field', '/extra'],
      [{ $type: 'Flash', style: { $type: 'UnknownFx' } }, 'unsupported-field', ''],
      [{ $type: 'Group', members: [{ $type: 'Unknown' }] }, 'unsupported-type', '/members/0/$type'],
    ];
    for (const [node, code, pointer] of cases) rejects(() => adapter().convert('effect', source(node)), code, pointer);
  });

  it('rejects silent field drops and independently validates converter output', () => {
    const broken = new SourceAdapter<{ scalar: number }>({
      scalar: {
        validate: (value): value is number => typeof value === 'number' && Number.isFinite(value),
        converters: {
          Drop: { fields: { required: ['value'] }, method: { kind: 'normalized' }, convert: () => 0 },
          Nan: { fields: {}, method: { kind: 'direct' }, convert: () => NaN },
        },
      },
    });
    rejects(() => broken.convert('scalar', source({ $type: 'Drop', value: 3 })), 'unsupported-field', '/value');
    rejects(() => broken.convert('scalar', source({ $type: 'Nan' })), 'invalid-output', '');
  });

  it('bounds work across nested conversions', () => {
    const bounded = new SourceAdapter<{ n: number }>({
      n: {
        validate: (value): value is number => typeof value === 'number',
        converters: {
          List: {
            fields: { required: ['items'] },
            method: { kind: 'normalized' },
            convert: ctx => expectArray(ctx.field('items')).map(entry => ctx.convert('n', entry)).length,
          },
          Unit: { fields: {}, method: { kind: 'direct' }, convert: () => 1 },
        },
      },
    }, { maxConversions: 2 });
    rejects(() => bounded.convert('n', source({ $type: 'List', items: [{ $type: 'Unit' }, { $type: 'Unit' }] })),
      'source-limit', '/items/1');
  });

  it('resolves stable lexical and absolute symbols across file scopes and rejects cycles', () => {
    const symbols = new SymbolTable();
    const outer = source({ $type: 'Adjust', delta: 1 }, 'alpha.json');
    const inner = source({ $type: 'Adjust', delta: 3 }, 'beta.json');
    const alias = (name: string) => source({ $type: 'Alias', name }, 'ref.json');
    expect(symbols.define('effects', [], 'spark', outer)).toBe('::spark');
    expect(symbols.define('effects', ['local'], 'spark', inner)).toBe('::local::spark');
    symbols.define('effects', ['local'], 'cycle', alias('cycle'));
    symbols.define('other', [], 'spark', source({ $type: 'Adjust', delta: 7 }));
    const converted = adapter(symbols);
    expect(converted.convert('effect', alias('spark'), { scope: ['local', 'child'] })).toMatchObject({
      status: 'converted', value: { kind: 'adjust', delta: 3 },
      records: [{ source: inner.source }, { source: alias('spark').source }],
    });
    expect(converted.convert('effect', alias('::spark'), { scope: ['local'] }))
      .toMatchObject({ status: 'converted', value: { kind: 'adjust', delta: 1 } });
    rejects(() => symbols.define('effects', ['local'], 'spark', inner), 'duplicate-symbol', '');
    rejects(() => converted.convert('effect', alias('missing')), 'missing-symbol', '/name');
    rejects(() => converted.convert('effect', alias('cycle'), { scope: ['local'] }), 'reference-cycle', '');
  });

  it('binds named parameters and locates unsupported opcodes and arity errors', () => {
    const run = (program: readonly unknown[], parameters?: Readonly<Record<string, number>>) =>
      adapter().convert('effect', source({ $type: 'Formula', program }), parameters ? { parameters } : {});
    const input = [
      { opcode: 'parameter', name: 'base' },
      { opcode: 'constant', value: 2 },
      { opcode: 'multiply' },
    ];
    expect(run(input, { base: 3 })).toMatchObject({
      status: 'converted',
      value: { kind: 'formula', expression: {
        kind: 'binary', operator: 'multiply', source: { pointer: '/program/2/opcode' },
        left: { kind: 'number', value: 3, source: { pointer: '/program/0/name' } },
        right: { kind: 'number', value: 2, source: { pointer: '/program/1/value' } },
      } },
      records: [{ method: { kind: 'inferred' } }],
    });
    rejects(() => run(input), 'missing-parameter', '/program/0/name');
    rejects(() => readPostfix(source(input), () => 1, 1), 'source-limit', '/2');
    rejects(() => run([{ opcode: 'unknown' }]), 'unsupported-opcode', '/program/0/opcode');
    rejects(() => run([{ opcode: 'add' }]), 'invalid-shape', '/program/0');
    rejects(() => run([{ opcode: 'constant', value: 2, extra: 3 }]), 'unsupported-field', '/program/0/extra');
    rejects(() => run([{ opcode: 'constant', value: 2 }, { opcode: 'constant', value: 3 }]), 'invalid-shape', '/program');
  });
});

it('optionally retains out-of-range numbers without letting them enter a numeric converter', () => {
  const file = 'samples/wide-numeric.json';
  const source = SourceDocument.parse(file, 'v1', '{"hash":9007199254740993,"small":1e-9999,"normal":3.5}', {
    numberMode: 'retain-lexemes',
  });
  expect(expectNumberText(source.at('/hash'))).toBe('9007199254740993');
  expect(expectNumberText(source.at('/small'))).toBe('1e-9999');
  expect(expectNumber(source.at('/normal'))).toBe(3.5);
  rejects(() => expectNumber(source.at('/hash')), 'invalid-shape', '/hash');
  rejects(() => expectObject(source.at('/hash')), 'invalid-shape', '/hash');
  rejects(() => source.at('/hash/lexeme'), 'invalid-pointer', '/hash/lexeme');
  expect(() => SourceNumber.retained('invalid')).toThrow(/Invalid JSON numeric lexeme/);
});
