import { describe, expect, it } from 'vitest';
import { createEntityProfile } from '../../src/battle/dsl/adapter.js';
import { limits } from '../../src/battle/dsl/ast.js';
import { DslError } from '../../src/battle/dsl/diagnostics.js';
import { compileRules, type RuleProfile, type RuleTemplate } from '../../src/battle/dsl/rules.js';
import { compileProfile } from '../../src/battle/dsl/validation.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { BattleDefinition, EntityDefinition, ProfileBehavior } from '../../src/battle/types.js';
import { continuePostActions } from '../fixtures/battle-input.js';

function moduleFor(main: RuleTemplate): RuleProfile {
  return { dslVersion: 2, id: 'fixture', constants: {}, templates: { main }, entries: { build: 'main' } };
}

const library: RuleProfile = {
  dslVersion: 2, id: 'arithmetic', constants: { rate: 3 }, entries: {},
  templates: { scale: { params: ['n', { bind: 'ratio', fallback: '$rate' }], steps: [{ yield: ['@*', '$n', '$ratio'] }] } },
};

describe('DSL rule modules', () => {
  it('scopes branch and iteration bindings, captures each row and appends to the enclosing list', () => {
    const rules = compileRules(moduleFor({
      params: ['rows', { bind: 'offset', fallback: '$rows.length' }],
      steps: [
        { let: 'result', value: [] },
        { each: '$rows', as: { amount: 'n' }, steps: [
          { when: ['@>', '$n', 0], then: [
            { let: 'offset', value: ['@+', '$offset', '$n'] },
            { append: 'result', items: [['@rule', { params: [], steps: [{ yield: ['@call', 'scale', '$offset'] }] }]] },
          ] },
        ] },
        { yield: { offset: '$offset', amounts: ['@map', '$result',
          ['@rule', { params: ['read'], steps: [{ yield: ['@call', 'read'] }] }]] } },
      ],
    }), library);
    const rows = [{ amount: 1 }, { amount: -1 }, { amount: 4 }];
    expect(rules.run('build', rows)).toEqual({ offset: 3, amounts: [12, 21] });
    expect(rules.run('build', rows, 0)).toEqual({ offset: 0, amounts: [3, 12] });
    expect(rules.run('build', [])).toEqual({ offset: 0, amounts: [] });
  });

  it('snapshots JSON and includes the library, profile and ordered bindings in replay identity', () => {
    const input = moduleFor({ params: [], steps: [{ yield: ['@call', 'scale', '$bonus'] }] });
    input.constants.bonus = 4;
    const copy = compileRules(JSON.parse(JSON.stringify(input)), JSON.parse(JSON.stringify(library)));
    const original = compileRules(input, library);
    input.constants.bonus = 6;
    expect(original.run('build')).toBe(12);
    expect(original.profile).toEqual(copy.profile);
    expect(original.identity).toBe(copy.identity);
    expect(original.bind({ rank: 1, level: 5 })).toBe(copy.bind({ level: 5, rank: 1 }));
    expect(original.bind(1, 5)).not.toBe(copy.bind(5, 1));
    expect(compileRules(input, library).identity).not.toBe(original.identity);
    expect(compileRules(copy.profile, { ...library, constants: { rate: 2 } }).bind(1)).not.toBe(original.bind(1));
    expect(Object.isFrozen(original.profile.templates.main?.steps)).toBe(true);
    expect(() => original.run('other')).toThrowError(/reference.*fixture.*other/);
  });

  it('allows local shadowing while library calls see the original constant', () => {
    const rules = compileRules(moduleFor({
      params: ['rate'], steps: [{ yield: [['@call', 'scale', 2, '$rate'], ['@call', 'scale', 2]] }],
    }), library);
    expect(rules.run('build', 5)).toEqual([10, 6]);
    expect(rules.run('build', 7)).toEqual([14, 6]);
  });

  it.each([
    { yield: ['@unknown', 1, 2] },
    { yield: ['@if', true, 1] },
    { yield: ['@call', 'missing'] },
    { yield: '$undeclared' },
    { append: 'missing', items: [] },
    { yield: '$row.constructor' },
    { yield: 0, extra: true },
  ])('rejects an invalid clause during compilation %j', step => {
    const input = moduleFor({ params: ['row'], steps: [] });
    expect(() => compileRules({ ...input, templates: { main: { params: ['row'], steps: [step] } } }))
      .toThrowError(DslError);
  });

  it('rejects references outside their scope, duplicate imports and missing entry templates', () => {
    const input = moduleFor({ params: [], steps: [
      { when: true, then: [{ let: 'temp', value: 3 }] }, { yield: '$temp' },
    ] });
    expect(() => compileRules(input)).toThrowError(/fixture\.templates\.main\.steps\[1\].*temp/);
    const valid = moduleFor({ params: [], steps: [{ yield: 1 }] });
    expect(() => compileRules({ ...valid, entries: { build: 'absent' } })).toThrowError(/build/);
    expect(() => compileRules({ ...valid, constants: { rate: 0 } }, library)).toThrowError(/rate/);
    expect(() => compileRules({ ...valid, dslVersion: 1 })).toThrowError(DslError);
  });

  it('rejects non-JSON declarations without reading accessors', () => {
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    let reads = 0;
    const getter = { get value() { reads++; return 1; } };
    for (const unsafe of [cycle, getter, NaN, Infinity, undefined, () => 42]) {
      const input = moduleFor({ params: [], steps: [] });
      expect(() => compileRules({ ...input, constants: { unsafe } })).toThrowError(DslError);
    }
    expect(reads).toBe(0);
  });

  it('short-circuits unselected expressions, bounds repetition and rejects external callbacks', () => {
    const rules = compileRules(moduleFor({ params: ['n', 'callback'], steps: [
      { yield: ['@if', ['@===', '$n', 0], ['@call', 'callback'], ['@copies', '$n', 4]] },
    ] }));
    let calls = 0;
    const callback = () => ++calls;
    expect(rules.run('build', 2, callback)).toEqual([4, 4]);
    expect(() => rules.run('build', 0, callback)).toThrowError(/fixture\.templates\.main/);
    expect(calls).toBe(0);
    for (const n of [limits.repeat + 1, -1, 1.5]) expect(() => rules.run('build', n)).toThrowError();
  });
});

const equipment = moduleFor({ params: ['rank'], steps: [{ yield: {
  id: 'charger',
  listeners: ['@rule', { params: ['owner'], steps: [{ yield: [{
    kind: 'skillEnded',
    run: ['@rule', { params: ['event'], steps: [
      { when: ['@!==', '$event.actor', '$owner'], then: [{ yield: [] }] },
      { yield: [{ kind: 'energy', entity: '$owner', amount: ['@call', 'scale', '$rank'] }] },
    ] }],
  }] }] }],
} }] });

it('runs independently bound JSON equipment on a v1 skill and strictly replays only matching bindings', () => {
  const compiled = compileRules(JSON.parse(JSON.stringify(equipment)), library);
  const stat = (white: number) => ({ mode: 'split' as const, white, convertible: white, converted: 0 });
  const actor: EntityDefinition = {
    id: 'unit', name: 'Unit', profile: 'unit', team: 'ally', slot: 1, level: 1, energyMax: 100,
    stats: { hp: stat(1000), def: stat(200), atk: stat(100), spd: stat(100) },
  };
  const profile = createEntityProfile(compileProfile({
    dslVersion: 1, id: actor.id, skills: [{ id: 'basic', name: 'Charge', category: 'basic', ability: 'charge' }],
    abilities: { charge: { tasks: [{ kind: 'energy', targets: { kind: 'self' }, amount: 1 }] } },
  }));
  function scene(rank: number): BattleDefinition {
    const behavior = {
      ...compiled.run<ProfileBehavior & { id: string }>('build', rank),
      inputKey: compiled.bind(rank),
    };
    return {
      id: 'rules', version: 'test', opening: [], points: 2, pointLimit: 5,
      entities: [actor, { ...actor, id: 'foe', team: 'enemy', profile: 'dummy', natural: false }],
      profiles: [{ ...profile, behaviors: [behavior] }, { id: 'dummy', skills: [] }],
    };
  }
  function play(battle: BattleRuntime) {
    const state = battle.advance();
    expect(state.window?.kind, state.diagnostic).toBe('skill');
    battle.submit(state.window!.id, 'basic');
    const result = continuePostActions(battle);
    expect(result.status, result.diagnostic).toBe('waiting');
    return result.entities[0]!.energy;
  }
  const first = new BattleRuntime(scene(1));
  const second = new BattleRuntime(scene(5));
  expect(play(first)).toBe(4);
  expect(play(second)).toBe(16);
  expect(play(first)).toBe(8);
  const replay = first.exportReplay();
  expect(BattleRuntime.replay(scene(1), replay).history()).toEqual(first.history());
  expect(() => BattleRuntime.replay(scene(5), replay)).toThrowError();
});

it('rejects malformed effect records and writes into captured state', () => {
  const badRecords = [{ kind: 'unregistered' }, { kind: 'energy', entity: 'unit' }, { kind: 'compute' }];
  for (const record of badRecords) {
    expect(() => compileRules(moduleFor({ params: [], steps: [{ yield: [record] }] }))).toThrow(DslError);
  }
  expect(() => compileRules(moduleFor({ params: [], steps: [
    { let: 'events', value: [] },
    { yield: ['@rule', { params: [], steps: [{ append: 'events', items: [1] }] }] },
  ] }))).toThrow(/events/);
});

it('limits synchronous recursion and resets the budget after failure', () => {
  const rules = compileRules(moduleFor({ params: ['again'], steps: [
    { when: '$again', then: [{ yield: ['@call', 'main', true] }] },
    { yield: 1 },
  ] }));
  expect(() => rules.run('build', true)).toThrow(/limit/);
  expect(rules.run('build', false)).toBe(1);
});


