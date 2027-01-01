import { describe, expect, it } from 'vitest';
import type { Expr, Predicate, Selector } from '../../src/battle/dsl/ast.js';
import { context, identity, type Context } from '../../src/battle/dsl/context.js';
import { evaluate, select, test } from '../../src/battle/dsl/evaluate.js';
import { BattleState } from '../../src/battle/state.js';
import type { BattleView, EntityDefinition, Modifier } from '../../src/battle/types.js';

const self = { kind: 'self' } as const;
const enemies = { kind: 'enemies' } as const;
const candidate = { kind: 'candidate' } as const;
const selected = { kind: 'selected' } as const;
const stat = { white: 100, mode: 'split', convertible: 100, converted: 0 } as const;
function unit(id: string, team: EntityDefinition['team'], slot: number): EntityDefinition {
  return { id, name: id, profile: id, team, level: 1, slot, natural: false, stats: { hp: stat, atk: stat, spd: stat } };
}
const base = new BattleState({ id: 'values', version: '1', profiles: [], opening: [], points: 3, pointLimit: 5,
  entities: [unit('owner', 'ally', 1), { ...unit('pet', 'ally', 2), summoner: 'owner' },
    unit('a', 'enemy', 3), unit('b', 'enemy', 1), unit('c', 'enemy', 2), unit('d', 'enemy', 4),
    unit('e', 'enemy', 5), unit('event', 'neutral', 1)],
}).view();
const marker: Modifier = { id: 'm', name: 'Mark', key: identity('demo', 'mark'), holder: 'b', source: 'pet',
  values: { power: 8 }, stacks: 2 };
const view: BattleView = { ...base, fieldResources: { test: 9 },
  modifiers: [marker, { ...marker, source: 'owner', stacks: 1, id: 'm2' }, { ...marker, key: 'mark', id: 'm3' }],
  entities: base.entities.map(unit => {
    switch (unit.definition.id) {
      case 'owner': return { ...unit, energy: 4, actionAssociation: 'pet', counters: { [identity('demo', 'charge')]: 6 } };
      case 'c': return { ...unit, hp: 30 };
      case 'd': return { ...unit, unselectable: true };
      case 'e': return { ...unit, hp: 0, lifecycle: 'dead' };
      default: return unit;
    }
  }),
};
const ctx: Context = {
  ...context({ profile: { dslVersion: 1, id: 'demo', skills: [], abilities: {}, counters: { charge: 2 } },
    bindings: { rank: 3 }, inputKey: 'fixture' }, 'owner', 'abilities/main/tasks/0'),
  modifier: marker, selected: 'b', params: { n: 1 }, locals: { n: 5 },
  event: { id: 'event', revision: 1, cause: 'test', kind: 'damage', actor: 'owner', target: 'a',
    context: { actionKind: 'natural' }, amount: 7, category: 'skill', categoryAliases: ['followUp'], skill: 'act' },
};
const ids = (selector: Selector) => select(selector, ctx, view);
const number = (expr: Expr) => evaluate(expr, ctx, view);
const check = (predicate: Predicate) => test(predicate, ctx, view);

describe('DSL pure evaluation', () => {
  it('retains ordered identities, scopes candidates and distinguishes living from selectable', () => {
    expect(ids(enemies)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(ids({ kind: 'living', of: enemies })).toEqual(['a', 'b', 'c', 'd']);
    const active: Selector = { kind: 'selectable', of: enemies };
    expect(ids({ kind: 'sort', of: active, by: { kind: 'hp', of: candidate } })).toEqual(['c', 'a', 'b']);
    const filtered: Selector = { kind: 'filter', of: active, where: { kind: 'compare', op: 'ge',
      left: { kind: 'hp', of: candidate }, right: 50 } };
    expect(ids({ kind: 'take', of: { kind: 'sort', of: filtered, by: { kind: 'slot', of: candidate } },
      count: 1.9 })).toEqual(['b']);
    expect(ids({ kind: 'take', of: enemies, count: -1 })).toEqual([]);
    expect(ids(candidate)).toEqual([]);
    expect(ids({ kind: 'union', left: selected, right: active })).toEqual(['b', 'a', 'c']);
    expect(ids({ kind: 'intersection', left: filtered, right: selected })).toEqual(['b']);
    expect(ids({ kind: 'difference', left: active, right: filtered })).toEqual(['c']);
    expect(select({ kind: 'allies' }, { ...ctx, self: 'a' }, view)).toEqual(ids(enemies));
  });

  it('reads links and event qualifiers independently of the current selection', () => {
    expect(ids({ kind: 'associated', of: self })).toEqual(['pet']);
    expect(ids({ kind: 'summoner', of: { kind: 'source' } })).toEqual(['owner']);
    expect(check({ kind: 'and', items: [
      { kind: 'sameTeam', left: self, right: { kind: 'source' } },
      { kind: 'same', left: selected, right: { kind: 'holder' } },
      { kind: 'same', left: self, right: { kind: 'actor' } },
      { kind: 'not', item: { kind: 'same', left: selected, right: { kind: 'target' } } },
      { kind: 'has', key: 'mark', of: enemies }, { kind: 'alive', of: selected }, { kind: 'selectable', of: selected },
      { kind: 'action', action: 'natural' }, { kind: 'skill', id: 'act' }, { kind: 'category', category: 'followUp' },
    ] })).toBe(true);
    expect(number({ kind: 'eventAmount' })).toBe(7);
    expect(number({ kind: 'stacks', key: 'mark', of: selected })).toBe(3);
    expect(number({ kind: 'value', key: 'power' })).toBe(8);
  });

  it('uses declared defaults, current state and isolated bindings', () => {
    expect(number({ kind: 'stat', stat: 'atk', of: self })).toBe(100);
    expect(number({ kind: 'counter', key: 'charge', of: self })).toBe(6);
    expect(number({ kind: 'counter', key: 'charge', of: selected })).toBe(2);
    expect(number({ kind: 'field', key: 'test' })).toBe(9);
    expect(number({ kind: 'field', key: 'constructor' })).toBe(0);
    expect(number({ kind: 'hp', of: candidate })).toBe(0);
    expect(number({ kind: 'trunc', value: { kind: 'div',
      left: { kind: 'mul', left: { kind: 'local', key: 'n' }, right: { kind: 'param', key: 'n' } },
      right: { kind: 'sub', left: { kind: 'binding', key: 'rank' }, right: 1 } } })).toBe(2);
    expect(number({ kind: 'add', left: { kind: 'energy', of: self }, right: { kind: 'points' } })).toBe(7);
  });

  it('evaluates only the needed branches and reports invalid arithmetic with the task path', () => {
    const broken = { kind: 'div', left: 1, right: 0 } as const;
    const failure = { kind: 'compare', op: 'eq', left: broken, right: 0 } as const;
    expect(check({ kind: 'or', items: [true, failure] })).toBe(true);
    expect(check({ kind: 'and', items: [false, failure] })).toBe(false);
    expect(number({ kind: 'if', when: false, then: broken, else: 42 })).toBe(42);
    expect(() => number(broken)).toThrow('demo/abilities/main/tasks/0: division by zero');
    expect(() => number({ kind: 'local', key: 'constructor' })).toThrow('undefined local');
    expect(() => number({ kind: 'mul', left: Number.MAX_VALUE, right: 2 })).toThrow('non-finite');
  });
});
