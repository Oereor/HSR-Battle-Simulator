import { expect, it } from 'vitest';
import locked from '../src/battle/data/acheron-moc.json' with { type: 'json' };
import { BattleRuntime } from '../src/battle/runtime.js';
import { sparkleProfile } from '../src/battle/profiles/allies/sparkle.js';
import { acheronProfile } from '../src/battle/profiles/allies/acheron.js';
import type { PlayerData } from '../src/battle/scene-types.js';
import type { EntityDefinition } from '../src/battle/types.js';

const sparkle = locked.players.find(p => p.id === 'sparkle') as PlayerData;
const acheron = locked.players.find(p => p.id === 'acheron') as PlayerData;
const split = (white: number) => ({ mode: 'split' as const, white, convertible: white, converted: 0 });
function unit(id: string, team: 'ally' | 'enemy', slot: number): EntityDefinition {
  return { id, name: id, team, slot, profile: team === 'enemy' ? 'enemy' : id, level: 80, natural: id === 'actor',
    stats: { hp: split(50000), spd: split(100), atk: split(1000), def: split(500) } };
}
function fixture() {
  const battle = new BattleRuntime({
    id: 'sparkle-aura', version: '1', points: 3, pointLimit: 5, enemyCapacity: 5, opening: [],
    entities: [unit('sparkle', 'ally', 1), unit('acheron', 'ally', 2), unit('actor', 'ally', 3),
      unit('first', 'enemy', 1), { ...unit('immune', 'enemy', 2), immuneToDebuffs: true }],
    profiles: [sparkleProfile(sparkle), acheronProfile(acheron), { id: 'enemy', skills: [] },
      { id: 'actor', skills: [
        { id: 'pay', name: 'pay', category: 'skill', pay: () => [{ kind: 'points', actor: 'actor', amount: -1 }],
          plan: () => [{ kind: 'attack', attack: { actor: 'actor', label: 'check', category: 'skill', element: 'wind',
            hits: [{ targets: ['first', 'immune'], flat: 100, crit: false }] } }] },
        { id: 'support', name: 'support', category: 'skill', pay: () => [{ kind: 'points', actor: 'actor', amount: -1 }],
          plan: () => [] },
        { id: 'spawn', name: 'spawn', category: 'basic', plan: () => [
          { kind: 'spawn', entity: unit('left', 'enemy', 3) }, { kind: 'spawn', entity: unit('right', 'enemy', 4) },
        ] },
        { id: 'expire', name: 'expire', category: 'basic', plan: view => [
          { kind: 'removeModifier', id: view.modifiers.find(m => m.key === 'illusion')!.id, reason: 'expired' },
        ] },
      ] },
    ],
  });
  const dream = () => battle.inspectEntity('acheron').resources.find(r => r.id === 'slashed-dream')!.value;
  function play(id: string) {
    const before = battle.advance();
    expect(before.status, before.diagnostic).toBe('waiting');
    battle.submit(before.window!.id, id);
    const state = battle.advance();
    expect(state.status, state.diagnostic).not.toBe('blocked');
    return state.modifiers.filter(m => m.key === 'illusion/recipient');
  }
  return { play, battle, dream };
}

it('applies a single debuff, updates its values through the parent and honors immunity', () => {
  const { play, battle, dream } = fixture();
  const initial = play('pay');
  expect(initial).toHaveLength(1);
  expect(initial[0]).toMatchObject({ holder: 'first', values: { debuff: 1 }, dispellable: false });
  expect(play('pay')).toEqual(initial);
  expect(dream()).toBe(0);
  const effects = battle.inspectEntity('first').effects.filter(m => m.name === '易伤');
  expect(effects).toHaveLength(1);
  expect(effects[0]).toMatchObject({ id: initial[0]!.id, stacks: 2 });
  const hits = battle.history().filter(e => e.kind === 'damage').map(e => e.detail);
  expect(hits).toMatchObject([1.04, 1, 1.08, 1].map(multiplier => ({ result: { vulnerability: { multiplier } } })));
  expect(play('expire')).toEqual([]);
});

it('applies vulnerability to two new enemies and charges Slashed Dream once for their shared action', () => {
  const { play, dream } = fixture();
  play('pay');
  expect(play('spawn').map(m => m.holder)).toEqual(['first', 'left', 'right']);
  expect(dream()).toBe(1);
  play('support');
  expect(dream()).toBe(1);
});
