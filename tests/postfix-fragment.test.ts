import { describe, expect, it } from 'vitest';
import { AdapterError, BattleEngine, compilePostfixFragment, SourceDocument, type Expression } from '../src/index.js';

const example = '/value';
const node = (bytes: readonly number[], fixed: readonly number[] = [], dynamic: readonly number[] = []) =>
  source(Buffer.from(bytes).toString('base64'), fixed.map(Value => ({ Value })), dynamic);
function source(OpCodes: string, FixedValues: unknown[] = [], DynamicHashes: readonly number[] = []) {
  return SourceDocument.parse('fixtures/postfix.json', 'v1', JSON.stringify({
    value: { OpCodes, FixedValues, DynamicHashes },
  })).at(example);
}

function evaluate(expression: Expression, parameters: Record<string, number>): number {
  const b = new BattleEngine({
    entities: [
      { id: 'tester', kind: 'avatar', team: 'allies', hp: 200, energy: { value: 0, max: 200 } },
      { id: 'target', kind: 'monster', team: 'enemies', hp: 200 },
    ],
    initial: ['tester', 'target'],
    abilities: [{ id: 'probe', parameters, tasks: [
      { type: 'resource', target: { kind: 'self' }, resource: { kind: 'energy' }, delta: expression },
    ] }],
  });
  b.request({ kind: 'insertAbility', actor: 'e1', ability: 'probe' });
  expect(b.run().kind).toBe('stalled');
  return b.trace().find(e => e.type === 'resourceChanged')!.data.requested;
}

describe('pinned-data candidate postfix subset', () => {
  it('leaves dynamic evaluation in the ability context and records each operand origin', () => {
    const result = compilePostfixFragment(node([1, 0, 0, 0, 4, 17], [2], [-13]), new Map([[-13, 'input']]));
    expect(evaluate(result.expression, { input: 4 })).toBe(8);
    expect(evaluate(result.expression, { input: 7 })).toBe(14);
    expect(result.instructions.map(i => [i.byteOffset, i.operation, i.source.pointer])).toEqual([
      [0, 'parameter', '/value/DynamicHashes/0'],
      [2, 'fixed', '/value/FixedValues/0/Value'],
      [4, 'multiply', '/value/OpCodes'],
      [5, 'result', '/value/OpCodes'],
    ]);
  });

  it('treats an opcode-shaped index as an operand byte', () => {
    const fixed = Array.from({ length: 18 }, (_, i) => i);
    const result = compilePostfixFragment(node([0, 0x11, 0x11], fixed), new Map());
    expect(result.expression).toEqual({ kind: 'literal', value: 17 });
  });

  it('matches ordinary arithmetic across generated independent inputs', () => {
    const bytes = [1, 0, 1, 1, 3, 0, 0, 4, 1, 2, 2, 17];
    const result = compilePostfixFragment(node(bytes, [3], [-1, 2, -3]), new Map([[-1, 'x'], [2, 'y'], [-3, 'z']]));
    for (let seed = 1; seed <= 32; seed++) {
      const y = seed % 7;
      const x = y + (seed % 11);
      const z = 1 + (seed % 4);
      expect(evaluate(result.expression, { x, y, z }), 'sample ' + seed).toEqual((x - y) * 3 + z);
    }
  });

  it('requires an explicit division choice and preserves noncommutative operand order', () => {
    const input = node([1, 0, 1, 1, 5, 0, 0, 2, 17], [1], [12, -17]);
    const bindings = new Map([[12, 'left'], [-17, 'right']]);
    const diagnostic = expect.objectContaining({ code: 'unsupported-opcode', byteOffset: 4, source: expect.objectContaining({ pointer: '/value/OpCodes' }) });
    expect(() => compilePostfixFragment(input, bindings)).toThrow(expect.objectContaining({ diagnostic }));
    expect(() => compilePostfixFragment(input, bindings, Object.create({ division: 'candidate' })))
      .toThrow(expect.objectContaining({ diagnostic }));
    const compiled = compilePostfixFragment(input, bindings, { division: 'candidate' });
    expect(compiled.instructions[2]).toMatchObject({ operation: 'divide', byteOffset: 4, source: { pointer: '/value/OpCodes' } });
    for (let seed = 1; seed <= 32; seed++) {
      const left = seed * 3 + 1;
      const right = seed % 7 + 2;
      expect(evaluate(compiled.expression, { left, right }), 'sample ' + seed).toBe(left / right + 1);
    }
  });

  it.each([[3, 0], [Number.MAX_VALUE, Number.MIN_VALUE]])('rejects nonfinite candidate division without applying damage %#', (left, right) => {
    const input = node([1, 0, 1, 1, 5, 17], [], [12, -17]);
    const compiled = compilePostfixFragment(input, new Map([[12, 'left'], [-17, 'right']]), { division: 'candidate' });
    const battle = new BattleEngine({
      entities: [
        { id: 'probe', kind: 'avatar', team: 'allies', hp: 20 }, { id: 'gauge', kind: 'monster', team: 'enemies', hp: 20 },
      ],
      initial: ['probe', 'gauge'], abilities: [{ id: 'test', parameters: { left, right }, tasks: [
        { type: 'damage', target: { kind: 'enemies' }, amount: compiled.expression, sourceRef: compiled.source },
      ] }],
    });
    battle.request({ actor: 'e1', kind: 'insertAbility', ability: 'test' });
    expect(() => battle.run()).toThrow(expect.objectContaining({ message: 'Division must be finite', diagnostic: expect.objectContaining({
      context: expect.objectContaining({ sourceRef: input.source }),
    }) }));
    expect(battle.trace().some(event => event.type === 'damage')).toBe(false);
    expect(battle.snapshot().entities[1]?.health?.hp).toBe(20);
  });

  it('still rejects missing bindings, stack underflow and later unknown instructions when division is enabled', () => {
    const options = { division: 'candidate' } as const;
    for (const { input, code, byteOffset } of [
      { input: node([1, 0, 0, 0, 5, 17], [2], [5]), code: 'missing-parameter', byteOffset: 0 },
      { input: node([0, 0, 5, 17], [2]), code: 'invalid-shape', byteOffset: 2 },
      { input: node([1, 0, 0, 0, 5, 0x10, 17], [2], [5]), code: 'unsupported-opcode', byteOffset: 5 },
    ]) {
      expect(() => compilePostfixFragment(input, new Map(), options)).toThrow(expect.objectContaining({
        diagnostic: expect.objectContaining({ code, byteOffset }),
      }));
    }
  });

  it('requires explicit negation and evaluates one operand with the expected sign', () => {
    const input = node([1, 0, 0x0e, 0, 0, 2, 17], [10], [15]);
    const bindings = new Map([[15, 'x']]);
    expect(() => compilePostfixFragment(input, bindings, { division: 'candidate' })).toThrow(expect.objectContaining({
      diagnostic: expect.objectContaining({ code: 'unsupported-opcode', byteOffset: 2 }),
    }));
    const compiled = compilePostfixFragment(input, bindings, { negation: 'candidate' });
    expect(compiled.instructions[1]).toMatchObject({ operation: 'negate', byteOffset: 2, source: { pointer: '/value/OpCodes' } });
    for (const x of [-7, -0.125, 0, 0.375, 7]) expect(evaluate(compiled.expression, { x })).toBe(-x + 10);
  });

  it.each([
    [node([0x0e, 17]), 'invalid-shape', 0],
    [node([1, 0, 0x0e, 17], [], [4]), 'missing-parameter', 0],
    [node([0, 0, 0x07, 0x0a], [3]), 'unsupported-opcode', 2],
    [node([0, 0, ...Array(96).fill(0x0e), 17], [3]), 'source-limit', 97],
  ] as const)('preserves unsupported-version, arity and depth checks with negation %#', (input, code, byteOffset) => {
    expect(() => compilePostfixFragment(input, new Map(), { negation: 'candidate' })).toThrow(expect.objectContaining({
      diagnostic: expect.objectContaining({ code, byteOffset }),
    }));
  });

  it.each([
    [node([0, 1, 17], [4]), 'invalid-shape', '/value/OpCodes', 0],
    [node([0]), 'invalid-shape', '/value/OpCodes', 0],
    [node([1, 0, 17], [], [4]), 'missing-parameter', '/value/DynamicHashes/0', 0],
    [node([1, 0, 0x0a], [], [4]), 'unsupported-opcode', '/value/OpCodes', 2],
    [node([0, 0, 0x0a], [4]), 'unsupported-opcode', '/value/OpCodes', 2],
    [node([0, 0, 0x0a, 17], [4]), 'unsupported-opcode', '/value/OpCodes', 2],
    [node([0, 0, 0x0e, 17], [4]), 'unsupported-opcode', '/value/OpCodes', 2],
    [node([0, 0, 5, 17], [4]), 'unsupported-opcode', '/value/OpCodes', 2],
    [node([2, 17]), 'invalid-shape', '/value/OpCodes', 0],
    [node([17]), 'invalid-shape', '/value/OpCodes', 0],
    [node([0, 0, 17, 0], [4]), 'invalid-shape', '/value/OpCodes', 2],
    [node([0, 0, 0, 0, 17], [4]), 'invalid-shape', '/value/OpCodes', 4],
    [node([0, 0], [4]), 'invalid-shape', '/value/OpCodes', 2],
    [source('AAAR\n', [{ Value: 4 }]), 'invalid-shape', '/value/OpCodes', undefined],
    [source('AAAR', [{ Value: 4, Type: 'future' }]), 'unsupported-field', '/value/FixedValues/0/Type', undefined],
    [source('AQAR', [], [2.5]), 'invalid-shape', '/value/DynamicHashes/0', undefined],
  ] as const)('rejects malformed and unsupported operation %# with source and byte location', (input, code, pointer, byteOffset) => {
    try {
      compilePostfixFragment(input, new Map());
      throw new Error('Expected rejection');
    } catch (error) {
      expect(error).toBeInstanceOf(AdapterError);
      expect((error as AdapterError).diagnostic).toMatchObject({ code, source: { pointer } });
      expect((error as AdapterError).diagnostic.byteOffset).toBe(byteOffset);
    }
  });

  it('bounds decoding work and expression depth', () => {
    expect(() => compilePostfixFragment(node(Array(4097).fill(0)), new Map())).toThrow(/bounded subset limit/);
    const chain = [0, 0, ...Array.from({ length: 96 }, () => [0, 0, 2]).flat(), 17];
    expect(() => compilePostfixFragment(node(chain, [1]), new Map())).toThrow(/AST depth/);
    expect(() => compilePostfixFragment(node([0, 0, 17], Array(257).fill(1)), new Map())).toThrow(/one-byte index range/);
  });
});
