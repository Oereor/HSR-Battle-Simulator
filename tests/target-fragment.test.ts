import { describe, expect, it } from 'vitest';
import { AdapterError, BattleEngine, compileTargetFragment, SourceDocument, type Target } from '../src/index.js';

const alias = (name: string) => ({ $type: 'RPG.GameCore.TargetAlias', Alias: name });
const concat = (targets: unknown[]) => ({ $type: 'RPG.GameCore.TargetConcat', Targets: targets });
const source = (value: unknown) => SourceDocument.parse('original/targets.json', 'v1', JSON.stringify(value)).at();
const bindings = {
  red: { kind: 'self' }, blue: { kind: 'enemies' },
} as const satisfies Readonly<Record<string, Target>>;

describe('bounded target migration', () => {
  it('converts source structure with caller binding, retains lineage, and runs through the engine', () => {
    const result = compileTargetFragment(source(concat([alias('blue'), alias('red'), alias('blue')])), bindings);
    expect(result).toMatchObject({
      status: 'converted',
      value: { kind: 'union', from: [{ kind: 'enemies' }, { kind: 'self' }, { kind: 'enemies' }] },
    });
    expect(result.records.map(r => r.source.pointer)).toEqual(['/Targets/0', '/Targets/1', '/Targets/2', '']);
    if (result.status !== 'converted') throw new Error('Expected converted target');
    const engine = new BattleEngine({
      entities: [
        { id: 'light', kind: 'avatar', team: 'allies', hp: 10 },
        { id: 'marker', kind: 'monster', team: 'enemies', hp: 10 },
      ],
      initial: ['light', 'marker'],
      abilities: [{ id: 'probe', tasks: [{ type: 'damage', target: result.value, amount: { kind: 'literal', value: 1 } }] }],
    });
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'probe' });
    expect(engine.run()).toEqual({ kind: 'stalled' });
    expect(engine.trace().filter(e => e.type === 'damage').map(e => e.target)).toEqual(['e2', 'e1']);
  });

  it.each([
    [concat([alias('toString')]), {}, 'missing-symbol', '/Targets/0/Alias'],
    [concat([{ $type: 'UnknownTarget' }]), bindings, 'unsupported-type', '/Targets/0/$type'],
    [concat([{ ...alias('red'), Filter: true }]), bindings, 'unsupported-field', '/Targets/0/Filter'],
  ] as const)('keeps unsupported diagnostics attached to the exact source field %#', (node, state, code, pointer) => {
    try {
      compileTargetFragment(source(node), state);
      throw new Error('Expected source-level diagnostic');
    } catch (cause) {
      expect(cause).toBeInstanceOf(AdapterError);
      expect(cause).toMatchObject({ diagnostic: { code, source: { pointer } } });
    }
  });
});

it.each([{ kind: 'unknown' }, { kind: 'entity' }, { kind: 'limit', from: { kind: 'self' }, count: -1 }])(
  'rejects malformed explicit binding %# at its reference',
  value => {
    expect(() => compileTargetFragment(source(concat([alias('red')])), { red: value as Target }))
      .toThrow(expect.objectContaining({ diagnostic: expect.objectContaining({
        code: 'invalid-output', source: expect.objectContaining({ pointer: '/Targets/0/Alias' }),
      }) }));
  },
);

describe('alias bindings remain valid after cloning', () => {
  const bound = source(alias('red'));
  const cyclic: { kind: 'count'; target?: unknown } = { kind: 'count' };
  cyclic.target = { kind: 'extension', name: 'loop', arguments: { cyclic } };

  it.each([
    Object.assign(Object.create({ includeSelf: true }), { kind: 'allies' }),
    { kind: 'union', from: Array(1) },
    { kind: 'extension', name: 'choose', arguments: { bad: { kind: 'unknown' } } },
    { kind: 'extension', name: 'choose', arguments: { bad: { kind: 'eventValue', event: 'damage', field: 'absentField' } } },
    { kind: 'extension', name: 'choose', arguments: { cyclic } },
  ])('rejects non-data targets and malformed nested expressions before conversion %#', value => {
    expect(() => compileTargetFragment(bound, { red: value as Target })).toThrow(expect.objectContaining({
      diagnostic: expect.objectContaining({ code: 'invalid-output', source: expect.objectContaining({ pointer: '/Alias' }) }),
    }));
  });

  it('rejects accessors in the binding dictionary or target data without evaluating them', () => {
    let reads = 0;
    const value = { kind: 'allies', get includeSelf() { reads++; return true; } } as const;
    expect(() => compileTargetFragment(bound, { red: value })).toThrow(expect.objectContaining({
      diagnostic: expect.objectContaining({ code: 'invalid-output' }),
    }));
    expect(() => compileTargetFragment(bound, { get red(): Target { reads++; return { kind: 'self' }; } })).toThrow(expect.objectContaining({
      diagnostic: expect.objectContaining({ code: 'invalid-output' }),
    }));
    expect(reads).toBe(0);
  });

  it('executes a valid typed extension target with nested project expressions', () => {
    expect(compileTargetFragment(bound, { red: { kind: 'extension', name: 'choose', arguments: {
      event: { kind: 'eventValue', event: 'resourceChanged', field: 'resource.kind' },
    } } })).toMatchObject({ status: 'converted' });
    const compiled = compileTargetFragment(bound, { red: { kind: 'extension', name: 'choose', arguments: {
      count: { kind: 'binary', op: '+', left: { kind: 'count', target: { kind: 'enemies' } }, right: { kind: 'literal', value: 1 } },
    } } });
    if (compiled.status !== 'converted') throw new Error('Expected converted target');
    const engine = new BattleEngine({
      entities: [
        { id: 'source', kind: 'avatar', team: 'allies', hp: 10 },
        { id: 'marker', kind: 'monster', team: 'enemies', hp: 10 },
      ],
      initial: ['source', 'marker'],
      abilities: [{ id: 'probe', tasks: [{ type: 'damage', target: compiled.value, amount: { kind: 'literal', value: 1 } }] }],
    }, { extensions: { targets: { choose: ({ count }) => count === 2 ? ['e2'] : [] } } });
    engine.request({ actor: 'e1', ability: 'probe', kind: 'insertAbility' });
    expect(engine.run().kind).toBe('stalled');
    expect(engine.trace().filter(event => event.type === 'damage').map(event => event.target)).toEqual(['e2']);
  });
});
