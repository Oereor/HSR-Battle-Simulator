import { isBroken } from './toughness.js';
import { matchesAliveMask } from './lifecycle.js';
import type { AliveMask, BattleView, EntityProfile, EntityState, Option, Skill } from './types.js';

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

export function skillTargets(view: BattleView, actor: string, skill: Skill): readonly Option[] | undefined {
  const targets = skill.targets?.(view, actor);
  if (!targets) return;
  const absent = view.entities.filter(entity => entity.temporaryDepartures !== undefined);
  return absent.length === 0 ? targets : targets.filter(target => !absent.some(entity => entity.definition.id === target.id));
}

// Projection and preparation require a candidate. Only execution binds a target.
export function skillEligible(view: BattleView, entity: EntityState, skill: Skill,
  execution?: { readonly target?: string }, ownerMask: AliveMask = 'alive'): boolean {
  const { id, team } = entity.definition;
  if (entity.temporaryDepartures !== undefined || !matchesAliveMask(entity, ownerMask)) return false;
  if (entity.lifecycle === 'alive' &&
      (view.modifiers.some(m => m.holder === id && m.blocksAction) || (team === 'enemy' && isBroken(entity)))) return false;
  if (skill.energyCost !== undefined && entity.energy < skill.energyCost) return false;
  if (skill.legal && !skill.legal(view, id)) return false;
  const targets = skillTargets(view, id, skill);
  if (!targets) return execution?.target === undefined;
  return execution ? targets.some(t => t.id === execution.target) : targets.length > 0;
}
