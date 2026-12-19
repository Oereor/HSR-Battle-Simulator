import { isLiving } from './lifecycle.js';
import type { BattleView, EntityState, Payment, Substitute } from './types.js';

/** Recompute at settlement: previous actions may have changed either balance. */
export function allocatePayment(entity: EntityState, points: number, cost: number, rule: Substitute): Payment | undefined {
  if (!isLiving(entity) || !Number.isSafeInteger(cost) || cost <= 0 ||
      !Number.isSafeInteger(rule.sequence) || rule.sequence !== (entity.paymentSequence ?? 0) + 1 ||
      !rule.key || !['first', 'last'].includes(rule.priority)) return;
  const balance = entity.counters[rule.key] ?? 0;
  if (!Number.isSafeInteger(balance) || balance < 0 || cost - points > balance) return;
  const substituted = rule.priority === 'first' ? Math.min(balance, cost) : Math.max(0, cost - points);
  return { key: rule.key, ordinary: cost - substituted, substituted, sequence: rule.sequence };
}

export function quotePayment(view: BattleView, actor: string, cost: number, key: string, priority: Substitute['priority']) {
  const entity = view.entities.find(candidate => candidate.definition.id === actor);
  if (!entity) return;
  const substitute = { key, priority, sequence: (entity.paymentSequence ?? 0) + 1 };
  if (!allocatePayment(entity, view.points, cost, substitute)) return;
  return { kind: 'points' as const, actor, amount: -cost, substitute };
}
