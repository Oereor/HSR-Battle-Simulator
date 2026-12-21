import type { LightConeData } from '../scene-types.js';
import type { BattleView, SkillUse } from '../types.js';
import type { EquipmentBehavior } from './equipment.js';
import { buff, duration, entity, findModifier, living, modifierId, need } from './queries.js';

function tomorrow(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/22006';
  const aura = id + '/aura';
  const strike = id + '/strike';
  const name = '飞向粉色的明天';
  const teamBoost = need(cone.params[1], aura);
  const attackBoost = need(cone.params[2], strike);
  const trailblazer = (view: BattleView) => {
    const avatar = entity(view, owner)?.definition.avatarId;
    return avatar === 8007 || avatar === 8008;
  };
  return {
    id,
    opening: [{ kind: 'compute', run(view) {
      if (!trailblazer(view)) return [];
      const parent = modifierId(view, owner, id, owner);
      return [
        buff(view, owner, id, name, owner, [], { visible: false }),
        ...living(view, 'ally').map(({ definition }) =>
          buff(view, owner, aura, name, definition.id, [{ stat: 'all_dmg', amount: teamBoost }], { parent })),
      ];
    } }],
    listeners: () => [{ kind: 'entitySpawned', run({ target }, view) {
      const parent = findModifier(view, owner, id, owner)?.id;
      if (!parent || !target || !living(view, 'ally').some(({ definition }) => definition.id === target)) return [];
      return [buff(view, owner, aura, name, target, [{ stat: 'all_dmg', amount: teamBoost }], { parent })];
    } }],
    skillUse: [{ id, before(view, use) {
      if (use.actor !== owner || use.skill !== 'enhancedBasic' || !trailblazer(view)) return [];
      const parent = findModifier(view, owner, id, owner)?.id;
      if (!parent) return [];
      return living(view, 'ally').flatMap(({ definition }) => definition.id === owner || definition.summoner === owner
        ? [buff(view, owner, strike, name, definition.id, [{ stat: 'all_dmg', amount: attackBoost }], { parent })] : []);
    } }],
    afterAttack(view, attack) {
      const modifier = findModifier(view, owner, strike, attack.actor);
      return modifier ? [{ kind: 'removeModifier', id: modifier.id, reason: 'completed' }] : [];
    },
  };
}

function cruising(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/24001';
  const threshold = need(cone.params[1], id);
  const critRate = need(cone.params[2], id);
  const attack = need(cone.params[3], id);
  const turns = need(cone.params[4], id);
  return {
    id,
    hit({ attack: hit, target }, view) {
      const defender = entity(view, target);
      return hit.actor === owner && defender && defender.hp <= defender.maxHp * threshold ? { critRate } : {};
    },
    listeners: () => [{ kind: 'entityDied', run(event, view) {
      if (event.actor !== owner || !event.target || event.reason === 'summonerDied' ||
          entity(view, event.target)?.definition.team !== 'enemy') return [];
      return [buff(view, owner, id, '星海巡航', owner, [{ stat: 'atk', operation: 'whiteRatio', amount: attack }],
        { lifetime: duration(view, owner, turns) })];
    } }],
  };
}

function world(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/23004';
  const boosts = need(cone.params[0], id);
  const effectHit = need(cone.params[1], id);
  const attack = need(cone.params[2], id);
  const usesSkill = (use: SkillUse) => use.actor === owner && (use.gameplayType ?? use.category) === 'skill';
  return {
    id,
    hit({ attack: hit, target }, view) {
      return hit.actor === owner && view.modifiers.some(m => m.holder === target &&
        (m.values?.debuff === 1 || m.inspection?.kind === 'debuff' || m.dot || m.breakEffect || m.implant))
        ? { boosts } : {};
    },
    skillUse: [{
      id,
      before: (view, use, _owner, context) => usesSkill(use) ? [
        buff(view, owner, `${id}/${context.skillUse?.id}`, '以世界之名', owner, [
          { stat: 'effect_hit', amount: effectHit },
          { stat: 'atk', operation: 'whiteRatio', amount: attack },
        ]),
      ] : [],
      after(view, use, _owner, context) {
        if (!usesSkill(use)) return [];
        const modifier = findModifier(view, owner, `${id}/${context.skillUse?.id}`, owner);
        return modifier ? [{ kind: 'removeModifier', id: modifier.id, reason: 'completed' }] : [];
      },
    }],
  };
}

export const phaseSixCones = { 22006: tomorrow, 23004: world, 24001: cruising };
