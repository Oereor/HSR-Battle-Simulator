import { describe, expect, it } from 'vitest';
import tables from '../../src/battle/data/player-phase-six-four.json' with { type: 'json' };
import { composeBuild, ProfileRegistry } from '../../src/battle/composition.js';
import { createRuleCharacter } from '../../src/battle/dsl/character.js';
import { compileRules } from '../../src/battle/dsl/rules.js';
import type { PlayerData } from '../../src/battle/scene-types.js';

function evaluate(value: unknown, input?: unknown) {
  return compileRules({
    dslVersion: 2, id: 'example', constants: {}, entries: { run: 'main' },
    templates: { main: { params: ['input'], steps: [{ yield: value }] } },
  }).run('run', input);
}

describe('DSL v2 collection and numeric expressions', () => {
  it('allows a named local rule to recurse within the call budget while keeping ordinary let bindings sequential', () => {
    const local = (value: unknown) => compileRules({
      dslVersion: 2, id: 'recursion', constants: {}, entries: { run: 'main' },
      templates: { main: { params: ['n', 'base'], steps: [
        { let: 'sum', value }, { yield: ['@call', 'sum', '$n'] },
      ] } },
    });
    const rules = local(['@rule', { params: ['i'], steps: [
      { when: ['@<=', '$i', 0], then: [{ yield: '$base' }] },
      { yield: ['@+', '$i', ['@call', 'sum', ['@-', '$i', 1]]] },
    ] }]);
    expect(rules.run('run', 4, 1)).toBe(11);
    expect(() => rules.run('run', 100, 0)).toThrow(/超限/);
    expect(rules.run('run', 2, 5)).toBe(8);
    expect(() => local('$sum')).toThrow(/sum/);
  });

  it('keeps source order intact and uses stable sorting, slicing and one-level flattening', () => {
    const input = Object.freeze([{ id: 'a', n: 2 }, { id: 'b', n: 1 }, { id: 'c', n: 2 }]);
    const sorted = ['@toSorted', '$input', ['@rule', { params: ['a', 'b'], steps: [{ yield: ['@-', '$a.n', '$b.n'] }] }]];
    const index = ['@rule', { params: ['item'], steps: [{ yield: ['@===', '$item.id', 'a'] }] }];
    expect(evaluate({
      ranked: sorted, end: ['@slice', '$input', -1], middle: ['@slice', '$input', 1, 2],
      reverse: ['@toReversed', '$input'], first: ['@findIndex', sorted, index], absent: ['@findIndex', [], index],
      flat: ['@flat', [[1], [2, [3]]]],
    }, input)).toEqual({
      ranked: [input[1], input[0], input[2]], end: [input[2]], middle: [input[1]],
      reverse: [input[2], input[1], input[0]], first: 1, absent: -1, flat: [1, 2, [3]],
    });
  });

  it('passes the accumulator, element and index and returns the initial value for an empty list', () => {
    const total = ['@reduce', '$input', ['@rule', {
      params: ['sum', 'n', 'index'], steps: [{ yield: ['@+', '$sum', ['@*', '$n', '$index']] }],
    }], 7];
    expect(evaluate(total, [2, 3, 4])).toBe(18);
    expect(evaluate(total, [])).toBe(7);
    expect(() => evaluate(['@reduce', [1], '$input', 0], () => 99)).toThrow(/未声明的规则/);
  });

  it('converts numeric text and handles signed remainder, exponentiation, rounding and prefixes', () => {
    expect(evaluate([
      ['@**', ['@call', 'Number', '3'], 2], ['@%', -7, 3], ['@ceil', ['@abs', -1.2]],
      ['@startsWith', 'group/id', 'group/'], ['@startsWith', 'id/group/', 'group/'],
    ])).toEqual([9, -1, 2, true, false]);
    expect(() => evaluate(['@slice', []])).toThrow(/@slice/);
    expect(() => evaluate(['@flat', 'text'])).toThrow(/需要列表/);
  });

  it('builds records from pairs using the same field restrictions as dynamic keys', () => {
    const pairs = ['@call', 'fromPairs', '$input'];
    expect(evaluate(pairs, [['x', 1], [2, 'two'], ['x', 3]])).toEqual({ x: 3, 2: 'two' });
    expect(() => evaluate(pairs, [['x']])).toThrow(/键值对/);
    expect(() => evaluate(pairs, [['constructor', 1]])).toThrow(/非法字段/);
  });
});

describe('DSL v2 battle queries', () => {
  it('distinguishes shared gauges from team energy targets and quotes a substitute payment without spending it', () => {
    const owner = { definition: { id: 'a', team: 'ally', energyMax: 100 }, lifecycle: 'alive', counters: { credit: 2 } };
    const view = { points: 1, entities: [
      owner, { lifecycle: 'alive', definition: { id: 'child', team: 'ally', summoner: 'a', energyOwner: 'summoner' } },
      { ...owner, definition: { ...owner.definition, id: 'away' }, temporaryDepartures: ['state'] },
      { ...owner, definition: { ...owner.definition, team: 'enemy', id: 'enemy' } },
    ] };
    expect(evaluate({
      targets: ['@call', 'teamEnergyTargets', '$input'], gauge: ['@call', 'resolveEnergyOwner', '$input', 'child'],
      active: ['@call', 'isActive', '$input.entities.2'], alive: ['@call', 'matchesAliveMask', '$input.entities.2', 'alive'],
      pay: ['@call', 'quotePayment', '$input', 'a', 3, 'credit', 'last'],
      short: ['@call', 'quotePayment', '$input', 'a', 4, 'credit', 'last'],
    }, view)).toStrictEqual({
      targets: ['a'], gauge: 'a', active: false, alive: true,
      pay: { kind: 'points', actor: 'a', amount: -3, substitute: { key: 'credit', priority: 'last', sequence: 1 } },
      short: undefined,
    });
    expect([view.points, owner.counters.credit]).toEqual([1, 2]);
  });

  it('uses the appropriate attack category, weakness, phase and current compound damage', () => {
    expect(evaluate(['@currentDamage', '$input'])).toBeUndefined();
    const unit = { definition: { id: 'b', phaseHp: [20] }, weaknessBroken: true, lifecycle: 'limbo' };
    const view = { entities: [unit], modifiers: [{ holder: 'b', implant: 'fire' }] };
    const hit = { category: 'skill', damageCategory: 'ultimate' };
    expect(evaluate([
      ['@call', 'hasAttackCategory', hit, 'skill'], ['@call', 'hasDamageCategory', hit, 'skill'],
      ['@call', 'hasWeakness', '$input.view', 'b', 'fire'], ['@call', 'isBroken', '$input.unit'],
      ['@call', 'depletedPhase', '$input.unit'], ['@call', 'isImmediateBreak', 'direct'],
      ['@call', 'effectProbability', 1, 0, 0.5, 0.5], ['@currentDamage', '$input.progress'],
    ], { unit, view, progress: { damage: 5, currentDamage: () => 12 } })).toEqual([true, false, true, true, true, true, 0.25, 12]);
  });

  it('selects max contributions, checks a shield grant and constructs a point limit aura', () => {
    const aggregation = { group: 'shared', policy: 'max' };
    const input = { pointLimit: 5, revision: 1, modifiers: [{ holder: 'a', hpShield: 3 }, { holder: 'a', hpShield: 5 }],
      event: { kind: 'modifierAdded', modifier: { hpShield: 3 } } };
    expect(evaluate([
      ['@call', 'aggregateContributions', [{ id: 'a', amount: 1, aggregation }, { id: 'b', amount: 2, aggregation }]],
      ['@call', 'effectiveShield', '$input.modifiers', 'a'], ['@call', 'isShieldGrant', '$input.event'],
      ['@call', 'pointLimitAura', '$input', 'a', 'limit', 2],
    ], input)).toMatchObject([[false, true], 5, true, [{ kind: 'pointLimit', amount: 7 }, { kind: 'modifier' }]]);
  });
});

function character(overrides: Record<string, unknown> = {}) {
  return compileRules({
    dslVersion: 2, id: 'variants', constants: {},
    entries: { character: 'metadata', profiles: 'units', technique: 'prepare', attack: 'start' },
    templates: {
      metadata: { params: ['variant'], steps: [{ yield: {
        avatarId: '$variant', form: 0, maxSupportedEidolon: 6, servant: true, openingRules: {},
        profiles: 'profiles', technique: 'technique', attack: 'attack', trackEnergyOverflow: true, observeTargets: true, ...overrides,
      } }] },
      units: { params: ['owner', 'pet'], steps: [{ yield: [{ id: '$owner.id', skills: [] }, { id: '$pet.id',
        skills: [{ id: 'support', name: 'support', category: 'skill', holdWhenObserved: true,
          targetRuleId: Number(Object.keys(tables.targets)[0]), plan: ['@rule', { params: [], steps: [{ yield: [] }] }] }],
      }] }] },
      prepare: { params: ['owner', 'pet', 'target'], steps: [{ yield: [
        { kind: 'heal', source: '$owner.id', target: '$target', amount: 1 },
      ] }] },
      start: { params: ['owner', 'pet'], steps: [{ yield: [{ kind: 'setActionReady', targets: [{ entity: '$pet.id' }] }] }] },
    },
  });
}

describe('DSL v2 character bindings', () => {
  it('shares the declaration across variants, binds each build and forwards opening inputs', () => {
    const rules = character();
    const registry = new ProfileRegistry([createRuleCharacter(rules, 1), createRuleCharacter(rules, 2)]);
    const build: PlayerData = {
      id: 'unit', avatarId: 1, form: 0, name: 'unit', level: 1, promotion: 0, eidolon: 0, element: 'fire', path: 'sample',
      properties: [], stats: {}, relics: [], relicSets: [], skills: {}, traces: [], ranks: {}, traceParameters: {},
    };
    const servant = { id: 'pet', servantId: 1, skills: {} };
    const first = composeBuild(registry, { build, servant, slot: 1 }, 3);
    const second = composeBuild(registry, { build: { ...build, avatarId: 2 }, servant, slot: 1 }, 3);
    const observed = composeBuild(registry, { build, servant, slot: 1 }, 3, registry.character(build).observeTargets);
    expect(first.profiles[1]!.skills[0]!.abilityTargets).toBeUndefined();
    expect(observed.profiles[1]!.skills[0]).toMatchObject({
      abilityTargets: expect.any(Function), holdUltimateReservation: true,
    });
    expect(first.entity.trackEnergyOverflow).toBe(true);
    expect(first.profiles.map(p => p.inputKey)).toEqual([rules.bind(build, servant, 3), rules.bind(build, servant, 3)]);
    expect(second.profiles[0]!.inputKey).not.toBe(first.profiles[0]!.inputKey);
    expect(first.opening({ actor: 'unit', kind: 'technique', target: 'other' }))
      .toEqual([{ kind: 'heal', source: 'unit', target: 'other', amount: 1 }]);
    expect(first.opening({ actor: 'unit', kind: 'attack' })).toEqual([{ kind: 'setActionReady', targets: [{ entity: 'pet' }] }]);
    expect(() => composeBuild(registry, { build, slot: 1 })).toThrow(/缺少忆灵/);
  });

  it('rejects mismatched registrations, invalid energy flags and absent opening entries', () => {
    for (const invalid of [{ avatarId: 2 }, { trackEnergyOverflow: 1 }, { observeTargets: 1 }, { technique: 'missing' }, { attack: 'missing' }]) {
      expect(() => createRuleCharacter(character(invalid), 1)).toThrow(/角色定义无效/);
    }
  });
});
