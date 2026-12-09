import type { DamageRequest } from '../../src/index.js';

export function neutral(overrides: Partial<DamageRequest> = {}): DamageRequest {
  return {
    kind: 'skill',
    base: { mode: 'evaluated', value: 100 },
    critical: { mode: 'disabled' },
    attackerLevel: 80,
    effectiveWeaken: 0,
    defense: { base: 0 },
    resistance: { base: 0 },
    toughness: 'none',
    ...overrides,
  };
}

export const completeExample = neutral({
  base: { mode: 'components', components: [{ referenceValue: 3000, baseMultiplier: 2 }] },
  critical: { mode: 'normal', didCrit: true, critDamage: 1 },
  boosts: [{ value: 0.5 }],
  defense: { base: 1000 },
  resistance: { base: 0.2 },
  toughness: 'unbroken',
});
