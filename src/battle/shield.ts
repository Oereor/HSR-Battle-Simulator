import type { Fact, Modifier } from './types.js';

/** Damage and lifetime ticks change a shield without granting it again. */
export function isShieldGrant(event: Fact): boolean {
  return (event.kind === 'modifierAdded' || event.kind === 'modifierChanged') &&
    event.reason === undefined && event.modifier?.hpShield !== undefined;
}

/** Each live instance already includes any capped additions to that same shield. */
export function effectiveShield(modifiers: Iterable<Modifier>, holder: string): number {
  let protection = 0;
  for (const modifier of modifiers) {
    if (modifier.holder === holder && modifier.hpShield !== undefined) {
      protection = Math.max(protection, modifier.hpShield);
    }
  }
  return protection;
}
