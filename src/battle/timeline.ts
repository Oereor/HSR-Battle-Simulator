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
const firstCycle = fraction(150n);
const subsequentCycle = fraction(100n);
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
}

/** Mutable only inside a BattleState transaction. Public projections contain plain data. */
export class Timeline {
  private clock = zero;
  private cycleAt = firstCycle;
  private serial = 0;
  private slots = new Map<string, Slot>();
  private relations: readonly ActionOrderRelation[] = [];

  clone(): Timeline {
    const draft = new Timeline();
    draft.clock = this.clock;
    draft.cycleAt = this.cycleAt;
    draft.serial = this.serial;
    draft.slots = new Map(this.slots);
    draft.relations = this.relations;
    return draft;
  }

  get av(): number { return asNumber(this.clock); }

  get cycleRemainingAV(): number { return asNumber(subtract(this.cycleAt, this.clock)); }

  entityForAction(action: string): string | undefined {
    return [...this.slots.values()].find(({ id }) => id === action)?.entity;
  }

  private remaining({ due, speed }: Slot): Fraction {
    return multiply(subtract(due, this.clock), speed);
  }

  gauge(entity: string): number | undefined {
    const slot = this.slots.get(entity);
    return slot && asNumber(this.remaining(slot));
  }

  add(entity: string, ratio: number, effectiveSpeed: number, eligible = true): void {
    if (!Number.isFinite(effectiveSpeed) || effectiveSpeed <= 0 || ratio < 0) throw new Error('Invalid natural action seed');
    const speed = decimal(effectiveSpeed);
    const due = add(this.clock, divide(multiply(full, decimal(ratio)), speed));
    this.slots.set(entity, { id: 'natural:' + ++this.serial, entity, due, speed, effectiveSpeed, eligible });
  }

  reconcile(speeds: ReadonlyMap<string, number>): void {
    let changed = false;
    for (const [entity, slot] of this.slots) {
      const effectiveSpeed = speeds.get(entity);
      if (effectiveSpeed === undefined) {
        this.slots.delete(entity);
        changed = true;
      } else if (effectiveSpeed !== slot.effectiveSpeed) {
        const speed = decimal(effectiveSpeed);
        this.slots.set(entity, { ...slot, speed, effectiveSpeed, due: add(this.clock, divide(this.remaining(slot), speed)) });
        changed = true;
      }
    }
    if (changed) this.retainTies();
  }

  begin(entity: string): string {
    const slot = this.slots.get(entity);
    if (!slot || compare(slot.due, this.clock) !== 0 || !slot.eligible) throw new Error('Natural action is not ready');
    this.add(entity, 1, slot.effectiveSpeed, false);
    this.retainTies();
    return slot.id;
  }

  unlock(entity: string): void {
    const slot = this.slots.get(entity);
    if (slot && !slot.eligible) this.slots.set(entity, { ...slot, eligible: true });
  }

  resetForWave(entities: ReadonlySet<string>): void {
    this.cycleAt = add(this.clock, firstCycle);
    const reset = new Set<string>();
    for (const [entity, slot] of this.slots) {
      if (!entities.has(entity)) continue;
      this.slots.set(entity, { ...slot, due: add(this.clock, divide(full, slot.speed)) });
      reset.add(slot.id);
    }
    this.relations = this.relations.filter(({ before, after }) => !reset.has(before) && !reset.has(after));
  }

  private retainTies(): void {
    const byId = new Map([...this.slots.values()].map((slot) => [slot.id, slot]));
    this.relations = this.relations.filter(({ before, after }) => {
      const left = byId.get(before);
      const right = byId.get(after);
      return left && right && compare(left.due, right.due) === 0;
    });
  }

  private groups(eligibleOnly = false): Slot[][] {
    const sorted = [...this.slots.values()].filter((slot) => !eligibleOnly || slot.eligible)
      .sort((a, b) => compare(a.due, b.due));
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

  private first(group: readonly Slot[], relations = this.groupRelations(group)): Slot[] {
    const predecessors = new Set(relations.map(({ after }) => after));
    return group.filter(({ id }) => !predecessors.has(id));
  }

  project(): readonly NaturalActionGroup[] {
    return this.groups().map((group) => {
      const relations = this.groupRelations(group);
      const ordered: Slot[] = [];
      let rest = group;
      while (rest.length) {
        const first = this.first(rest);
        ordered.push(...first);
        rest = rest.filter((slot) => !first.includes(slot));
      }
      return {
        remainingAV: asNumber(subtract(group[0]!.due, this.clock)),
        actions: ordered.map(({ id, entity, effectiveSpeed, eligible }) => ({ id, entity, effectiveSpeed, eligible })),
        relations,
        candidates: this.first(group.filter(({ eligible }) => eligible)).map(({ id }) => id),
      };
    });
  }

  next() {
    const group = this.groups(true)[0];
    if (!group) throw new Error('没有可调度的自然行动');
    if (compare(this.cycleAt, group[0]!.due) < 0) return { at: this.cycleAt, candidates: [], cycle: true };
    return { at: group[0]!.due, candidates: this.first(group), cycle: false };
  }

  startCycle(): void {
    this.move(this.cycleAt);
    this.cycleAt = add(this.cycleAt, subsequentCycle);
  }

  move(at: Fraction): void {
    if (compare(at, this.clock) < 0) throw new Error('Timeline cannot move backward');
    this.clock = at;
  }

  adjust(effect: TimelineAdjustment, living: (entity: string) => boolean) {
    const before = this.slots;
    const previous = this.relations;
    const touched = new Set<string>();
    const applied: { entity: string; action: string; amount: number }[] = [];
    this.slots = new Map(before);
    const targets = new Set<string>();
    for (const { entity, ratio } of effect.targets) {
      const adjustment = multiply(decimal(ratio), full);
      if (targets.has(entity)) throw new Error('Duplicate action adjustment target: ' + entity);
      targets.add(entity);
      const slot = before.get(entity);
      if (!slot || !living(entity) || !slot.eligible && effect.kind !== 'breakDelay' && effect.kind !== 'thawAdvance') continue;
      const gauge = this.remaining(slot);
      const raw = subtract(gauge, adjustment);
      const next = raw.n < 0n ? zero : raw;
      const due = add(this.clock, divide(next, slot.speed));
      this.slots.set(entity, { ...slot, due });
      if (effect.kind !== 'breakDelay' && ratio > 0) touched.add(slot.id);
      applied.push({ entity, action: slot.id, amount: asNumber(subtract(next, gauge)) });
    }
    const previousById = new Map([...before.values()].map((slot) => [slot.id, slot]));
    const previouslyOrdered = (a: string, b: string) => previous.some(({ before, after }) => before === a && after === b);
    const declared = effect.kind === 'advanceBatch' ? effect.order ?? [] : [];
    const relations: ActionOrderRelation[] = [];
    for (const group of this.groups()) {
      const edges = new Map(group.map(({ id }) => [id, new Set<string>()]));
      for (const a of group) for (const b of group) {
        if (a === b) continue;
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
    return applied;
  }
}
