import data from '../data/player-phase-six-four.json' with { type: 'json' };
import { formationNeighbors } from '../formation.js';
import type { PlayerData } from '../scene-types.js';
import type { EntityProfile } from '../types.js';
import { entity, living } from './queries.js';

const rules: Readonly<Record<number, { ability: string; primary: string; secondary?: string }>> = data.targets;

function withTargets(profile: EntityProfile, skillId: (id: string) => number | undefined,
  observeTargets = false): EntityProfile {
  return { ...profile, skills: profile.skills.map(skill => {
    const id = skill.targetRuleId ?? skillId(skill.id);
    const rule = id === undefined ? undefined : rules[id];
    if (!rule || skill.abilityTargets) return skill;
    const { ability, primary, secondary } = rule;
    return { ...skill, ...(observeTargets && skill.holdWhenObserved ? { holdUltimateReservation: true as const } : {}),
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
  return withTargets(profile, id => profile.id === player.id ? player.skills[id]?.id : undefined, observeTargets);
}

export function withEnemyAbilityTargets(profile: EntityProfile): EntityProfile {
  return withTargets(profile, id => Number(id));
}
