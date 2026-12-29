import data from '../data/player-phase-six-four.json' with { type: 'json' };
import { formationNeighbors } from '../formation.js';
import type { PlayerData } from '../scene-types.js';
import type { EntityProfile } from '../types.js';
import { entity, living } from './queries.js';

const rules: Readonly<Record<number, { ability: string; primary: string; secondary?: string }>> = data.targets;

function withTargets(profile: EntityProfile, skillId: (id: string) => number | undefined,
  holdAfterTargeting?: (id: string) => boolean): EntityProfile {
  return { ...profile, skills: profile.skills.map(skill => {
    const id = skillId(skill.id);
    const rule = id === undefined ? undefined : rules[id];
    if (!rule || skill.abilityTargets) return skill;
    const { ability, primary, secondary } = rule;
    return { ...skill, ...(holdAfterTargeting?.(skill.id) ? { holdUltimateReservation: true as const } : {}),
      abilityTargets(view, actor, selected) {
      const team = entity(view, actor)?.definition.team ?? 'ally';
      const otherTeam = team === 'enemy' ? 'ally' : 'enemy';
      const party = () => living(view, team).map(unit => unit.definition.id);
      const enemies = () => living(view, otherTeam).map(unit => unit.definition.id);
      const subjects = primary === 'AllTeamMember' ? party() : primary === 'AllEnemy' ? enemies() :
        primary === 'Caster' ? [actor] : (primary === 'FriendSelect' || primary === 'EnemySelect') && selected ? [selected] : [];
      const otherSubjects = secondary === 'TargetAllTeammate' ? party() : secondary === 'TargetAdjoinEntity' && selected
        ? formationNeighbors(view.entities, otherTeam, selected).map(unit => unit.definition.id) : [];
      return { ability, primary: subjects, ...(otherSubjects.length ? { secondary: otherSubjects } : {}) };
    } };
  }) };
}

/** Resolve declared native target lists separately from damage hits and effect recipients. */
export function withAbilityTargets(profile: EntityProfile, player: PlayerData, observeTargets: boolean): EntityProfile {
  if (profile.id === player.id) return withTargets(profile, id => player.skills[id]?.id,
    id => observeTargets && player.avatarId === 1412 && player.eidolon >= 1 && id === 'skill');
  const companion: Readonly<Record<string, number>> | undefined = profile.id === 'mimi'
    ? { 'servant-basic': 1800701, 'servant-skill': 1800707 } : profile.id === 'demiurge'
      ? { basic: 1141501, skill: 1141502 } : undefined;
  return companion ? withTargets(profile, id => companion[id]) : profile;
}

export function withEnemyAbilityTargets(profile: EntityProfile): EntityProfile {
  return withTargets(profile, id => Number(id));
}
