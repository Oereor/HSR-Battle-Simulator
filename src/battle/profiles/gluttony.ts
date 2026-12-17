import type { Modifier } from '../types.js';

// 4.7 StageMonsterInvasionParam, P1–P5. See ELA-D019.
const levels = {
  1: [0.4, 0.2, 1, 1, 0.4],
  2: [0.4, 0.4, 1, 1, 0.72],
  3: [0.6, 0.8, 1, 3, 1.44],
} as const;

export function gluttony(holder: string, level: keyof typeof levels): Modifier {
  const [limit, single, normal, elation, multiple] = levels[level];
  return { id: 'invasion/' + holder, key: 'gluttony', name: '贪饕污染 Lv.' + level,
    source: holder, holder, dispellable: false,
    repeatRecovery: { threshold: 1 - limit, single, multiple, normal, elation, interrupt: level !== 1 } };
}
