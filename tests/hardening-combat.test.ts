import { describe, expect, it } from 'vitest';
import type { EntityInstance } from '../src/model.js';
import { CombatResolution, type DamageFormula } from '../src/resolution.js';

function fixture(options: { readonly random?: () => number; readonly damage?: DamageFormula } = {}) {
  const actor: EntityInstance = {
    id: 'a', definitionId: 'fixture:attacker', kind: 'avatar', team: 'allies', alive: true, removed: false,
    baseStats: { attack: 20, defense: 3, speed: 0 }, health: { hp: 100, max: 100, shield: 0 }, skills: [], special: {},
  };
  const foe: EntityInstance = {
    id: 'b', definitionId: 'fixture:target', kind: 'monster', team: 'enemies', alive: true, removed: false,
    baseStats: { attack: 9, defense: 5, speed: 0 }, health: { hp: 100, max: 100, shield: 0 },
    toughness: { value: 5, max: 5 }, skills: [], special: {},
  };
  const event: EntityInstance = {
    id: 'c', definitionId: 'fixture:untargetable', kind: 'battleEvent', team: 'allies', alive: true, removed: false,
    baseStats: { attack: 0, defense: 0, speed: 0 }, skills: [], special: {},
  };
  const entities = new Map([actor, foe, event].map(value => [value.id, value]));
  const getEntity = (id: string) => {
    const result = entities.get(id);
    if (result === undefined) throw new Error('Unknown fixture entity ' + id);
    return result;
  };
  const combat = new CombatResolution({ getEntity, stat: (id, stat) => getEntity(id).baseStats[stat] ?? 0, ...options });
  return { combat, actor, foe };
}

describe('staged damage resolution', () => {
  it('carries damage inputs, identities and crit outcome through independently committed stages', () => {
    let rolls = 0;
    const { combat, foe } = fixture({ random: () => { rolls++; return 0.4; } });
    const context = combat.prepareAttack({
      actor: 'a', target: 'b', power: 1.2, element: 'ember', kind: 'chain', skillKind: 'skill',
      skillId: 'fixture:skill', actionId: 'action-1', executionId: 'exec-1', attackId: 'attack-1', hitId: 'hit-2',
      critChance: 0.5, critDamage: 0.5, resistance: 0.3, penetration: 0.1, damageBoost: 0.25, multiplier: 1.4,
    });
    expect(context).toMatchObject({
      actor: 'a', target: 'b', attack: 20, defense: 5, element: 'ember', kind: 'chain', skillKind: 'skill',
      skillId: 'fixture:skill', actionId: 'action-1', executionId: 'exec-1', attackId: 'attack-1', hitId: 'hit-2',
      critChance: 0.5, critDamage: 0.5, critical: true, roll: 0.4,
    });
    expect(rolls).toBe(1);
    const computed = combat.attackDamage(context!);
    expect(computed).toBeCloseTo(39.9);
    expect(foe.health?.hp).toBe(100);
    const applied = combat.directDamage('b', computed);
    expect(applied.amount).toBeCloseTo(39.9);
    expect(foe.health?.hp).toBeCloseTo(60.1);
  });

  it('draws only for uncertain applicable crits and gives the threshold to a non-crit', () => {
    const values = [0.25, 0.5];
    let draws = 0;
    const { combat, foe } = fixture({ random: () => values[draws++]! });
    const input = { actor: 'a', target: 'b', power: 0, critChance: 0.5 };
    expect(combat.prepareAttack(input)?.critical).toBe(true);
    expect(combat.prepareAttack(input)?.critical).toBe(false);
    expect(combat.prepareAttack({ ...input, critChance: 0 })?.critical).toBe(false);
    expect(combat.prepareAttack({ ...input, critChance: 1 })?.critical).toBe(true);
    expect(combat.prepareAttack({ ...input, critical: false })?.critical).toBe(false);
    expect(combat.prepareAttack({ ...input, target: 'c' })).toBeUndefined();
    foe.removed = true;
    expect(combat.prepareAttack(input)).toBeUndefined();
    expect(draws).toBe(2);
  });

  it('requires valid deterministic randomness and validates damage before HP or shield mutation', () => {
    const input = { actor: 'a', target: 'b', power: 1, critChance: 0.5 };
    expect(() => fixture().combat.prepareAttack(input)).toThrow(/injected RNG/);
    expect(() => fixture({ random: () => 1 }).combat.prepareAttack(input)).toThrow(/injected RNG/);
    expect(() => fixture().combat.prepareAttack({ ...input, critChance: 1.1 })).toThrow(/Crit chance/);
    const { combat, foe } = fixture({ damage: () => Number.POSITIVE_INFINITY });
    combat.shield('b', 8, 'layer');
    expect(() => combat.resolveAttack({ ...input, critChance: 0 })).toThrow(/Damage must be finite/);
    expect(foe.health).toEqual({ hp: 100, max: 100, shield: 8 });
    expect(combat.shields('b')).toEqual([{ ownerId: 'layer', value: 8 }]);
  });

  it('accepts a simple existing strategy and supports richer custom formulas', () => {
    const oldStyle = ({ power, attack, defense }: { power: number; attack: number; defense: number }) => power + attack - defense;
    expect(fixture({ damage: oldStyle }).combat.resolveAttack({ actor: 'a', target: 'b', power: 2 })).toMatchObject({ amount: 17 });
    const { combat } = fixture({ damage: context => {
      expect(Object.isFrozen(context)).toBe(true);
      return context.element === 'stone' ? 3 : 0;
    } });
    expect(combat.resolveAttack({ actor: 'a', target: 'b', power: 1, element: 'stone' })).toMatchObject({ amount: 3 });
  });
});

describe('shield layers and entity state', () => {
  it('consumes shield layers in installation order and preserves additional ownership', () => {
    const { combat, foe } = fixture();
    expect(combat.shield('b', 4, 'm-first')).toEqual({ value: 4, delta: 4 });
    combat.shield('b', 7, 'm-second');
    combat.shield('b', 2, 'm-first');
    combat.shield('b', 3);
    expect(combat.directDamage('b', 8)).toEqual({
      amount: 0, absorbed: 8, died: false,
      consumed: [{ ownerId: 'm-first', amount: 6 }, { ownerId: 'm-second', amount: 2 }],
    });
    expect(combat.shields('b')).toEqual([{ ownerId: 'm-second', value: 5 }, { value: 3 }]);
    expect(combat.clearShield('b', 'm-second')).toEqual({ value: 3, delta: -5 });
    expect(combat.clearShield('b', 'm-second')).toEqual({ value: 3, delta: 0 });
    expect(foe.health?.shield).toBe(3);
    expect(combat.directDamage('b', 5)).toMatchObject({ amount: 2, absorbed: 3, consumed: [{ amount: 3 }] });
    expect(combat.heal('b', 1000)).toBe(2);
  });

  it('can clear one owner across recipients even if one has been removed', () => {
    const { combat, foe } = fixture();
    combat.shield('b', 3, 'm-shared');
    combat.shield('a', 4, 'm-shared');
    combat.shield('a', 2, 'm-other');
    foe.removed = true;
    expect(combat.clearOwnedShields('m-shared')).toEqual([
      { target: 'b', value: 0, delta: -3 }, { target: 'a', value: 2, delta: -4 },
    ]);
    expect(combat.shields('a')).toEqual([{ ownerId: 'm-other', value: 2 }]);
    expect(combat.shields('b')).toEqual([]);
  });

  it('rejects overflow and successive invisible grants before mutating layers', () => {
    const { combat } = fixture();
    combat.shield('b', 1e308, 'm-large');
    expect(() => combat.shield('b', 1e308, 'm-huge')).toThrow(/Shield total must be finite/);
    expect(() => combat.shield('b', 1, 'm-tiny')).toThrow(/below aggregate numeric precision/);
    expect(combat.shields('b')).toEqual([{ ownerId: 'm-large', value: 1e308 }]);
  });

  it('emits the break transition once and leaves death and heal irreversible absent a resurrection operation', () => {
    const { combat, foe } = fixture();
    expect(combat.toughness('b', 2)).toEqual({ value: 3, delta: -2, broken: false });
    expect(combat.toughness('b', 10)).toEqual({ value: 0, delta: -3, broken: true });
    expect(combat.toughness('b', 1)).toEqual({ value: 0, delta: 0, broken: false });
    expect(combat.directDamage('b', 300)).toMatchObject({ amount: 100, died: true });
    expect(foe.alive).toBe(false);
    expect(combat.directDamage('b', 1).died).toBe(false);
    expect(combat.heal('b', 5)).toBe(0);
    expect(combat.shield('b', 5, 'm-new')).toEqual({ value: 0, delta: 0 });
  });
});

it('rejects a rounded shield debit larger than the incoming attack without mutating health', () => {
  const { combat, foe } = fixture();
  combat.shield('b', 1e16, 'owner');
  expect(() => combat.directDamage('b', 1.5)).toThrow(/not representable/);
  expect(combat.shields('b')).toEqual([{ ownerId: 'owner', value: 1e16 }]);
  expect(foe.health).toEqual({ hp: 100, max: 100, shield: 1e16 });
});
