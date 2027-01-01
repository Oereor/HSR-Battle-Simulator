import { aggregateContributions, type Aggregation } from '../stat/aggregation.js';
import type { DamageAdjustment, DamageField } from './types.js';

export const damageFields = [
  'original', 'boosts', 'critRate', 'critDamage', 'effectivePunchlineDelta', 'vulnerabilities',
  'reductions', 'defenseIgnore', 'defenseReduction', 'resistanceBoost', 'resistanceReduction',
  'penetration', 'breakBoost', 'superBreakBoost',
] as const satisfies readonly DamageField[];

export interface DamageTerm extends DamageAdjustment {
  readonly resistanceBoost?: number;
  readonly defenseReduction?: number;
  readonly breakBoost?: number;
  readonly superBreakBoost?: number;
  readonly contributionId?: string;
}

export function damageSource(id: string, term: DamageTerm): DamageTerm {
  return term.aggregation ? { ...term, contributionId: id } : term;
}

interface Entry {
  id: string;
  amount: number;
  aggregation: Aggregation;
}

/** One invocation per eligible hit and target. Fold explicit sums before multiplicative channels. */
export function settleDamageTerms(terms: DamageTerm[]): DamageTerm[] {
  if (!terms.some(term => term.aggregation)) return terms;
  const channels = new Map<DamageField, Entry[]>();
  const independent = terms.map(term => {
    if (!term.aggregation) return term;
    const rest = { ...term };
    delete rest.aggregation;
    for (const key of Object.keys(term.aggregation) as DamageField[]) {
      if (!damageFields.includes(key)) throw new Error('未知伤害聚合字段 ' + key);
      const value = term[key];
      if (value === undefined) throw new Error('缺少伤害贡献 ' + key);
      const entries = channels.get(key) ?? [];
      const amounts = typeof value === 'number' ? [value] : value;
      amounts.forEach((amount, i) => entries.push({
        id: (term.contributionId ?? 'term') + '/' + i, amount, aggregation: term.aggregation![key]!,
      }));
      channels.set(key, entries);
      delete rest[key];
    }
    return rest;
  });
  for (const [key, entries] of channels) {
    entries.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    const selected = aggregateContributions(entries);
    const totals = new Map<string, number>();
    entries.forEach(({ amount, aggregation: { group } }, i) => {
      if (selected[i]) totals.set(group, (totals.get(group) ?? 0) + amount);
    });
    for (const amount of totals.values()) {
      if (!Number.isFinite(amount)) throw new Error('伤害聚合结果无效 ' + key);
      independent.push(key === 'original' ? { original: [amount] } : { [key]: amount });
    }
  }
  return independent;
}
