import type { BattleDamageTrace } from '../../battle/types.js';
import { messages as m } from './messages.js';

export function hitLabel(damage: BattleDamageTrace): string {
  switch (damage.kind) {
    case 'super-break': return m.superBreak;
    case 'break': return damage.modifier ? m.delayedBreak : m.directBreak;
    case 'elation': return m.elation + ' · ' + m.hit(damage.hit);
    case 'regular': {
      const prefix = damage.trueDamage ? m.trueDamage : damage.result.kind === 'dot' ? m.dot :
        damage.result.kind === 'additional' ? m.additional : '';
      return prefix ? prefix + ' · ' + m.hit(damage.hit) : m.hit(damage.hit);
    }
  }
}

// Only read resolved coefficients. The complete terms and pre-clamp values remain in the raw result.
export function factors(damage: BattleDamageTrace): [string, number][] {
  const result = damage.result;
  const entries: [string, number][] = [];
  if (damage.kind === 'regular') {
    const { original, critical, boost, weaken } = damage.result;
    entries.push([m.original, original.multiplier], [m.critical, critical.multiplier],
      [m.boost, boost.multiplier], [m.weaken, weaken.multiplier]);
  } else if (damage.kind === 'elation') {
    const { elationMultiplier, merrymakeMultiplier, punchlineMultiplier, critical } = damage.result;
    entries.push([m.elationBoost, elationMultiplier], [m.merrymake, merrymakeMultiplier],
      [m.punchline, punchlineMultiplier], [m.critical, critical.multiplier]);
  } else {
    if (damage.kind === 'break' && damage.result.original) entries.push([m.original, damage.result.original.multiplier]);
    entries.push([m.breakEffect, damage.result.breakEffectMultiplier], [m.breakBoost, damage.result.breakBoost.multiplier]);
    if (damage.kind === 'super-break') entries.push([m.superBoost, damage.result.superBreakBoost.multiplier]);
  }
  return [...entries, [m.defense, result.defense.multiplier], [m.resistance, result.resistance.multiplier],
    [m.vulnerability, result.vulnerability.multiplier], [m.mitigation, result.mitigation.multiplier]];
}
