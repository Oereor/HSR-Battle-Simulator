import { isBroken } from './toughness.js';
import type { BattleView, EntityProfile, EntityState, Skill } from './types.js';

export function validateSkills(profile: EntityProfile): void {
  const ids = new Set<string>();
  for (const { id, energyCost } of profile.skills) {
    if (typeof id !== 'string' || !id.trim() || ids.has(id))
      throw new Error(`Invalid or duplicate skill: ${profile.id}/${id}`);
    if (energyCost !== undefined && (!Number.isFinite(energyCost) || energyCost < 0))
      throw new Error(`Invalid energy cost: ${profile.id}/${id}`);
    ids.add(id);
  }
}

// Projection and preparation require a candidate. Only execution binds a target.
export function skillEligible(view: BattleView, entity: EntityState, skill: Skill,
  execution?: { readonly target?: string }): boolean {
  const { id, team } = entity.definition;
  if (entity.departed || entity.hp <= 0 || view.modifiers.some(m => m.holder === id && m.blocksAction)) return false;
  if (team === 'enemy' && isBroken(entity)) return false;
  if (skill.energyCost !== undefined && entity.energy < skill.energyCost) return false;
  if (skill.legal && !skill.legal(view, id)) return false;
  const targets = skill.targets?.(view, id);
  if (!targets) return execution?.target === undefined;
  return execution ? targets.some(t => t.id === execution.target) : targets.length > 0;
}
