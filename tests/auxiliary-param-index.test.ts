import { describe, expect, it } from 'vitest';
import {
  AdapterError, BattleEngine, compilePostfixFragment, SkillRankParamIndex, SkillTreeParamIndex, SourceDocument,
} from '../src/index.js';

const source = (file: string, value: unknown, revision = 'pinned') =>
  SourceDocument.parse(file, revision, JSON.stringify(value)).at();
const owner = (overrides: Record<string, unknown> = {}) =>
  source('owners.json', { AvatarID: 11, RankIDList: [201, 202], JsonPath: 'entity.json', ...overrides });
function declaration(Type: string, TriggerKey: string, hash = -10, Index = 0) {
  return SourceDocument.parse('entity.json', 'pinned', JSON.stringify({
    DynamicValues: { Floats: { [hash]: { ReadInfo: { Type, TriggerKey, Index } } } },
  })).at('/DynamicValues/Floats/' + hash);
}
const rankRow = (RankID: number, Rank: 1 | 2, value: number, Hash = Rank === 1 ? 2089636447 : 523552506) =>
  ({ RankID, Rank, Trigger: { Hash }, Param: [{ Value: value }] });
const pointRow = (AvatarID: number, PointID: number, Level: number, value: number, PointTriggerKey = 'PointB3') =>
  ({ AvatarID, PointID, Level, PointTriggerKey, ParamList: [{ Value: value }] });

function error(run: () => unknown) {
  try {
    run();
  } catch (cause) {
    if (cause instanceof AdapterError) return cause.diagnostic;
    throw cause;
  }
  throw new Error('Expected source diagnostic');
}

describe('selected rank sources', () => {
  it('checks the owned rank ID, label and row hash, and preserves the table value location', () => {
    const ranks = new SkillRankParamIndex(source('ranks.json', [rankRow(301, 1, 999), rankRow(202, 2, 4), rankRow(201, 1, 7)]));
    const bound = ranks.resolve(owner(), declaration('SkillRank', 'Rank02'), 202);
    expect(bound).toMatchObject({
      value: 4, hash: -10, rankId: 202, rank: 2, triggerKey: 'Rank02', provenance: {
        ownerMembership: { file: 'owners.json', pointer: '/RankIDList/1' },
        row: { file: 'ranks.json', pointer: '/1' },
        value: { file: 'ranks.json', pointer: '/1/Param/0/Value' },
      },
    });
    expect(error(() => ranks.resolve(owner(), declaration('SkillRank', 'Rank01'), 301))).toMatchObject({
      code: 'missing-parameter', message: expect.stringMatching(/does not belong/),
    });
    expect(error(() => ranks.resolve(owner(), declaration('SkillRank', 'Rank01'), 202))).toMatchObject({
      code: 'missing-parameter', related: [{ file: 'ranks.json', pointer: '/1/Rank' }],
    });
  });

  it('rejects duplicate IDs, inconsistent hash rows, and unavailable parameter slots', () => {
    const slot = declaration('SkillRank', 'Rank01');
    const duplicate = new SkillRankParamIndex(source('ranks.json', [rankRow(201, 1, 1), rankRow(201, 2, 7)]));
    expect(error(() => duplicate.resolve(owner(), slot, 201))).toMatchObject({
      code: 'ambiguous-parameter', related: [{ pointer: '/0' }, { pointer: '/1' }],
    });

    const mismatch = new SkillRankParamIndex(source('ranks.json', [rankRow(201, 1, 1, 42)]));
    expect(error(() => mismatch.resolve(owner(), slot, 201))).toMatchObject({
      code: 'invalid-shape', source: { pointer: '/0/Trigger/Hash' },
    });

    const single = new SkillRankParamIndex(source('ranks.json', [rankRow(201, 1, 1)]));
    expect(error(() => single.resolve(owner(), declaration('SkillRank', 'Rank01', -10, 1), 201))).toMatchObject({
      code: 'missing-parameter', source: { pointer: '/DynamicValues/Floats/-10/ReadInfo/Index' },
      related: [{ file: 'ranks.json', pointer: '/0/Param' }],
    });
  });

  it('rejects cross-revision inputs and incorrect declaration kinds', () => {
    const mismatch = new SkillRankParamIndex(source('ranks.json', [rankRow(201, 1, 1)], 'other'));
    expect(error(() => mismatch.resolve(owner(), declaration('SkillRank', 'Rank01'), 201))).toMatchObject({
      code: 'invalid-shape', message: expect.stringMatching(/share a revision/),
    });
    const same = new SkillRankParamIndex(source('ranks.json', [rankRow(201, 1, 1)]));
    expect(error(() => same.resolve(owner(), declaration('SkillTreeParam', 'Rank01'), 201))).toMatchObject({
      code: 'unsupported-type', source: { pointer: '/DynamicValues/Floats/-10/ReadInfo/Type' },
    });
  });
});

describe('selected point sources', () => {
  it('disambiguates shared triggers by point ID, owner and level', () => {
    const tree = new SkillTreeParamIndex(source('tree.json', [
      pointRow(12, 501, 1, 999), pointRow(11, 502, 1, 7), pointRow(11, 501, 1, 6), pointRow(11, 501, 2, 8),
    ]));
    const slot = declaration('SkillTreeParam', 'PointB3');
    expect(tree.resolve(owner(), slot, { pointId: 501, level: 1 })).toMatchObject({
      value: 6, pointId: 501, level: 1, provenance: {
        ownerMembership: { file: 'owners.json', pointer: '/AvatarID' },
        value: { file: 'tree.json', pointer: '/2/ParamList/0/Value' },
      },
    });
    expect(tree.resolve(owner(), slot, { pointId: 501, level: 2 }).value).toBe(8);
    expect(tree.resolve(owner(), slot, { pointId: 502, level: 1 }).value).toBe(7);
    expect(error(() => tree.resolve(owner(), slot, { pointId: 502, level: 2 }))).toMatchObject({ code: 'missing-parameter' });
  });

  it('fails on duplicate point rows or a mismatched exact key', () => {
    const slot = declaration('SkillTreeParam', 'PointB3');
    const duplicate = new SkillTreeParamIndex(source('tree.json', [pointRow(11, 501, 1, 6), pointRow(11, 501, 1, 3, 'PointB1')]));
    expect(error(() => duplicate.resolve(owner(), slot, { pointId: 501, level: 1 }))).toMatchObject({
      code: 'ambiguous-parameter', related: [{ pointer: '/0' }, { pointer: '/1' }],
    });
    const mismatch = new SkillTreeParamIndex(source('tree.json', [pointRow(11, 501, 1, 3, 'PointB1')]));
    expect(error(() => mismatch.resolve(owner(), slot, { pointId: 501, level: 1 }))).toMatchObject({
      code: 'missing-parameter', related: [{ pointer: '/0/PointTriggerKey' }],
    });
  });

  it('passes explicitly selected rank and point values to an original ability', () => {
    const rank = new SkillRankParamIndex(source('ranks.json', [rankRow(201, 1, 4)]))
      .resolve(owner(), declaration('SkillRank', 'Rank01', -10), 201);
    const point = new SkillTreeParamIndex(source('tree.json', [pointRow(11, 501, 1, 6)]))
      .resolve(owner(), declaration('SkillTreeParam', 'PointB3', -20), { pointId: 501, level: 1 });
    const postfix = source('expression.json', { OpCodes: 'AQABAQIR', FixedValues: [], DynamicHashes: [rank.hash, point.hash] });
    const compiled = compilePostfixFragment(postfix, new Map([[rank.hash, 'rank'], [point.hash, 'point']]));
    const engine = new BattleEngine({
      entities: [
        { id: 'operator', team: 'allies', kind: 'avatar', hp: 40 },
        { id: 'target', team: 'enemies', kind: 'monster', hp: 40 },
      ],
      initial: ['operator', 'target'],
      abilities: [{ id: 'pulse', parameters: { rank: rank.value, point: point.value }, tasks: [
        { type: 'damage', target: { kind: 'enemies' }, amount: compiled.expression, sourceRef: compiled.source },
      ] }],
    });
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'pulse' });
    expect(engine.run().kind).toBe('stalled');
    expect(engine.trace().find(event => event.type === 'damage')).toMatchObject({
      data: { amount: 10 }, sourceRef: postfix.source,
    });
  });
});
