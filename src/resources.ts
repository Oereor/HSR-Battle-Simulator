import type { EntityId, EntityInstance, Resource, ResourceAmount, ResourcePool, Team } from './model.js';

export interface ResourceMutation {
  readonly target: EntityId;
  readonly resource: Resource;
  readonly delta: number;
}

export interface ResourceReceipt {
  readonly poolKey: string;
  readonly target: EntityId;
  readonly resource: Resource;
  readonly team?: Team;
  readonly requested: number;
  readonly delta: number;
  readonly before: number;
  readonly value: number;
  readonly previousMax: number;
  readonly max: number;
}

export interface PaymentPlan {
  readonly actor: EntityId;
  readonly alternative: number;
}

export interface PaymentReceipt {
  readonly actor: EntityId;
  readonly alternative: number;
}

export interface CommittedPayment {
  readonly receipt: PaymentReceipt;
  readonly changes: ResourceReceipt[];
}

interface Host {
  getEntity(id: EntityId): EntityInstance;
  readonly teamBP: Record<Team, ResourcePool>;
}

interface Address {
  readonly poolKey: string;
  readonly target: EntityId;
  readonly resource: Resource;
  readonly team?: Team;
  readonly pool?: ResourcePool;
}

interface Change {
  readonly pool: ResourcePool;
  readonly receipt: ResourceReceipt;
}

interface Line {
  readonly id: EntityId;
  readonly payers: readonly EntityId[];
  readonly resource: Resource;
  readonly amount: bigint;
  readonly key: string;
}

// Every finite Number.toString has at most 324 fractional decimal places.
// Additive resource math operates on those exact decimal values.
const decimalPlaces = 324;

function units(value: number, label: string): bigint {
  if (!Number.isFinite(value)) throw new RangeError(label + ' must be finite');
  const [mantissa = '', exponent = '0'] = value.toString().split('e');
  const fractionLength = mantissa.split('.')[1]?.length ?? 0;
  return BigInt(mantissa.replace('.', '')) * 10n ** BigInt(decimalPlaces + Number(exponent) - fractionLength);
}

function representable(value: bigint): number | undefined {
  const rounded = Number(value.toString() + 'e-' + decimalPlaces);
  return Number.isFinite(rounded) && units(rounded, 'Resource') === value ? rounded : undefined;
}

function exact(value: bigint, label: string): number {
  const result = representable(value);
  if (result === undefined) throw new RangeError(label + ' is not exactly representable as a resource number');
  return result;
}

function nonnegative(value: number, label: string): bigint {
  const result = units(value, label);
  if (result < 0n) throw new RangeError(label + ' must be nonnegative');
  return result;
}

function validIdentity(resource: Resource): void {
  switch (resource.kind) {
    case 'energy':
    case 'teamBP':
    case 'entityBP': return;
    case 'special':
      if (typeof resource.key !== 'string' || resource.key.length === 0) throw new RangeError('Special resource requires a nonempty key');
      return;
    default: throw new RangeError('Unsupported resource kind ' + String((resource as Resource).kind));
  }
}

export function validateResourceCosts(costs: readonly (readonly ResourceAmount[])[] | undefined): void {
  for (const alternative of costs ?? []) {
    for (const { resource, amount } of alternative) {
      validIdentity(resource);
      nonnegative(amount, 'Resource cost');
    }
  }
}

export class ResourceLedger {
  private readonly plans = new WeakMap<PaymentPlan, readonly Line[]>();
  private readonly committed = new WeakMap<PaymentReceipt, readonly Line[]>();

  constructor(private readonly host: Host) {}

  key(id: EntityId, resource: Resource): string { return this.address(id, resource).poolKey; }

  resource(id: EntityId, resource: Resource): number {
    return this.requirePool(this.address(id, resource)).value;
  }

  changeResource(id: EntityId, resource: Resource, delta: number): ResourceReceipt | undefined {
    return this.changeBatch([{ target: id, resource, delta }])[0];
  }

  /** One amount per physical pool. Equal fan-out amounts coalesce, conflicting amounts reject the batch. */
  changeBatch(entries: readonly ResourceMutation[]): ResourceReceipt[] {
    const unique = new Map<string, { readonly address: Address; readonly requested: number }>();
    for (const { target, resource, delta } of entries) {
      units(delta, 'Resource delta');
      const address = this.address(target, resource);
      this.requirePool(address);
      const previous = unique.get(address.poolKey);
      if (previous !== undefined) {
        if (previous.requested !== delta) throw new RangeError('Conflicting deltas for shared resource ' + address.poolKey);
      } else {
        unique.set(address.poolKey, { address, requested: delta });
      }
    }
    const changes: Change[] = [];
    for (const { address, requested } of unique.values()) {
      if (requested !== 0) changes.push(this.propose(address, units(requested, 'Resource delta'), true));
    }
    return this.commit(changes);
  }

  /** Applies a signed multi-pool trade. All deltas net by address and must fit without clipping. */
  exchange(entries: readonly ResourceMutation[]): ResourceReceipt[] {
    const merged = new Map<string, { readonly address: Address; readonly delta: bigint }>();
    for (const { target, resource, delta } of entries) {
      const address = this.address(target, resource);
      this.requirePool(address);
      const amount = units(delta, 'Exchange delta');
      const previous = merged.get(address.poolKey);
      merged.set(address.poolKey, { address: previous?.address ?? address, delta: (previous?.delta ?? 0n) + amount });
    }
    return this.commit([...merged.values()].filter(change => change.delta !== 0n)
      .map(({ address, delta }) => this.propose(address, delta, false)));
  }

  resize(id: EntityId, resource: Resource, capacity: number): ResourceReceipt | undefined {
    return this.resizeBatch([{ target: id, resource, capacity }])[0];
  }

  resizeBatch(entries: readonly { readonly target: EntityId; readonly resource: Resource; readonly capacity: number }[]): ResourceReceipt[] {
    const unique = new Map<string, number>();
    const changes: Change[] = [];
    for (const { target, resource, capacity } of entries) {
      const limit = nonnegative(capacity, 'Resource capacity');
      const address = this.address(target, resource);
      if (unique.has(address.poolKey)) {
        if (unique.get(address.poolKey) !== capacity) throw new RangeError('Conflicting sizes for ' + address.poolKey);
        continue;
      }
      unique.set(address.poolKey, capacity);
      const pool = this.requirePool(address);
      if (capacity === pool.max) continue;
      const before = units(pool.value, 'Resource balance');
      const value = Math.min(capacity, pool.value);
      const receipt = this.makeReceipt(address, pool, 0,
        exact((before > limit ? limit : before) - before, 'Resize delta'), value, capacity);
      changes.push({ pool, receipt });
    }
    return this.commit(changes);
  }

  planPayment(id: EntityId, costs: readonly (readonly ResourceAmount[])[] | undefined): PaymentPlan | undefined {
    const entity = this.host.getEntity(id);
    if (!entity.alive || entity.removed) return undefined;
    validateResourceCosts(costs);
    for (const [alternative, costsForMode] of (costs?.length ? costs : [[]]).entries()) {
      const lines = this.aggregate(id, costsForMode);
      if (lines.every(line => this.canDebit(line))) {
        const plan = Object.freeze({ actor: id, alternative });
        this.plans.set(plan, lines);
        return plan;
      }
    }
    return undefined;
  }

  pay(plan: PaymentPlan): ResourceReceipt[] { return this.commitPayment(plan).changes; }

  commitPayment(plan: PaymentPlan): CommittedPayment {
    const lines = this.plans.get(plan);
    if (lines === undefined) throw new RangeError('Unknown or already committed payment plan');
    const entity = this.host.getEntity(plan.actor);
    if (!entity.alive || entity.removed) throw new RangeError('Entity unavailable for payment: ' + plan.actor);
    const changes = lines.map(line => {
      if (line.payers.some(id => !this.active(id))) throw new RangeError('Payer unavailable for payment: ' + line.key);
      return this.propose(this.resolveLine(line), -line.amount, false);
    });
    const committed = this.commit(changes);
    const receipt = Object.freeze({ actor: plan.actor, alternative: plan.alternative });
    this.plans.delete(plan);
    this.committed.set(receipt, lines);
    return { changes: committed, receipt };
  }

  /** Refunds precisely the committed lines, including after actor death. Fails atomically if any pool lacks room. */
  refund(receipt: PaymentReceipt): ResourceReceipt[] {
    const lines = this.committed.get(receipt);
    if (lines === undefined) throw new RangeError('Unknown or already refunded payment receipt');
    const changes = lines.map(line => this.propose(this.resolveLine(line), line.amount, false));
    const refunded = this.commit(changes);
    this.committed.delete(receipt);
    return refunded;
  }

  private aggregate(id: EntityId, fees: readonly ResourceAmount[]): Line[] {
    const lines = new Map<string, Line>();
    for (const { resource, amount, payer = id } of fees) {
      if (amount === 0) continue;
      const key = this.key(payer, resource);
      const previous = lines.get(key);
      const total = (previous?.amount ?? 0n) + units(amount, 'Resource cost');
      lines.set(key, {
        id: previous?.id ?? payer, payers: [...new Set([...(previous?.payers ?? []), payer])],
        resource: { ...resource }, amount: total, key,
      });
    }
    return [...lines.values()];
  }

  private active(id: EntityId): boolean {
    const payer = this.host.getEntity(id);
    return payer.alive && !payer.removed;
  }

  private canDebit(line: Line): boolean {
    if (!line.payers.every(id => this.active(id))) return false;
    const address = this.resolveLine(line);
    if (address.pool === undefined || representable(line.amount) === undefined) return false;
    const available = units(this.requirePool(address).value, 'Resource balance');
    return available >= line.amount && representable(available - line.amount) !== undefined;
  }

  private resolveLine(line: Line): Address {
    const address = this.address(line.id, line.resource);
    if (address.poolKey !== line.key) throw new Error('Resource pool changed for payment: ' + line.key);
    return address;
  }

  private propose(address: Address, delta: bigint, cap: boolean): Change {
    const pool = this.requirePool(address);
    const before = units(pool.value, 'Resource balance');
    const limit = units(pool.max, 'Resource capacity');
    const after = before + delta;
    if (after < 0n) throw new RangeError('Insufficient balance for ' + address.poolKey);
    if (after > limit && !cap) throw new RangeError('Insufficient capacity for ' + address.poolKey);
    const value = after > limit ? limit : after;
    return {
      pool,
      receipt: this.makeReceipt(address, pool, exact(delta, 'Requested delta'), exact(value - before, 'Actual delta'),
        exact(value, 'Resource balance'), pool.max),
    };
  }

  private makeReceipt(
    address: Address, pool: ResourcePool, requested: number, delta: number, value: number, max: number,
  ): ResourceReceipt {
    return {
      poolKey: address.poolKey, target: address.target, resource: { ...address.resource },
      ...(address.team === undefined ? {} : { team: address.team }),
      requested, delta, before: pool.value, value, previousMax: pool.max, max,
    };
  }

  private commit(changes: readonly Change[]): ResourceReceipt[] {
    const pools = new Set<ResourcePool>();
    for (const { pool } of changes) {
      if (pools.has(pool)) throw new RangeError('Distinct resource addresses alias one pool');
      pools.add(pool);
    }
    for (const { pool, receipt } of changes) {
      pool.max = receipt.max;
      pool.value = receipt.value;
    }
    return changes.map(({ receipt }) => receipt);
  }

  private address(id: EntityId, resource: Resource): Address {
    validIdentity(resource);
    const entity = this.host.getEntity(id);
    const team = resource.kind === 'teamBP' ? entity.team : undefined;
    const poolKey = JSON.stringify([
      resource.kind,
      team ?? id,
      ...(resource.kind === 'special' ? [resource.key] : []),
    ]);
    const pool = this.pool(entity, resource);
    return { poolKey, target: id, resource, ...(team === undefined ? {} : { team }), ...(pool === undefined ? {} : { pool }) };
  }

  private pool(entity: EntityInstance, resource: Resource): ResourcePool | undefined {
    switch (resource.kind) {
      case 'energy': return entity.energy;
      case 'entityBP': return entity.entityBP;
      case 'teamBP': return this.host.teamBP[entity.team];
      case 'special': return Object.hasOwn(entity.special, resource.key) ? entity.special[resource.key] : undefined;
    }
  }

  private requirePool(address: Address): ResourcePool {
    if (address.pool === undefined) throw new RangeError('Unknown resource ' + address.poolKey);
    const { value, max } = address.pool;
    if (nonnegative(value, 'Resource balance') > nonnegative(max, 'Resource capacity')) {
      throw new RangeError('Resource balance exceeds capacity: ' + address.poolKey);
    }
    return address.pool;
  }
}
