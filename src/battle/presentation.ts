import type { DamageTrace, TraceEntry } from './types.js';

const numbers = new Intl.NumberFormat('zh-CN', {
  maximumFractionDigits: 0, roundingMode: 'trunc', signDisplay: 'negative',
});
const percentages = new Intl.NumberFormat('zh-CN', {
  style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1,
  roundingMode: 'trunc', signDisplay: 'negative',
});

export const formatBattleNumber = (value: number): string => numbers.format(value);
export const formatBattlePercent = (value: number): string => percentages.format(value);

export function summarizeAttackDamage(history: readonly TraceEntry[]) {
  const attacks = new Map<string, {
    id: string;
    label: string;
    actor: string;
    firstSequence: number;
    lastSequence: number;
    targets: Map<string, number>;
    total: number;
  }>();
  for (const event of history) {
    if (event.kind !== 'damage') continue;
    const { attack, target, actor, result } = event.detail as DamageTrace;
    let summary = attacks.get(attack);
    if (!summary) {
      summary = {
        id: attack, label: event.label, actor, firstSequence: event.sequence, lastSequence: event.sequence,
        targets: new Map(), total: 0,
      };
      attacks.set(attack, summary);
    }
    summary.targets.set(target, (summary.targets.get(target) ?? 0) + result.damage);
    summary.total += result.damage;
    summary.lastSequence = event.sequence;
  }
  return [...attacks.values()];
}
