import { describe, expect, it } from 'vitest';
import { CombatSystems, type DamageFormula } from '../src/combat.js';
import type { EntityInstance, Resource, ResourcePool, Team } from '../src/model.js';

const energy = { kind: 'energy' } as const satisfies Resource;
const specialEnergy = { kind: 'special', key: 'energy' } as const satisfies Resource;
const entityBP = { kind: 'entityBP' } as const satisfies Resource;
const teamBP = { kind: 'teamBP' } as const satisfies Resource;

function createEntity(id: string, team: Team): EntityInstance {
  return {
    id,
    team,
    definitionId: id,
    kind: team === 'allies' ? 'avatar' : 'monster',
    alive: true,
    removed: false,
    baseStats: { attack: 10, defense: 3, speed: 6 },
    health: { hp: 30, max: 30, shield: 0 },
    toughness: { value: 10, max: 10 },
    energy: { value: 4, max: 10 },
    entityBP: { value: 4, max: 5 },
    special: { energy: { value: 7, max: 7 } },
    skills: [],
  };
}

function fixture(damage?: DamageFormula) {
  const actor = createEntity('actor', 'allies');
  const partner = createEntity('partner', 'allies');
  const target = createEntity('target', 'enemies');
  const noHealth: EntityInstance = {
    id: 'timer', definitionId: 'timer', team: 'allies', kind: 'battleEvent', alive: true, removed: false,
    baseStats: { speed: 6, attack: 0, defense: 0 }, skills: [], special: {},
  };
  const entities = new Map([actor, partner, target, noHealth].map((entity) => [entity.id, entity]));
  const pools: Record<Team, ResourcePool> = { allies: { value: 3, max: 5 }, enemies: { value: 1, max: 5 } };
  const getEntity = (id: string) => {
    const entity = entities.get(id);
    if (!entity) throw new Error(`Unknown fixture entity ${id}`);
    return entity;
  };
  const systems = new CombatSystems({
    getEntity,
    stat: (id, stat) => getEntity(id).baseStats[stat],
    teamBP: pools,
    ...(damage ? { damage } : {}),
  });
  return { systems, actor, partner, target, noHealth };
}

describe('CombatSystems resources', () => {
  it('keeps energy, special energy, personal BP, and each team pool separate', () => {
    const { systems, actor, partner, target } = fixture();
    expect(systems.changeResource(actor.id, energy, 10)).toEqual({ resource: energy, value: 10, delta: 6 });
    expect(systems.changeResource(actor.id, energy, 1)).toBeUndefined();
    expect(systems.resource(actor.id, specialEnergy)).toBe(7);
    expect(systems.changeResource(actor.id, entityBP, -2)).toEqual({ resource: entityBP, value: 2, delta: -2 });
    expect(systems.resource(partner.id, entityBP)).toBe(4);
    expect(systems.changeResource(actor.id, teamBP, -2)).toEqual({ resource: teamBP, team: 'allies', value: 1, delta: -2 });
    expect(systems.resource(partner.id, teamBP)).toBe(1);
    expect(systems.resource(target.id, teamBP)).toBe(1);
    expect(systems.changeResource(target.id, teamBP, 2)?.team).toBe('enemies');
    expect(systems.resource(actor.id, teamBP)).toBe(1);
  });

  it('rejects overspending, missing pools, and prototype keys without mutation', () => {
    const { systems, actor } = fixture();
    expect(() => systems.changeResource(actor.id, energy, -5)).toThrow(/Insufficient energy/);
    expect(() => systems.changeResource(actor.id, { kind: 'special', key: 'missing' }, 1)).toThrow(/Unknown special:missing/);
    expect(() => systems.resource(actor.id, { kind: 'special', key: 'toString' })).toThrow(/Unknown special:toString/);
    expect(() => systems.changeResource(actor.id, teamBP, NaN)).toThrow(RangeError);
    expect(systems.resource(actor.id, energy)).toBe(4);
    expect(systems.resource(actor.id, teamBP)).toBe(3);
  });

  it('aggregates duplicate costs and chooses the first complete affordable alternative', () => {
    const { systems, actor } = fixture();
    const plan = systems.planPayment(actor.id, [
      [{ resource: energy, amount: 3 }, { resource: energy, amount: 2 }],
      [{ resource: energy, amount: 2 }, { resource: teamBP, amount: 2 }, { resource: energy, amount: 1 }],
      [{ resource: specialEnergy, amount: 1 }],
    ]);
    expect(plan).toEqual({ actor: actor.id, alternative: 1 });
    expect(systems.resource(actor.id, energy)).toBe(4);
    expect(systems.resource(actor.id, teamBP)).toBe(3);
    expect(systems.pay(plan!)).toEqual([
      { resource: energy, value: 1, delta: -3 },
      { resource: teamBP, team: 'allies', value: 1, delta: -2 },
    ]);
    expect(systems.resource(actor.id, specialEnergy)).toBe(7);
    expect(() => systems.pay(plan!)).toThrow(/already committed/);
  });

  it('revalidates every debit and leaves earlier pools intact when a later debit fails', () => {
    const { systems, actor, partner } = fixture();
    const plan = systems.planPayment(actor.id, [[{ resource: energy, amount: 3 }, { resource: teamBP, amount: 3 }]]);
    expect(plan).toBeDefined();
    systems.changeResource(partner.id, teamBP, -1);

    expect(() => systems.pay(plan!)).toThrow(/Insufficient teamBP/);
    expect(systems.resource(actor.id, energy)).toBe(4);
    expect(systems.resource(actor.id, teamBP)).toBe(2);
  });

  it('supports free costs and absent-resource fallback without a success mutation on total failure', () => {
    const { systems, actor } = fixture();
    const absent = { kind: 'special', key: 'missing' } as const;
    expect(systems.planPayment(actor.id, [[{ resource: absent, amount: 1 }]])).toBeUndefined();
    const free = systems.planPayment(actor.id, undefined);
    expect(systems.pay(free!)).toEqual([]);
    const fallback = systems.planPayment(actor.id, [
      [{ resource: absent, amount: 1 }],
      [{ resource: specialEnergy, amount: 1 }],
    ]);
    expect(fallback?.alternative).toBe(1);
    expect(systems.pay(fallback!)).toEqual([{ resource: specialEnergy, value: 6, delta: -1 }]);
    expect(systems.resource(actor.id, energy)).toBe(4);
  });
});

describe('CombatSystems health and toughness', () => {
  it('uses shield first, reports actual damage and healing, and records death once', () => {
    const { systems, actor, target } = fixture();
    expect(systems.shield(target.id, 8)).toEqual({ value: 8, delta: 8 });
    expect(systems.damage(actor.id, target.id, 2)).toEqual({ amount: 9, absorbed: 8, died: false });
    expect(systems.heal(target.id, 100)).toBe(9);
    expect(systems.directDamage(target.id, 100)).toEqual({ amount: 30, absorbed: 0, died: true });
    expect(target.alive).toBe(false);
    expect(systems.directDamage(target.id, 1)).toEqual({ amount: 0, absorbed: 0, died: false });
    expect(systems.heal(target.id, 100)).toBe(0);
    expect(systems.shield(target.id, 10)).toEqual({ value: 0, delta: 0 });
  });

  it('supports a configurable formula and rejects invalid output before mutating state', () => {
    const { systems, actor, target } = fixture(({ power, attack, defense }) => power + attack + defense);
    expect(systems.damage(actor.id, target.id, 2)).toEqual({ amount: 15, absorbed: 0, died: false });
    const invalid = fixture(() => Infinity);
    expect(() => invalid.systems.damage(invalid.actor.id, invalid.target.id, 1)).toThrow(/Damage must be finite/);
    expect(invalid.target.health?.hp).toBe(30);
  });

  it('reports toughness break only on a positive-to-zero transition', () => {
    const { systems, target } = fixture();
    expect(systems.toughness(target.id, 2)).toEqual({ value: 8, delta: -2, broken: false });
    expect(systems.toughness(target.id, 99)).toEqual({ value: 0, delta: -8, broken: true });
    expect(systems.toughness(target.id, 1)).toEqual({ value: 0, delta: 0, broken: false });
  });

  it('ignores removed entities and missing health and toughness components', () => {
    const { systems, actor, target, noHealth } = fixture();
    target.removed = true;
    expect(systems.damage(actor.id, target.id, 1)).toEqual({ amount: 0, absorbed: 0, died: false });
    expect(systems.directDamage(noHealth.id, 100)).toEqual({ amount: 0, absorbed: 0, died: false });
    expect(systems.toughness(noHealth.id, 10)).toEqual({ value: 0, delta: 0, broken: false });
    expect(noHealth.alive).toBe(true);
  });
});
