import type { Attack, SkillCategory } from './types.js';

export function hasAttackCategory(attack: Attack, category: SkillCategory): boolean {
  return attack.category === category || attack.categoryAliases?.includes(category) === true;
}

export function hasDamageCategory(attack: Attack, category: SkillCategory): boolean {
  return (attack.damageCategory ?? attack.category) === category || attack.categoryAliases?.includes(category) === true;
}
