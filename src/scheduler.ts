export type RequestKind = 'natural' | 'insertAction' | 'insertAbility';
export type SettlementWindow = 'idle' | 'beforeSkill' | 'executing';

interface SchedulableRequest {
  readonly id: string;
  readonly kind: RequestKind;
}

interface NaturalCandidate {
  readonly id: string;
  readonly remaining: number;
  readonly speed: number;
}

interface NaturalSelection {
  readonly id: string;
  readonly elapsed: number;
}

export class BattleEventScheduler<T extends SchedulableRequest> {
  private readonly abilities: T[] = [];
  private readonly actions: T[] = [];

  enqueue(request: T): void {
    if (request.kind !== 'insertAbility' && request.kind !== 'insertAction') {
      throw new RangeError(`Cannot enqueue request kind ${request.kind}: ${request.id}`);
    }
    if (this.abilities.some(({ id }) => id === request.id) || this.actions.some(({ id }) => id === request.id)) {
      throw new RangeError(`Duplicate pending request: ${request.id}`);
    }

    const queue = request.kind === 'insertAbility' ? this.abilities : this.actions;
    queue.push(request);
  }

  cancel(id: string): T | undefined {
    for (const queue of [this.abilities, this.actions]) {
      const index = queue.findIndex((request) => request.id === id);
      if (index !== -1) {
        return queue.splice(index, 1)[0];
      }
    }
    return undefined;
  }

  peek(window: SettlementWindow): T | undefined {
    if (window === 'executing') return undefined;
    return this.abilities[0] ?? this.actions[0];
  }

  take(window: SettlementWindow): T | undefined {
    if (window === 'executing') return undefined;
    return this.abilities.shift() ?? this.actions.shift();
  }

  pending(): readonly T[] {
    return [...this.abilities, ...this.actions];
  }

  canAdvance(window: SettlementWindow): boolean {
    return window === 'idle' && this.abilities.length === 0 && this.actions.length === 0;
  }

  nextNatural(candidates: readonly NaturalCandidate[]): NaturalSelection | undefined {
    let next: NaturalSelection | undefined;
    // Candidates arrive in spawn order. Preserve it on exact ties.
    for (const { id, remaining, speed } of candidates) {
      if (!Number.isFinite(remaining) || remaining < 0 || !Number.isFinite(speed) || speed < 0) {
        throw new RangeError(`Invalid natural action progress or speed for entity ${id}`);
      }
      if (remaining > 0 && speed === 0) continue;
      const elapsed = remaining === 0 ? 0 : remaining / speed;
      if (!Number.isFinite(elapsed) || (remaining > 0 && elapsed === 0)) {
        throw new RangeError(`Natural action time is outside the numeric range for entity ${id}`);
      }
      if (next === undefined || elapsed < next.elapsed) next = { id, elapsed };
    }
    return next;
  }
}
