import { finite, requireId, requireList, requireObject, requireOption, StatError } from './validation.js';

export interface Aggregation {
  readonly group: string;
  readonly policy: 'sum' | 'max';
  /** Compare signed reductions by strength, without changing the selected amount. */
  readonly direction?: 'decrease';
}

export function validateAggregation(value: unknown, path: string): void {
  requireObject(value, path);
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key !== 'group' && key !== 'policy' && key !== 'direction') {
      throw new StatError(`${path}.${key}`, 'unknown aggregation field');
    }
  }
  requireId(record.group, `${path}.group`);
  requireOption(record.policy, ['sum', 'max'], `${path}.policy`);
  if (record.direction !== undefined) requireOption(record.direction, ['decrease'], `${path}.direction`);
}

interface Candidate {
  readonly id: string;
  readonly amount: number;
  readonly aggregation?: Aggregation;
}

/** Select contributions within one eligible target, quantity, layer and evaluation stage. */
export function aggregateContributions(entries: readonly Candidate[]): readonly boolean[] {
  requireList(entries, 'entries');
  const selected = entries.map(() => true);
  const groups = new Map<string, number>();
  for (const [index, entry] of entries.entries()) {
    const path = `entries[${index}]`;
    requireObject(entry, path);
    requireId(entry.id, `${path}.id`);
    finite(entry.amount, `${path}.amount`);
    const rule = entry.aggregation;
    if (rule === undefined) continue;
    validateAggregation(rule, `${path}.aggregation`);
    const prior = groups.get(rule.group);
    if (prior === undefined) {
      groups.set(rule.group, index);
      continue;
    }
    const current = entries[prior]!;
    if (rule.policy !== current.aggregation!.policy || rule.direction !== current.aggregation!.direction) {
      throw new StatError(`${path}.aggregation`, `conflicting aggregation rules for group ${rule.group}`);
    }
    if (rule.policy === 'sum') continue;
    const wins = entry.amount === current.amount ? entry.id < current.id
      : rule.direction === 'decrease' ? entry.amount < current.amount : entry.amount > current.amount;
    selected[wins ? prior : index] = false;
    if (wins) groups.set(rule.group, index);
  }
  return selected;
}
