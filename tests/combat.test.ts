import { describe, expect, it } from 'vitest';
import { CombatResolution, type DamageFormula } from '../src/resolution.js';
import { ResourceLedger } from '../src/resources.js';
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
  const resources = new ResourceLedger({ getEntity, teamBP: pools });
  const combat = new CombatResolution({
    getEntity,
    stat: (id, stat) => getEntity(id).baseStats[stat] ?? 0,
    ...(damage ? { damage } : {}),
  });
  return { resources, combat, actor, partner, target, noHealth };
}

describe('ResourceLedger prototype invariants', () => {
  it('keeps energy, special energy, personal BP, and each team pool separate', () => {
    const { resources, actor, partner, target } = fixture();
    expect(resources.changeResource(actor.id, energy, 10)).toMatchObject({ resource: energy, value: 10, delta: 6 });
    expect(resources.changeResource(actor.id, energy, 1)).toMatchObject({ requested: 1, delta: 0 });
    expect(resources.resource(actor.id, specialEnergy)).toBe(7);
    expect(resources.changeResource(actor.id, entityBP, -2)).toMatchObject({ resource: entityBP, value: 2, delta: -2 });
    expect(resources.resource(partner.id, entityBP)).toBe(4);
    expect(resources.changeResource(actor.id, teamBP, -2)).toMatchObject({ resource: teamBP, team: 'allies', value: 1, delta: -2 });
    expect(resources.resource(partner.id, teamBP)).toBe(1);
    expect(resources.resource(target.id, teamBP)).toBe(1);
    expect(resources.changeResource(target.id, teamBP, 2)?.team).toBe('enemies');
    expect(resources.resource(actor.id, teamBP)).toBe(1);
  });

  it('rejects overspending, missing pools, and prototype keys without mutation', () => {
    const { resources, actor } = fixture();
    expect(() => resources.changeResource(actor.id, energy, -5)).toThrow(/Insufficient .*energy/);
    expect(() => resources.changeResource(actor.id, { kind: 'special', key: 'missing' }, 1)).toThrow(/Unknown .*missing/);
    expect(() => resources.resource(actor.id, { kind: 'special', key: 'toString' })).toThrow(/Unknown .*toString/);
    expect(() => resources.changeResource(actor.id, teamBP, NaN)).toThrow(RangeError);
    expect(resources.resource(actor.id, energy)).toBe(4);
    expect(resources.resource(actor.id, teamBP)).toBe(3);
  });

  it('aggregates duplicate costs and chooses the first complete affordable alternative', () => {
    const { resources, actor } = fixture();
    const plan = resources.planPayment(actor.id, [
      [{ resource: energy, amount: 3 }, { resource: energy, amount: 2 }],
      [{ resource: energy, amount: 2 }, { resource: teamBP, amount: 2 }, { resource: energy, amount: 1 }],
      [{ resource: specialEnergy, amount: 1 }],
    ]);
    expect(plan).toEqual({ actor: actor.id, alternative: 1 });
    expect(resources.resource(actor.id, energy)).toBe(4);
    expect(resources.resource(actor.id, teamBP)).toBe(3);
    expect(resources.pay(plan!)).toMatchObject([
      { resource: energy, value: 1, delta: -3 },
      { resource: teamBP, team: 'allies', value: 1, delta: -2 },
    ]);
    expect(resources.resource(actor.id, specialEnergy)).toBe(7);
    expect(() => resources.pay(plan!)).toThrow(/already committed/);
  });

  it('revalidates every debit and leaves earlier pools intact when a later debit fails', () => {
    const { resources, actor, partner } = fixture();
    const plan = resources.planPayment(actor.id, [[{ resource: energy, amount: 3 }, { resource: teamBP, amount: 3 }]]);
    expect(plan).toBeDefined();
    resources.changeResource(partner.id, teamBP, -1);

    expect(() => resources.pay(plan!)).toThrow(/Insufficient .*teamBP/);
    expect(resources.resource(actor.id, energy)).toBe(4);
    expect(resources.resource(actor.id, teamBP)).toBe(2);
  });

  it('supports free costs and absent-resource fallback without a success mutation on total failure', () => {
    const { resources, actor } = fixture();
    const absent = { kind: 'special', key: 'missing' } as const;
    expect(resources.planPayment(actor.id, [[{ resource: absent, amount: 1 }]])).toBeUndefined();
    const free = resources.planPayment(actor.id, undefined);
    expect(resources.pay(free!)).toEqual([]);
    const fallback = resources.planPayment(actor.id, [
      [{ resource: absent, amount: 1 }],
      [{ resource: specialEnergy, amount: 1 }],
    ]);
    expect(fallback?.alternative).toBe(1);
    expect(resources.pay(fallback!)).toMatchObject([{ resource: specialEnergy, value: 6, delta: -1 }]);
    expect(resources.resource(actor.id, energy)).toBe(4);
  });
});

describe('CombatResolution prototype invariants', () => {
  it('uses shield first, reports actual damage and healing, and records death once', () => {
    const { combat, actor, target } = fixture();
    expect(combat.shield(target.id, 8)).toEqual({ value: 8, delta: 8 });
    expect(combat.resolveAttack({ actor: actor.id, target: target.id, power: 2 })).toMatchObject({ amount: 9, absorbed: 8, died: false });
    expect(combat.heal(target.id, 100)).toBe(9);
    expect(combat.directDamage(target.id, 100)).toMatchObject({ amount: 30, absorbed: 0, died: true });
    expect(target.alive).toBe(false);
    expect(combat.directDamage(target.id, 1)).toMatchObject({ amount: 0, absorbed: 0, died: false });
    expect(combat.heal(target.id, 100)).toBe(0);
    expect(combat.shield(target.id, 10)).toEqual({ value: 0, delta: 0 });
  });

  it('supports a configurable formula and rejects invalid output before mutating state', () => {
    const { combat, actor, target } = fixture(({ power, attack, defense }) => power + attack + defense);
    expect(combat.resolveAttack({ actor: actor.id, target: target.id, power: 2 })).toMatchObject({ amount: 15, absorbed: 0, died: false });
    const invalid = fixture(() => Infinity);
    expect(() => invalid.combat.resolveAttack({ actor: invalid.actor.id, target: invalid.target.id, power: 1 })).toThrow(/Damage must be finite/);
    expect(invalid.target.health?.hp).toBe(30);
  });

  it('reports toughness break only on a positive-to-zero transition', () => {
    const { combat, target } = fixture();
    expect(combat.toughness(target.id, 2)).toEqual({ value: 8, delta: -2, broken: false });
    expect(combat.toughness(target.id, 99)).toEqual({ value: 0, delta: -8, broken: true });
    expect(combat.toughness(target.id, 1)).toEqual({ value: 0, delta: 0, broken: false });
  });

  it('ignores removed entities and missing health and toughness components', () => {
    const { combat, actor, target, noHealth } = fixture();
    target.removed = true;
    expect(combat.resolveAttack({ actor: actor.id, target: target.id, power: 1 })).toMatchObject({ amount: 0, absorbed: 0, died: false });
    expect(combat.directDamage(noHealth.id, 100)).toMatchObject({ amount: 0, absorbed: 0, died: false });
    expect(combat.toughness(noHealth.id, 10)).toEqual({ value: 0, delta: 0, broken: false });
    expect(noHealth.alive).toBe(true);
  });
});
