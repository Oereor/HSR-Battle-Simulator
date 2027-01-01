import { expect, it } from 'vitest';
import { coneFactories } from '../../src/battle/profiles/equipment.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { BattleDamageTrace, EntityDefinition, Step } from '../../src/battle/types.js';
import tables from '../../src/battle/data/player-properties.json' with { type: 'json' };

const cases = ([23042, 23049] as const).flatMap(id =>
  ([[1, 5], [5, 1], [1, 1], [5, 5]] as const).flatMap(([a, b]) =>
    [false, true].flatMap(swap => [false, true].flatMap(reverse => (['a', 'b'] as const)
      .map(remove => ({ id, a, b, swap, reverse, remove }))))));

it.each(cases)('$id S$a/S$b swap=$swap reverse=$reverse remove=$remove', ({ id, a, b, swap, reverse, remove }) => {
  const holders = swap ? ['b', 'a'] : ['a', 'b'];
  const units = [...holders, 'a-spirit', 'b-spirit', 'enemy'];
  const white = (value: number) => ({ mode: 'split' as const, convertible: value, white: value, converted: 0 });
  const entities = units.map((unit, index): EntityDefinition => ({
    id: unit, name: unit, profile: unit, slot: index + 1, level: 80,
    team: unit === 'enemy' ? 'enemy' : 'ally',
    ...(unit === 'enemy' ? { toughness: 10, weaknesses: ['ice'] } : {}),
    ...(unit.endsWith('-spirit') ? { summoner: unit[0]!, element: 'ice' } : {}),
    stats: { hp: white(1e6), def: white(1000), spd: white(130 - index),
      all_dmg: { mode: 'split', convertible: 0, converted: 0 } },
  }));
  const gear = (owner: string, rank: 1 | 5) => coneFactories[id]!(owner, {
    id, level: 80, rank, params: tables.cones[id].ranks[rank].params,
  });
  const activate = (holder: string): Step => ({ kind: 'skillUse', use: {
    actor: holder + '-spirit', skill: 'probe', category: 'skill', gameplayType: 'servant', execute: () => [],
  } });
  const strike = (toughness = 0): Step => ({ kind: 'attack', attack: {
    actor: 'a-spirit', label: 'probe', category: 'skill', element: 'ice',
    hits: [{ targets: ['enemy'], flat: 1000, crit: false, toughness }],
  } });
  const key = id === 23042 ? 'cone-vulnerability' : 'nightfall';
  const battle = new BattleRuntime({
    id: 'dual-cone', version: '1', entities, points: 3, pointLimit: 5,
    profiles: units.map(unit => ({
      id: unit, behaviors: unit === 'a' ? [gear('a', a)] : unit === 'b' ? [gear('b', b)] : [],
      skills: [{ id: 'wait', name: 'Wait', category: 'basic', plan: () => [] }],
    })),
    opening: [
      activate(reverse ? 'b' : 'a'), strike(), activate(reverse ? 'a' : 'b'), strike(10),
      { kind: 'compute', run(view) {
        const active = view.modifiers.filter(m => m.key === key);
        expect(active.map(m => m.source).sort()).toEqual(['a', 'b']);
        return [{ kind: 'removeModifier', id: active.find(m => m.source === remove)!.id, reason: 'probe' }];
      } },
      strike(),
    ],
  });
  const state = battle.advance();
  expect(state.status, state.diagnostic).toBe('waiting');
  expect(state.diagnostic).toBeUndefined();
  const damage = battle.history().filter(e => e.kind === 'damage').map(e => e.detail as BattleDamageTrace);
  expect(damage.map(d => d.kind)).toEqual(['regular', 'regular', 'break', 'regular']);
  const value = (rank: number) => id === 23042 ? (rank === 1 ? 0.18 : 0.36) : (rank === 1 ? 0.2 : 0.3);
  const strongest = Math.max(value(a), value(b));
  const actual = damage.map(d => id === 23042 ? d.result.vulnerability.sum : d.result.defense.ignore);
  expect(actual).toEqual([value(reverse ? b : a), strongest, strongest, value(remove === 'a' ? b : a)]);
  if (id === 23049) {
    const ownBonus = a === 1 ? 0.3 : 0.6;
    const bonuses = damage.flatMap(d => d.kind === 'regular' ? [d.result.boost.sum] : []);
    expect(bonuses).toEqual([reverse ? 0 : ownBonus, ownBonus, remove === 'a' ? 0 : ownBonus]);
  }
});
