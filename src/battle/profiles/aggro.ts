import type { BattleView, Option } from '../types.js';
import { entity, options } from './allies/shared.js';

// AvatarPromotionConfig.BaseAggro, grouped by AvatarConfig.AvatarBaseType.
const baseAggro: Readonly<Record<string, number>> = {
  Knight: 150, Warrior: 125, Rogue: 75, Mage: 75, Warlock: 100, Shaman: 100, Priest: 100, Elation: 100, Memory: 100,
};

export function aggroTargets(view: BattleView, actor: string, excludeServants = false): Option[] {
  const pool = options(view, 'ally').filter(target => !excludeServants || !entity(view, target.id)?.definition.summoner);
  const taunt = view.modifiers.findLast(m => m.holder === actor && m.values?.taunt &&
    pool.some(target => target.id === m.source));
  if (taunt) return pool.filter(target => target.id === taunt.source);
  return pool.flatMap(target => {
    const ratio = view.modifiers.reduce((sum, modifier) =>
      modifier.holder === target.id ? sum + (modifier.values?.aggroRatio ?? 0) : sum, 0);
    const path = entity(view, target.id)?.definition.path;
    const weight = ((path && baseAggro[path]) || 100) * (1 + ratio);
    return weight > 0 ? [{ ...target, weight }] : [];
  });
}
