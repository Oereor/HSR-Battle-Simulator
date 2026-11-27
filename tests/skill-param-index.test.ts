import { describe, expect, it } from 'vitest';
import { AdapterError, BattleEngine, compilePostfixFragment, SkillParamIndex, SourceDocument } from '../src/index.js';

const source = (file: string, value: unknown, revision = 'v1') =>
  SourceDocument.parse(file, revision, JSON.stringify(value)).at();
const owner = (ids: readonly number[], revision = 'v1', JsonPath = 'decl.json') => source('owners.json', { SkillList: ids, JsonPath }, revision);
const floatPointer = '/DynamicValues/Floats/-10';
const float = (ReadInfo: unknown) => SourceDocument.parse('decl.json', 'v1', JSON.stringify({
  DynamicValues: { Floats: { '-10': { ReadInfo } } },
})).at(floatPointer);
const decl = (Type = 'SkillParam', Index = 0, TriggerKey = 'Action01') =>
  float({ Type, TriggerKey, Index });
const row = (SkillID: number, Level: number, value: number, SkillTriggerKey = 'Action01') =>
  ({ SkillID, Level, SkillTriggerKey, ParamList: [{ Value: value }] });
const table = (...rows: unknown[]) => new SkillParamIndex(source('rows.json', rows));

function diagnostic(run: () => unknown) {
  try {
    run();
  } catch (cause) {
    if (cause instanceof AdapterError) return cause.diagnostic;
    throw cause;
  }
  throw new Error('Expected a source diagnostic');
}

describe('source-level skill parameters', () => {
  it('uses explicit owner scope and level even for shared trigger keys and unordered rows', () => {
    const index = table(row(2, 1, 13), row(1, 2, 7), row(1, 1, 4));
    const result = index.resolve(owner([1]), decl(), 1);
    expect(result).toMatchObject({
      value: 4, hash: -10, skillId: 1, level: 1, index: 0, triggerKey: 'Action01', provenance: {
        ownerMembership: { file: 'owners.json', revision: 'v1', pointer: '/SkillList/0' },
        declaration: { file: 'decl.json', revision: 'v1', pointer: floatPointer },
        row: { file: 'rows.json', revision: 'v1', pointer: '/2' },
        value: { file: 'rows.json', revision: 'v1', pointer: '/2/ParamList/0/Value' },
      },
    });
    expect(index.resolve(owner([1]), decl(), 2).value).toBe(7);
    expect(index.resolve(owner([2]), decl(), 1).value).toBe(13);
  });

  it('returns both competing row locations for an ambiguous owned trigger and level', () => {
    const index = table(row(2, 1, 13), row(1, 2, 7), row(1, 1, 4));
    expect(diagnostic(() => index.resolve(owner([1, 2]), decl(), 1))).toMatchObject({
      code: 'ambiguous-parameter', source: { pointer: floatPointer + '/ReadInfo/TriggerKey' }, related: [{ pointer: '/0' }, { pointer: '/2' }],
    });
  });

  it('does not use another owner or level to fill a missing entry', () => {
    const index = table(row(2, 1, 13), row(1, 2, 7));
    expect(diagnostic(() => index.resolve(owner([1]), decl(), 1))).toMatchObject({
      code: 'missing-parameter', source: { pointer: floatPointer + '/ReadInfo/TriggerKey' },
    });
  });

  it('separates a missing parameter from an unresolved level', () => {
    const index = table(row(1, 1, 13));
    expect(diagnostic(() => index.resolve(owner([1]), decl('SkillParam', 2), 1))).toMatchObject({
      code: 'missing-parameter', source: { pointer: floatPointer + '/ReadInfo/Index' }, related: [{ pointer: '/0/ParamList' }],
    });
  });

  it('reports data qualifiers that the bounded static join cannot apply', () => {
    const index = table(row(1, 1, 13));
    expect(diagnostic(() => index.resolve(owner([1]), decl('SkillRank'), 1))).toMatchObject({
      code: 'unsupported-type', source: { pointer: floatPointer + '/ReadInfo/Type' },
    });
    const qualified = float({ Type: 'SkillParam', TriggerKey: 'Action01', Index: 0, Filter: 'Future' });
    expect(diagnostic(() => index.resolve(owner([1]), qualified, 1))).toMatchObject({
      code: 'unsupported-field', source: { pointer: floatPointer + '/ReadInfo/Filter' },
    });
  });

  it('guards revision mixing, duplicate membership and invalid levels', () => {
    const index = table(row(1, 1, 13));
    expect(diagnostic(() => index.resolve(owner([1], 'wrong'), decl(), 1))).toMatchObject({
      code: 'invalid-shape', related: [{ file: 'owners.json', revision: 'wrong' }, { file: 'rows.json', revision: 'v1' }],
    });
    expect(diagnostic(() => index.resolve(owner([1, 1]), decl(), 1))).toMatchObject({
      code: 'duplicate-symbol', source: { pointer: '/SkillList/1' },
    });
    expect(diagnostic(() => index.resolve(owner([1]), decl(), 0))).toMatchObject({ code: 'invalid-shape' });
  });

  it('rejects declarations belonging to another configuration at the same revision', () => {
    const index = table(row(1, 1, 13));
    expect(diagnostic(() => index.resolve(owner([1], 'v1', 'another.json'), decl(), 1))).toMatchObject({
      code: 'invalid-shape', source: { file: 'decl.json' }, related: [{ file: 'owners.json', pointer: '/JsonPath' }],
    });
  });

  it('requires declaration membership in the root Floats scope', () => {
    const unscoped = source('decl.json', { ReadInfo: { Type: 'SkillParam', TriggerKey: 'Action01', Index: 0 } });
    expect(diagnostic(() => table(row(1, 1, 1)).resolve(owner([1]), unscoped, 1))).toMatchObject({
      code: 'invalid-shape', message: expect.stringMatching(/Floats declaration/),
    });
  });

  it('feeds the named parameter to compiled postfix IR in an original battle probe', () => {
    const bound = table(row(1, 2, 6)).resolve(owner([1]), decl(), 2);
    const bytecode = source('postfix.json', {
      OpCodes: 'AQAAAAQR', FixedValues: [{ Value: 2 }], DynamicHashes: [-10],
    });
    const compiled = compilePostfixFragment(bytecode, new Map([[bound.hash, 'amount']]));
    const engine = new BattleEngine({
      entities: [
        { id: 'operator', team: 'allies', kind: 'avatar', hp: 100 },
        { id: 'target', team: 'enemies', kind: 'monster', hp: 100 },
      ],
      initial: ['operator', 'target'],
      abilities: [{ id: 'pulse', parameters: { amount: bound.value }, tasks: [
        { type: 'damage', target: { kind: 'enemies' }, amount: compiled.expression, sourceRef: compiled.source },
      ] }],
    });
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'pulse' });
    expect(engine.run().kind).toBe('stalled');
    expect(engine.trace().find(event => event.type === 'damage')).toMatchObject({ data: { amount: 12 }, sourceRef: bytecode.source });
  });
});
