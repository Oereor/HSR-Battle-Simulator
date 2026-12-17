import { buff, entity } from './queries.js';
import type { Listener, Modifier } from '../types.js';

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

// ActivityVoracityInvasionBuf → MazeBuff 3034011–13. Independent of enemy invasion level.
const support = {
  1: [150, 120, 300, 0, 0.15],
  2: [150, 120, 300, 8, 0.15],
  3: [300, 240, 600, 12, 0.30],
} as const;

export function gluttonySupport(level: keyof typeof support) {
  const params = support[level];
  const [atk, def, hp, spd, critDamage] = params;
  const listener: Listener = { kind: 'entitySpawned', run({ target }, view) {
    const unit = target ? entity(view, target)?.definition : undefined;
    if (!target || unit?.team !== 'ally' || unit.battleEvent || unit.hpOwner) return [];
    return [buff(view, target, 'gluttony/support', '阿哈帮大忙了', target, [
      { stat: 'atk', amount: atk }, { stat: 'def', amount: def }, { stat: 'hp', amount: hp },
      { stat: 'spd', amount: spd }, { stat: 'crit_dmg', amount: critDamage },
    ], { dispellable: false })];
  } };
  return { identity: { level, params }, listener };
}
