import type { DamageKind } from './types.js';

export function selectCriticalMultiplier(kind: DamageKind, ordinary: number, dot: number) {
  return kind === 'dot'
    ? { selected: 'dot', multiplier: dot } as const
    : { selected: 'ordinary', multiplier: ordinary } as const;
}
