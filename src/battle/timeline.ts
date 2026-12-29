import type { ActionOrderRelation, NaturalActionGroup, TimelineAdjustment } from './types.js';

interface Fraction { readonly n: bigint; readonly d: bigint }

function fraction(n: bigint, d = 1n): Fraction {
  if (d <= 0n) throw new Error('Invalid timeline denominator');
  let a = n < 0n ? -n : n;
  let b = d;
  while (b !== 0n) [a, b] = [b, a % b];
  return { n: n / a, d: d / a };
}

function decimal(value: number): Fraction {
  if (!Number.isFinite(value)) throw new Error('Invalid finite timeline value');
  const [mantissa, power = '0'] = value.toString().split('e');
  const [whole, tail = ''] = mantissa!.split('.');
  const exponent = Number(power) - tail.length;
  const digits = BigInt(whole + tail);
  return exponent >= 0 ? fraction(digits * 10n ** BigInt(exponent)) : fraction(digits, 10n ** BigInt(-exponent));
}

const zero = fraction(0n);
export interface StageTiming {
  readonly firstCycleAV: number;
  readonly subsequentCycleAV: number;
  readonly resetCycleOnWave: boolean;
  readonly resetActionsOnWave: boolean;
}

export const defaultStageTiming: StageTiming = Object.freeze({
  firstCycleAV: 150, subsequentCycleAV: 100, resetCycleOnWave: true, resetActionsOnWave: true,
});
export const FULL_AG = 10_000;
const full = fraction(BigInt(FULL_AG));
const add = (a: Fraction, b: Fraction) => fraction(a.n * b.d + b.n * a.d, a.d * b.d);
const subtract = (a: Fraction, b: Fraction) => fraction(a.n * b.d - b.n * a.d, a.d * b.d);
const multiply = (a: Fraction, b: Fraction) => fraction(a.n * b.n, a.d * b.d);
const divide = (a: Fraction, b: Fraction) => fraction(a.n * b.d, a.d * b.n);
const compare = (a: Fraction, b: Fraction) => {
  const difference = a.n * b.d - b.n * a.d;
  return difference < 0n ? -1 : difference > 0n ? 1 : 0;
};

function asNumber({ n, d }: Fraction): number {
  if (n === 0n) return 0;
  // Convert once, avoiding Infinity/Infinity on a long timeline.
  const places = 20 + d.toString().length - n.toString().replace('-', '').length;
  const digits = places >= 0 ? n * 10n ** BigInt(places) / d : n / (d * 10n ** BigInt(-places));
  return Number(digits + 'e' + -places);
}

interface Slot {
  readonly id: string;
  readonly entity: string;
  readonly due: Fraction;
  readonly speed: Fraction;
  readonly effectiveSpeed: number;
  readonly eligible: boolean;
  readonly follow?: { readonly entity: string; readonly interval: number };
  readonly ordinal: number;
  readonly ownerAction?: string;
  readonly oneShot?: boolean;
  readonly suspendedAt?: Fraction;
}

/** Mutable only inside a BattleState transaction. Public projections contain plain data. */
export class Timeline {
  private clock = zero;
  private cycleAt: Fraction;
  private readonly firstCycle: Fraction;
  private readonly subsequentCycle: Fraction;
  private serial = 0;
  private slots = new Map<string, Slot>();
  private relations: readonly ActionOrderRelation[] = [];

  constructor(private readonly timing: StageTiming = defaultStageTiming) {
    if (![timing.firstCycleAV, timing.subsequentCycleAV].every(av => Number.isFinite(av) && av > 0))
      throw new Error('Invalid stage cycle length');
    this.firstCycle = decimal(timing.firstCycleAV);
    this.subsequentCycle = decimal(timing.subsequentCycleAV);
    this.cycleAt = this.firstCycle;
  }

  clone(): Timeline {
    const draft = new Timeline(this.timing);
    draft.clock = this.clock;
    draft.cycleAt = this.cycleAt;
    draft.serial = this.serial;
    draft.slots = new Map(this.slots);
    draft.relations = this.relations;
    return draft;
  }

  get av(): number { return asNumber(this.clock); }

  get cycleRemainingAV(): number { return asNumber(subtract(this.cycleAt, this.clock)); }

  isAfterAV(at: Fraction, av: number): boolean { return compare(at, decimal(av)) > 0; }

  isAtOrAfterAV(at: Fraction, av: number): boolean { return compare(at, decimal(av)) >= 0; }

  moveToAV(av: number): void { this.move(decimal(av)); }

  private remaining({ due, speed, suspendedAt }: Slot): Fraction {
    return multiply(subtract(due, suspendedAt ?? this.clock), speed);
  }

  gauge(entity: string): number | undefined {
    const slot = this.slots.get(entity);
    return slot && asNumber(this.remaining(slot));
  }

  add(entity: string, ratio: number, effectiveSpeed: number, eligible = true, follow?: Slot['follow'], ordinal = 0): void {
    if (!Number.isFinite(effectiveSpeed) || effectiveSpeed <= 0 || ratio < 0) throw new Error('Invalid natural action seed');
    const speed = decimal(effectiveSpeed);
    const due = add(this.clock, divide(multiply(full, decimal(ratio)), speed));
    if (follow && (!Number.isSafeInteger(follow.interval) || follow.interval < 2 || follow.entity === entity))
      throw new Error('Invalid alternating action link');
    const previousFollower = follow && this.slots.get(follow.entity);
    if (follow && ordinal === 0 && previousFollower?.oneShot && previousFollower.suspendedAt === undefined)
      this.slots.delete(follow.entity);
    // A new action joins the back of an existing tie, even on a reused entity.
    this.slots.delete(entity);
    this.slots.set(entity, { id: 'natural:' + ++this.serial, entity, due, speed, effectiveSpeed, eligible,
      ordinal, ...(follow ? { follow } : {}) });
    if (follow && ordinal % follow.interval === 0 && previousFollower?.suspendedAt === undefined) this.link(entity, follow.entity);
    else this.stabilize();
  }

  isFollower(entity: string): boolean {
    return !!this.slots.get(entity)?.oneShot;
  }

  link(owner: string, follower: string): void {
    const source = this.slots.get(owner);
    if (!source || source.oneShot || this.slots.has(follower)) throw new Error('Invalid timeline link');
    const id = 'natural:' + ++this.serial;
    this.slots.set(follower, { id, entity: follower, due: source.due, speed: source.speed,
      effectiveSpeed: source.effectiveSpeed, eligible: source.eligible, ordinal: 0, oneShot: true, ownerAction: source.id });
    this.relations = [...this.relations, { before: source.id, after: id }];
    this.stabilize();
  }

  reconcile(speeds: ReadonlyMap<string, number>, absent?: ReadonlySet<string>): void {
    let changed = false;
    for (const [entity, slot] of this.slots) {
      const effectiveSpeed = speeds.get(entity);
      if (effectiveSpeed === undefined) {
        this.slots.delete(entity);
        changed = true;
      } else if (slot.ownerAction) {
        if (slot.suspendedAt !== undefined || absent?.has(entity)) changed = true;
      } else {
        const suspendedAt = absent?.has(entity) ? slot.suspendedAt ?? this.clock : undefined;
        const nextSpeed = slot.oneShot ? slot.effectiveSpeed : effectiveSpeed;
        if (suspendedAt === slot.suspendedAt && nextSpeed === slot.effectiveSpeed) continue;
        const speed = decimal(nextSpeed);
        const next = { ...slot, speed, effectiveSpeed: nextSpeed, due: add(suspendedAt ?? this.clock, divide(this.remaining(slot), speed)) };
        if (suspendedAt === undefined) delete next.suspendedAt;
        else next.suspendedAt = suspendedAt;
        this.slots.set(entity, next);
        changed = true;
      }
    }
    if (changed) {
      for (const [entity, slot] of this.slots) {
        if (!slot.ownerAction) continue;
        const source = [...this.slots.values()].find(s => s.id === slot.ownerAction);
        if (!source) this.slots.delete(entity);
        else if (absent?.has(entity)) {
          this.slots.set(entity, { ...slot, suspendedAt: slot.suspendedAt ?? this.clock });
        } else {
          const next = { ...slot, due: source.due, speed: source.speed, effectiveSpeed: source.effectiveSpeed };
          if (source.suspendedAt === undefined) delete next.suspendedAt;
          else next.suspendedAt = source.suspendedAt;
          this.slots.set(entity, next);
        }
      }
      this.retainTies();
      this.stabilize();
    }
  }

  begin(entity: string): string {
    const slot = this.slots.get(entity);
    if (!slot || slot.suspendedAt !== undefined || compare(slot.due, this.clock) !== 0 || !slot.eligible)
      throw new Error('Natural action is not ready');
    // The due follower survives its owner's start, detached from the next turn.
    for (const [key, child] of this.slots) {
      if (child.ownerAction !== slot.id) continue;
      const detached = { ...child };
      delete detached.ownerAction;
      this.slots.set(key, detached);
    }
    if (slot.oneShot) this.slots.delete(entity);
    else this.add(entity, 1, slot.effectiveSpeed, false, slot.follow, slot.ordinal + 1);
    this.retainTies();
    return slot.id;
  }

  unlock(entity: string): void {
    const slot = this.slots.get(entity);
    if (!slot || slot.eligible) return;
    this.slots.set(entity, { ...slot, eligible: true });
    for (const [key, child] of this.slots)
      if (child.ownerAction === slot.id) this.slots.set(key, { ...child, eligible: true });
  }

  resetForWave(entities: ReadonlySet<string>): void {
    if (this.timing.resetCycleOnWave) this.cycleAt = add(this.clock, this.firstCycle);
    if (!this.timing.resetActionsOnWave) return;
    const reset = new Set<string>();
    for (const [entity, slot] of this.slots) {
      if (!entities.has(entity) || slot.suspendedAt !== undefined) continue;
      this.slots.set(entity, { ...slot, due: add(this.clock, divide(full, slot.speed)) });
      reset.add(slot.id);
    }
    this.relations = this.relations.filter(({ before, after }) => !reset.has(before) && !reset.has(after));
    this.stabilize();
  }

  private retainTies(): void {
    const byId = new Map([...this.slots.values()].map((slot) => [slot.id, slot]));
    this.relations = this.relations.filter(({ before, after }) => {
      const left = byId.get(before);
      const right = byId.get(after);
      return left && right && compare(left.due, right.due) === 0;
    });
  }

  private groups(reorder = false, activeOnly = false): Slot[][] {
    const sorted = [...this.slots.values()].filter(slot => !activeOnly || slot.suspendedAt === undefined);
    if (reorder) sorted.sort((a, b) => compare(a.due, b.due));
    const groups: Slot[][] = [];
    for (const slot of sorted) {
      const last = groups.at(-1);
      if (last && compare(last[0]!.due, slot.due) === 0) last.push(slot);
      else groups.push([slot]);
    }
    return groups;
  }

  private groupRelations(group: readonly Slot[]): readonly ActionOrderRelation[] {
    const ids = new Set(group.map(({ id }) => id));
    return this.relations.filter(({ before, after }) => ids.has(before) && ids.has(after));
  }

  // Keep the last committed queue as the tie breaker. Reconstructing from
  // entity registration order would lose a speed change followed by a tie.
  private stabilize(): void {
    const sorted = new Map<string, Slot>();
    for (const group of this.groups(true)) {
      const edges = this.groupRelations(group);
      while (group.length) {
        const index = edges.length === 0 ? 0 : group.findIndex(slot =>
          !edges.some(edge => edge.after === slot.id && group.some(other => other.id === edge.before)));
        if (index < 0) throw new Error('Cyclic action order constraints');
        const slot = group.splice(index, 1)[0]!;
        sorted.set(slot.entity, slot);
      }
    }
    this.slots = sorted;
  }

  project(): readonly NaturalActionGroup[] {
    return this.groups(false, true).map((group) => {
      const relations = this.groupRelations(group);
      const candidate = group.find(({ eligible }) => eligible);
      return {
        remainingAV: asNumber(subtract(group[0]!.due, this.clock)),
        actions: group.map(({ id, entity, effectiveSpeed, eligible }) => ({ id, entity, effectiveSpeed, eligible })),
        relations,
        candidates: candidate ? [candidate.id] : [],
      };
    });
  }

  next(allowUncontestedCycle = false) {
    const slot = [...this.slots.values()].find(({ eligible, suspendedAt }) => eligible && suspendedAt === undefined);
    if (!slot && allowUncontestedCycle) return { at: this.cycleAt, candidates: [], cycle: true };
    if (!slot) throw new Error('没有可调度的自然行动');
    if (compare(this.cycleAt, slot.due) < 0) return { at: this.cycleAt, candidates: [], cycle: true };
    return { at: slot.due, candidates: [slot], cycle: false };
  }

  startCycle(): void {
    this.move(this.cycleAt);
    this.cycleAt = add(this.cycleAt, this.subsequentCycle);
  }

  move(at: Fraction): void {
    if (compare(at, this.clock) < 0) throw new Error('Timeline cannot move backward');
    this.clock = at;
  }

  adjust(effect: TimelineAdjustment, active: (entity: string) => boolean, temporarilyDeparted?: (entity: string) => boolean) {
    const before = this.slots;
    const previous = this.relations;
    const touched = new Set<string>();
    const applied: { entity: string; action: string; amount: number }[] = [];
    this.slots = new Map(before);
    const targets = new Set<string>();
    for (const target of effect.targets) {
      const { entity } = target;
      if (targets.has(entity)) throw new Error('Duplicate action adjustment target: ' + entity);
      targets.add(entity);
      const slot = before.get(entity);
      if (!slot || slot.oneShot) continue;
      const inQueue = slot.suspendedAt === undefined && active(entity);
      if ((!inQueue && !temporarilyDeparted?.(entity)) ||
          (!slot.eligible && (effect.kind === 'advanceBatch' || effect.kind === 'setActionReady') &&
            !effect.adjustCurrentTurn)) continue;
      const gauge = this.remaining(slot);
      const ratio = 'ratio' in target ? target.ratio : undefined;
      const raw = ratio === undefined ? zero : subtract(gauge, multiply(decimal(ratio), full));
      const next = raw.n < 0n ? zero : raw;
      const due = add(slot.suspendedAt ?? this.clock, divide(next, slot.speed));
      this.slots.set(entity, { ...slot, due });
      if (effect.kind !== 'breakDelay' && (ratio === undefined || ratio > 0)) touched.add(slot.id);
      const amount = asNumber(subtract(next, gauge));
      applied.push({ entity, action: slot.id, amount });
      if (!inQueue) continue;
      for (const child of before.values()) {
        if (child.ownerAction !== slot.id || child.suspendedAt !== undefined || !active(child.entity)) continue;
        this.slots.set(child.entity, { ...child, due });
        if (touched.has(slot.id)) touched.add(child.id);
        applied.push({ entity: child.entity, action: child.id, amount });
      }
    }
    const previousById = new Map([...before.values()].map((slot) => [slot.id, slot]));
    const previouslyOrdered = (a: string, b: string) => previous.some(({ before, after }) => before === a && after === b);
    const declared = 'order' in effect ? effect.order ?? [] : [];
    const relations: ActionOrderRelation[] = [];
    for (const group of this.groups(true, true)) {
      const edges = new Map(group.map(({ id }) => [id, new Set<string>()]));
      for (const a of group) for (const b of group) {
        if (a === b) continue;
        if (a.ownerAction === b.id || b.ownerAction === a.id) {
          if (b.ownerAction === a.id) edges.get(a.id)!.add(b.id);
          continue;
        }
        const explicit = declared.some(({ before, after }) => before === a.entity && after === b.entity);
        const inverse = declared.some(({ before, after }) => before === b.entity && after === a.entity);
        if ((explicit || inverse) && touched.has(a.id) && touched.has(b.id)) {
          if (explicit) edges.get(a.id)!.add(b.id);
          continue;
        }
        const aTouched = touched.has(a.id);
        const bTouched = touched.has(b.id);
        const oldOrder = compare(previousById.get(a.id)!.due, previousById.get(b.id)!.due);
        if (aTouched && !bTouched || aTouched && bTouched && oldOrder < 0 ||
            aTouched === bTouched && oldOrder === 0 && previouslyOrdered(a.id, b.id)) edges.get(a.id)!.add(b.id);
      }
      // Materialize reachability so a later speed split can remove an intermediate node.
      for (const { id: through } of group) for (const children of edges.values()) {
        if (children.has(through)) for (const successor of edges.get(through)!) children.add(successor);
      }
      for (const [before, successors] of edges) {
        if (successors.has(before)) throw new Error('Cyclic action order constraints');
        for (const after of successors) relations.push({ before, after });
      }
    }
    this.relations = relations;
    this.stabilize();
    return applied;
  }
}
