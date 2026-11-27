import type { EntityId, EntityInstance, SkillKind, Stat } from './model.js';

export interface AttackInput {
  readonly actor: EntityId;
  readonly target: EntityId;
  readonly power: number;
  readonly kind?: string;
  readonly element?: string;
  readonly skillKind?: SkillKind;
  readonly actionId?: string;
  readonly executionId?: string;
  readonly skillId?: string;
  readonly attackId?: string;
  readonly hitId?: string;
  readonly critChance?: number;
  readonly critDamage?: number;
  readonly critical?: boolean;
  readonly resistance?: number;
  readonly penetration?: number;
  readonly damageBoost?: number;
  readonly multiplier?: number;
}

export interface DamageContext extends AttackInput {
  readonly kind: string;
  readonly attack: number;
  readonly defense: number;
  readonly critChance: number;
  readonly critDamage: number;
  readonly critical: boolean;
  readonly roll?: number;
  readonly resistance: number;
  readonly penetration: number;
  readonly damageBoost: number;
  readonly multiplier: number;
}

export type DamageFormula = (context: Readonly<DamageContext>) => number;

interface Host {
  getEntity(id: EntityId): EntityInstance;
  stat(id: EntityId, stat: Stat): number;
  readonly random?: () => number;
  readonly damage?: DamageFormula;
}

export interface ShieldLayer {
  readonly ownerId?: string;
  readonly value: number;
}

export interface ShieldConsumption {
  readonly ownerId?: string;
  readonly amount: number;
}

export interface DamageResult {
  readonly amount: number;
  readonly absorbed: number;
  readonly died: boolean;
  readonly consumed: readonly ShieldConsumption[];
}

export interface ValueChange {
  readonly value: number;
  readonly delta: number;
}

type Health = NonNullable<EntityInstance['health']>;
type Layers = Map<string | undefined, number>;

function finite(value: number, label: string): number {
  if (!Number.isFinite(value)) throw new RangeError(label + ' must be finite');
  return value;
}

function nonnegative(value: number, label: string): number {
  if (finite(value, label) < 0) throw new RangeError(label + ' must be nonnegative');
  return value;
}

function options(input: AttackInput) {
  const critChance = nonnegative(input.critChance ?? 0, 'Crit chance');
  if (critChance > 1) throw new RangeError('Crit chance must be in [0, 1]');
  const damageBoost = finite(input.damageBoost ?? 0, 'Damage boost');
  if (damageBoost < -1) throw new RangeError('Damage boost must be at least -1');
  return {
    critChance,
    critDamage: nonnegative(input.critDamage ?? 0, 'Crit damage'),
    resistance: finite(input.resistance ?? 0, 'Damage resistance'),
    penetration: nonnegative(input.penetration ?? 0, 'Resistance penetration'),
    damageBoost,
    multiplier: nonnegative(input.multiplier ?? 1, 'Conditional multiplier'),
  };
}

// A project formula. Strategies can use the complete immutable context.
const defaultDamage: DamageFormula = context => {
  const base = Math.max(0, context.attack * context.power - context.defense);
  const critical = context.critical ? 1 + context.critDamage : 1;
  const resistance = Math.max(0, 1 - (context.resistance - context.penetration));
  return base * critical * resistance * (1 + context.damageBoost) * context.multiplier;
};

function zeroDamage(): DamageResult {
  return { amount: 0, absorbed: 0, died: false, consumed: [] };
}

export class CombatResolution {
  /** Layers retain installation order per target; further grants to a layer keep its position. */
  private readonly layers = new Map<EntityId, Layers>();
  private readonly formula: DamageFormula;

  constructor(private readonly host: Host) {
    this.formula = host.damage ?? defaultDamage;
  }

  prepareAttack(input: AttackInput): DamageContext | undefined {
    if (!this.active(input.target)?.health) return undefined;
    const attack = nonnegative(this.host.stat(input.actor, 'attack'), 'Attack stat');
    const defense = nonnegative(this.host.stat(input.target, 'defense'), 'Defense stat');
    const power = nonnegative(input.power, 'Attack power');
    const modifiers = options(input);
    const roll = input.critical === undefined && modifiers.critChance > 0 && modifiers.critChance < 1
      ? this.random()
      : undefined;
    const critical = input.critical ?? (roll === undefined ? modifiers.critChance === 1 : roll < modifiers.critChance);
    return {
      ...input, ...modifiers, kind: input.kind ?? 'attack', power, attack, defense, critical,
      ...(roll === undefined ? {} : { roll }),
    };
  }

  attackDamage(context: Readonly<DamageContext>): number {
    nonnegative(context.attack, 'Attack stat');
    nonnegative(context.defense, 'Defense stat');
    nonnegative(context.power, 'Attack power');
    options(context);
    return nonnegative(this.formula(Object.freeze({ ...context })), 'Damage');
  }

  resolveAttack(input: AttackInput): DamageResult & { readonly context?: DamageContext } {
    const context = this.prepareAttack(input);
    return context === undefined ? zeroDamage()
      : { ...this.directDamage(input.target, this.attackDamage(context)), context };
  }

  directDamage(target: EntityId, amount: number): DamageResult {
    nonnegative(amount, 'Damage');
    const entity = this.active(target);
    const health = entity?.health;
    if (!health) return zeroDamage();

    const current = this.currentLayers(target, health);
    const next = new Map(current);
    const consumed: ShieldConsumption[] = [];
    let remaining = amount;
    for (const [ownerId, value] of current) {
      if (remaining <= 0) break;
      const requested = Math.min(remaining, value);
      const updated = value - requested;
      const absorbed = value - updated;
      const slack = requested * 1e-9;
      if (absorbed === 0 || Math.abs(absorbed - requested) > slack) {
        throw new RangeError('Shield consumption is not representable at this precision');
      }
      if (updated === 0) next.delete(ownerId);
      else next.set(ownerId, updated);
      remaining -= requested;
      consumed.push({ ...(ownerId === undefined ? {} : { ownerId }), amount: requested });
    }

    const previous = health.hp;
    const nextHP = Math.max(0, previous - Math.max(0, remaining));
    this.storeLayers(target, health, next);
    health.hp = nextHP;
    const died = nextHP === 0;
    if (died) entity.alive = false;
    return { amount: previous - nextHP, absorbed: consumed.reduce((sum, layer) => sum + layer.amount, 0), died, consumed };
  }

  heal(target: EntityId, amount: number): number {
    nonnegative(amount, 'Healing');
    const health = this.active(target)?.health;
    if (!health) return 0;
    const previous = health.hp;
    health.hp = Math.min(health.max, previous + amount);
    return health.hp - previous;
  }

  shield(target: EntityId, amount: number, ownerId?: string): ValueChange {
    nonnegative(amount, 'Shield grant');
    const health = this.active(target)?.health;
    if (!health) return { value: 0, delta: 0 };
    if (amount === 0) return { value: health.shield, delta: 0 };
    const next = new Map(this.currentLayers(target, health));
    const prior = next.get(ownerId) ?? 0;
    const value = finite(prior + amount, 'Shield layer');
    if (value === prior) throw new RangeError('Shield grant is below numeric precision');
    next.set(ownerId, value);
    return this.storeLayers(target, health, next, true);
  }

  /** Removes only the named contribution. A removal works when its target is already dead. */
  clearShield(target: EntityId, ownerId: string): ValueChange {
    const health = this.host.getEntity(target).health;
    if (!health) return { value: 0, delta: 0 };
    const next = new Map(this.currentLayers(target, health));
    if (!next.delete(ownerId)) return { value: health.shield, delta: 0 };
    return this.storeLayers(target, health, next);
  }

  /** Returns target-local changes in ledger order, including grants to entities other than the owner. */
  clearOwnedShields(ownerId: string): (ValueChange & { readonly target: EntityId })[] {
    const changes: (ValueChange & { readonly target: EntityId })[] = [];
    for (const [target, layers] of this.layers) {
      if (layers.has(ownerId)) changes.push({ target, ...this.clearShield(target, ownerId) });
    }
    return changes;
  }

  shields(target: EntityId): readonly ShieldLayer[] {
    const health = this.host.getEntity(target).health;
    if (!health) return [];
    return [...this.currentLayers(target, health)].map(([ownerId, value]) => ({
      ...(ownerId === undefined ? {} : { ownerId }), value,
    }));
  }

  toughness(target: EntityId, amount: number): ValueChange & { readonly broken: boolean } {
    nonnegative(amount, 'Toughness damage');
    const pool = this.active(target)?.toughness;
    if (!pool) return { value: 0, delta: 0, broken: false };
    const previous = pool.value;
    pool.value = Math.max(0, previous - amount);
    return { value: pool.value, delta: pool.value - previous, broken: previous > 0 && pool.value === 0 };
  }

  private active(id: EntityId): EntityInstance | undefined {
    const entity = this.host.getEntity(id);
    return entity.alive && !entity.removed ? entity : undefined;
  }

  private currentLayers(id: EntityId, health: Health): Layers {
    const layers = this.layers.get(id);
    if (layers !== undefined) return layers;
    return health.shield > 0 ? new Map([[undefined, health.shield]]) : new Map();
  }

  private storeLayers(id: EntityId, health: Health, next: Layers, granting = false): ValueChange {
    let total = 0;
    for (const value of next.values()) total = finite(total + value, 'Shield total');
    const delta = total - health.shield;
    if (granting && delta <= 0) throw new RangeError('Shield grant is below aggregate numeric precision');
    if (next.size === 0) this.layers.delete(id);
    else this.layers.set(id, next);
    health.shield = total;
    return { value: total, delta };
  }

  private random(): number {
    const roll = this.host.random?.();
    if (roll === undefined || !Number.isFinite(roll) || roll < 0 || roll >= 1) {
      throw new RangeError('Combat requires injected RNG output in [0, 1)');
    }
    return roll;
  }
}
