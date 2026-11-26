import type { EntityId, EntityInstance, Resource, ResourceAmount, ResourcePool, SkillDefinition, Stat, Team } from './model.js';

export type DamageFormula = (input: Readonly<{ power: number; attack: number; defense: number }>) => number;

export interface ResourceChange {
  readonly resource: Resource;
  readonly team?: Team;
  readonly value: number;
  readonly delta: number;
}

export interface PaymentPlan {
  readonly actor: EntityId;
  readonly alternative: number;
}

interface CombatHost {
  getEntity(id: EntityId): EntityInstance;
  stat(id: EntityId, stat: Stat): number;
  readonly teamBP: Record<Team, ResourcePool>;
  readonly damage?: DamageFormula;
}

interface DamageResult {
  readonly amount: number;
  readonly absorbed: number;
  readonly died: boolean;
}

interface ValueChange {
  readonly value: number;
  readonly delta: number;
}

const defaultDamage: DamageFormula = ({ power, attack, defense }) => Math.max(0, attack * power - defense);

function nonnegativeAmount(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) throw new RangeError(`${label} must be finite and nonnegative`);
}

function resourceKey(resource: Resource): string {
  return resource.kind === 'special' ? `special:${resource.key}` : resource.kind;
}

function aggregateCosts(costs: readonly ResourceAmount[]): ResourceAmount[] {
  const totals = new Map<string, ResourceAmount>();
  for (const { resource, amount } of costs) {
    const key = resourceKey(resource);
    nonnegativeAmount(amount, `Cost for ${key}`);
    if (amount === 0) continue;
    const total = (totals.get(key)?.amount ?? 0) + amount;
    nonnegativeAmount(total, `Total cost for ${key}`);
    totals.set(key, { resource: { ...resource }, amount: total });
  }
  return [...totals.values()];
}

export function validateCosts(costs: SkillDefinition['costs']): void {
  for (const alternative of costs ?? []) aggregateCosts(alternative);
}

export class CombatSystems {
  private readonly plans = new WeakMap<PaymentPlan, readonly ResourceAmount[]>();
  private readonly damageFormula: DamageFormula;

  constructor(private readonly host: CombatHost) {
    this.damageFormula = host.damage ?? defaultDamage;
  }

  resource(id: EntityId, resource: Resource): number {
    return this.requirePool(this.host.getEntity(id), resource).value;
  }

  changeResource(id: EntityId, resource: Resource, delta: number): ResourceChange | undefined {
    if (!Number.isFinite(delta)) throw new RangeError('Resource delta must be finite');
    const entity = this.host.getEntity(id);
    const pool = this.requirePool(entity, resource);
    const previous = pool.value;
    if (delta < -previous) throw new RangeError(`Insufficient ${resourceKey(resource)} for entity ${id}`);
    const value = Math.min(pool.max, previous + delta);
    if (value === previous) {
      if (delta < 0) throw new RangeError('Resource debit is below numeric precision');
      return undefined;
    }
    pool.value = value;
    return this.resourceChange(entity, resource, value, value - previous);
  }

  planPayment(id: EntityId, costs: SkillDefinition['costs']): PaymentPlan | undefined {
    const entity = this.host.getEntity(id);
    if (!entity.alive || entity.removed) return undefined;
    const alternatives = costs?.length ? costs : [[]];
    for (const [alternative, costs] of alternatives.entries()) {
      const entries = aggregateCosts(costs);
      if (entries.every(({ resource, amount }) => {
        const value = this.pool(entity, resource)?.value ?? 0;
        return value >= amount && value - amount < value;
      })) {
        const plan = Object.freeze({ actor: id, alternative });
        this.plans.set(plan, entries);
        return plan;
      }
    }
    return undefined;
  }

  pay(plan: PaymentPlan): ResourceChange[] {
    const entries = this.plans.get(plan);
    if (!entries) throw new RangeError('Unknown or already committed payment plan');
    const entity = this.host.getEntity(plan.actor);
    if (!entity.alive || entity.removed) throw new RangeError(`Entity ${plan.actor} is unavailable for payment`);

    const debits = entries.map(({ resource, amount }) => {
      const pool = this.requirePool(entity, resource);
      if (pool.value < amount) throw new RangeError(`Insufficient ${resourceKey(resource)} for entity ${plan.actor}`);
      const value = pool.value - amount;
      if (value === pool.value) throw new RangeError('Resource debit is below numeric precision');
      return { pool, change: this.resourceChange(entity, resource, value, value - pool.value) };
    });
    for (const { pool, change } of debits) pool.value = change.value;
    this.plans.delete(plan);
    return debits.map(({ change }) => change);
  }

  damage(actor: EntityId, target: EntityId, power: number): DamageResult {
    if (!this.activeEntity(target)?.health) return { amount: 0, absorbed: 0, died: false };
    nonnegativeAmount(power, 'Attack power');
    const attack = this.host.stat(actor, 'attack');
    const defense = this.host.stat(target, 'defense');
    return this.directDamage(target, this.damageFormula({ power, attack, defense }));
  }

  directDamage(target: EntityId, amount: number): DamageResult {
    const entity = this.activeEntity(target);
    const health = entity?.health;
    if (!health) return { amount: 0, absorbed: 0, died: false };
    nonnegativeAmount(amount, 'Damage');

    const shieldBefore = health.shield;
    const hpBefore = health.hp;
    const shielding = Math.min(shieldBefore, amount);
    health.shield -= shielding;
    health.hp = Math.max(0, hpBefore - (amount - shielding));
    const died = health.hp === 0;
    if (died) entity.alive = false;
    return { amount: hpBefore - health.hp, absorbed: shieldBefore - health.shield, died };
  }

  heal(target: EntityId, amount: number): number {
    const health = this.activeEntity(target)?.health;
    if (!health) return 0;
    nonnegativeAmount(amount, 'Healing');
    const previous = health.hp;
    health.hp = Math.min(health.max, previous + amount);
    return health.hp - previous;
  }

  shield(target: EntityId, amount: number): ValueChange {
    const health = this.activeEntity(target)?.health;
    if (!health) return { value: 0, delta: 0 };
    nonnegativeAmount(amount, 'Shield gain');
    const previous = health.shield;
    const value = previous + amount;
    nonnegativeAmount(value, 'Shield total');
    health.shield = value;
    return { value, delta: value - previous };
  }

  toughness(target: EntityId, amount: number): ValueChange & { readonly broken: boolean } {
    const pool = this.activeEntity(target)?.toughness;
    if (!pool) return { value: 0, delta: 0, broken: false };
    nonnegativeAmount(amount, 'Toughness damage');
    const previous = pool.value;
    pool.value = Math.max(0, previous - amount);
    return { value: pool.value, delta: pool.value - previous, broken: previous > 0 && pool.value === 0 };
  }

  private activeEntity(id: EntityId): EntityInstance | undefined {
    const entity = this.host.getEntity(id);
    return entity.alive && !entity.removed ? entity : undefined;
  }

  private pool(entity: EntityInstance, resource: Resource): ResourcePool | undefined {
    switch (resource.kind) {
      case 'energy': return entity.energy;
      case 'entityBP': return entity.entityBP;
      case 'teamBP': return this.host.teamBP[entity.team];
      case 'special': return Object.hasOwn(entity.special, resource.key) ? entity.special[resource.key] : undefined;
    }
  }

  private requirePool(entity: EntityInstance, resource: Resource): ResourcePool {
    const pool = this.pool(entity, resource);
    if (!pool) throw new RangeError(`Unknown ${resourceKey(resource)} for entity ${entity.id}`);
    return pool;
  }

  private resourceChange(entity: EntityInstance, resource: Resource, value: number, delta: number): ResourceChange {
    return resource.kind === 'teamBP'
      ? { resource: { ...resource }, team: entity.team, value, delta }
      : { resource: { ...resource }, value, delta };
  }
}
