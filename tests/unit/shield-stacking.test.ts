import { expect, it } from 'vitest';
import { BattleState, consumeModifierTurn } from '../../src/battle/state.js';
import type { Effect, EntityDefinition } from '../../src/battle/types.js';

function setup() {
  const entities: EntityDefinition[] = ['holder', 'friend', 'enemy'].map((id, index) => ({
    id, name: id, profile: id, team: id === 'enemy' ? 'enemy' : 'ally', slot: index + 1, level: 80,
    stats: { hp: { mode: 'total', effective: 1000 }, spd: { mode: 'total', effective: 100 } },
  }));
  return new BattleState({
    id: 'shield-stacking', version: '1', profiles: [], opening: [], points: 3, pointLimit: 5, entities,
  });
}

function shield(id: string, hpShield: number, shieldStackCap?: number, source = 'holder'): Effect {
  return {
    kind: 'modifier',
    modifier: { id, key: 'barrier', name: 'Barrier', holder: 'holder', source, hpShield,
      lifetime: { entity: 'holder', turns: 3 } },
    ...(shieldStackCap === undefined ? {} : { shieldStackCap }),
  };
}

function damage(amount: number): Effect {
  return { kind: 'fixedDamage', source: 'enemy', target: 'holder', amount };
}

it('stacks promptly against the remaining shield, refreshes its lifetime, and caps the resulting amount', () => {
  const state = setup();
  state.effects('test', [shield('main', 70, 120), damage(25)]);
  state.commit('turn', (draft, publish) => consumeModifierTurn(draft, draft.modifiers.get('main')!, publish));
  expect(state.view().modifiers).toMatchObject([{ hpShield: 45, lifetime: { turns: 2 } }]);

  const events = state.effects('test', [shield('main', 100, 120), shield('main', 5, 80)]);
  expect(events).toMatchObject([
    { kind: 'modifierChanged', modifier: { hpShield: 120, lifetime: { turns: 3 } } },
    { kind: 'modifierChanged', modifier: { hpShield: 80, lifetime: { turns: 3 } } },
  ]);
  expect(state.view().modifiers).toMatchObject([{ id: 'main', hpShield: 80 }]);
});

it('keeps different sources separate and uses a new shield identity after depletion', () => {
  const state = setup();
  state.effects('test', [shield('main', 45, 70), shield('second', 80, 100, 'friend'), shield('main', 60, 70)]);
  const events = state.effects('test', [damage(105), shield('replacement', 55, 70)]);
  expect(events).toEqual(expect.arrayContaining([
    expect.objectContaining({ kind: 'modifierRemoved', reason: 'shieldDepleted',
      modifier: expect.objectContaining({ id: 'main' }) }),
  ]));
  expect(state.view().modifiers).toMatchObject([
    { id: 'second', hpShield: 45, source: 'friend' },
    { id: 'replacement', hpShield: 55, source: 'holder' },
  ]);
  expect(state.view().entities.find(e => e.definition.id === 'holder')?.hp).toBe(1000);
  expect(() => state.effects('test', [shield('replacement', 20, 70, 'friend')]))
    .toThrow('Inconsistent modifier identity');
});

it('preserves uncapped replacement and rejects malformed capped applications atomically', () => {
  const state = setup();
  state.effects('test', [shield('shield', 40), shield('shield', 25)]);
  for (const invalid of [NaN, -1, 0, Infinity]) {
    expect(() => state.effects('test', [damage(10), shield('shield', 50, invalid)])).toThrow('Invalid HP shield cap');
  }
  expect(() => state.effects('test', [shield('shield', -1, 20)])).toThrow('Invalid HP shield');
  expect(state.view().modifiers).toMatchObject([{ id: 'shield', hpShield: 25 }]);
});
