import { describe, expect, it } from 'vitest';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { BattleDefinition, DamageTrace, EntityDefinition, Step } from '../../src/battle/types.js';

function entity(id: string, team: EntityDefinition['team'], overrides: Partial<EntityDefinition> = {}): EntityDefinition {
  const white = (value: number) => ({ mode: 'split' as const, white: value, convertible: value, converted: 0 });
  return {
    id, name: id, profile: id, team, slot: 1, level: 80,
    stats: { hp: white(50_000), def: white(1000), spd: white(team === 'ally' ? 100 : 80) },
    ...overrides,
  };
}

function scenario(opening: readonly Step[], defender = entity('target', 'enemy', {
  toughness: 60, weaknesses: ['quantum'],
}), attacker = entity('ally', 'ally')): BattleDefinition {
  return {
    id: 'weakness-break', version: '1', opening, points: 3, pointLimit: 5, simplifiedBreak: true,
    entities: [attacker, defender], profiles: [attacker, defender].map(({ id }) => ({
      id, skills: [{ id: 'wait', name: 'Wait', category: 'basic', plan: () => [] }],
    })),
  };
}

function damage(battle: BattleRuntime): DamageTrace[] {
  return battle.history().filter(({ kind }) => kind === 'damage').map(({ detail }) => detail as DamageTrace);
}

describe('Ordinary weakness break', () => {
  it('uses pre-hit toughness for every segment of ordinary direct damage', () => {
    const battle = new BattleRuntime(scenario([{ kind: 'attack', attack: {
      actor: 'ally', label: 'Three segments', element: 'quantum', category: 'skill',
      hits: [30, 30, 0].map(toughness => ({ targets: ['target'], flat: 100, toughness, crit: false })),
    } }]));
    battle.advance();
    expect(damage(battle).map(({ result }) => result.mitigation.toughnessMultiplier)).toEqual([0.9, 0.9, 1]);
  });
});
