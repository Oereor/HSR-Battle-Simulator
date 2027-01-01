import type { EntityState, Modifier } from './types.js';
import { effectiveShield } from './shield.js';

export function recoverableHp(modifiers: Iterable<Modifier>, entity: EntityState): number {
  let blocked = 0;
  for (const modifier of modifiers) {
    if (modifier.holder === (entity.definition.hpOwner ?? entity.definition.id)) blocked += modifier.hpRecoveryBlockedRatio ?? 0;
  }
  return Math.min(entity.maxHp, Math.max(1, entity.maxHp * (1 - blocked)));
}

export function canRecover(cap: number, maxHp: number, threshold: number): boolean {
  return cap > maxHp * threshold + 1e-8;
}

/** Only the unshielded loss above any HP floor participates. */
export function splitLoss(damage: number, available: number, ratio: number) {
  const direct = Math.min(damage, available / (1 + ratio));
  const converted = direct * ratio;
  return { direct, converted, depleted: damage >= available / (1 + ratio) };
}

/** Forecast the credited hit before publishing damage, using the same shield and floor as HP settlement. */
export function damageCredit(modifiers: Iterable<Modifier>, entity: EntityState, amount: number, elation: boolean) {
  let ratio: number | undefined;
  const shields: Modifier[] = [];
  let floor = 0;
  for (const m of modifiers) {
    if (m.holder === entity.definition.id) {
      if (m.hpShield !== undefined) shields.push(m);
      floor = Math.max(floor, m.hpFloorRatio ?? 0);
    }
    if (m.holder !== (entity.definition.hpOwner ?? entity.definition.id)) continue;
    if (m.repeatRecovery?.pendingAttack !== undefined) return { creditedDamage: 0 };
    if (m.repeatRecovery?.originalMaxHp !== undefined) ratio = elation ? m.repeatRecovery.elation : m.repeatRecovery.normal;
  }
  if (ratio === undefined) return {};
  const shield = effectiveShield(shields, entity.definition.id);
  if (amount <= shield) return {};
  const available = Math.max(0, entity.hp - floor * entity.maxHp);
  return { creditedDamage: shield + splitLoss(amount - shield, available, ratio).direct };
}
