import { energyGain } from '../energy.js';
import { isImmediateBreak } from '../../damage/special.js';
import { effectProbability } from '../break.js';
import type { LightConeData } from '../scene-types.js';
import { hasWeakness } from '../toughness.js';
import type { BattleView, Effect } from '../types.js';
import { buff, duration, entity, findModifier, living, modifierId, need } from './queries.js';
import type { EquipmentBehavior } from './equipment.js';

function parameters(id: string, values: readonly number[]) {
  return (index: number) => need(values[index], `${id}/${index}`);
}

function cavalry(owner: string, values: readonly number[]): EquipmentBehavior {
  const id = 'set/119/4';
  const read = parameters(id, values);
  return { id, breakDamage({ actor, kind }, view) {
    if (actor !== owner || !isImmediateBreak(kind)) return {};
    const effect = view.stat(owner, 'break_dmg');
    return { defenseIgnore: (effect >= read(0) ? read(2) : 0) +
      (kind === 'super-break' && effect >= read(1) ? read(3) : 0) };
  } };
}

function forge(owner: string, values: readonly number[]): EquipmentBehavior {
  const id = 'set/316/2';
  const read = parameters(id, values);
  return { id, beforeHitOnce: id, beforeHit({ attack, target }, view) {
    if (attack.actor !== owner || attack.damageKind === 'additional' || attack.damageKind === 'dot' ||
        attack.trueDamage || entity(view, target)?.definition.team !== 'enemy' || !hasWeakness(view, target, 'fire')) return [];
    return [buff(view, owner, id, '劫火莲灯铸炼宫', owner, [{ stat: 'break_dmg', amount: read(1) }],
      { lifetime: duration(view, owner, read(2)) })];
  } };
}

function watchmaker(owner: string, values: readonly number[]): EquipmentBehavior {
  const id = 'set/118/4';
  const read = parameters(id, values);
  return { id, skillUse: [{ id, before(view, use) {
    if (use.actor !== owner || use.category !== 'ultimate' || !use.target ||
        entity(view, use.target)?.definition.team !== 'ally') return [];
    return living(view, 'ally').map(({ definition: { id: target } }) =>
      buff(view, owner, id, '机心戏梦的钟表匠', target, [{
        stat: 'break_dmg', amount: read(0), aggregation: { group: 'MRelic_118_Sub', policy: 'max' },
      }], { lifetime: duration(view, target, read(1)) }));
  } }] };
}

function dream(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/23025';
  const read = parameters(id, cone.params);
  const key = 'MEquip_23025_Sub';
  return { id, inspection(source, subject, view) {
    const effect = findModifier(view, source, key, subject);
    return effect ? { parameters: [{ modifier: effect.id, values: { breakVulnerability: read(1) } }] } : {};
  }, beforeBreakDamage({ actor, target, kind }, view) {
    if (actor !== owner || !isImmediateBreak(kind) || entity(view, target)?.definition.team !== 'enemy') return [];
    return [buff(view, owner, key, '溃败', target, [{
      stat: 'spd', operation: 'whiteRatio', amount: -read(2),
      aggregation: { group: key, policy: 'max', direction: 'decrease' },
    }], {
      values: { debuff: 1, speedDown: 1 }, lifetime: duration(view, target, read(3)),
    })];
  }, breakDamage({ actor, target, kind }, view) {
    return actor === owner && isImmediateBreak(kind) && findModifier(view, owner, key, target)
      ? { vulnerabilities: read(1), aggregation: { vulnerabilities: { group: key, policy: 'max' } } } : {};
  } };
}

function resolution(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/21015';
  const read = parameters(id, cone.params);
  const key = 'MEquip_21015_Sub';
  // The triggering ordinary hit uses the pre-application DEF. Per-hit conversions see the debuff.
  return { id, afterDamage({ kind, target }, attack, view) {
    if (kind !== 'regular') return [];
    const enemy = entity(view, target);
    if (attack.actor !== owner || attack.damageKind === 'dot' || attack.damageKind === 'additional' ||
        attack.trueDamage || !enemy?.hp || enemy.definition.team !== 'enemy' || enemy.definition.immuneToDebuffs ||
        findModifier(view, owner, key, target)) return [];
    return [{ kind: 'chance', label: `决心如汗珠般闪耀 · 攻陷 · ${target}`,
      probability: next => effectProbability(read(0),
        entity(next, owner)?.definition.stats.effect_hit ? next.stat(owner, 'effect_hit') : 0,
        enemy.definition.stats.effect_res ? next.stat(target, 'effect_res') : 0),
      success: next => [buff(next, owner, key, '攻陷', target, [{ stat: 'def', operation: 'whiteRatio', amount: -read(1) }],
        { lifetime: duration(next, target, read(2)), values: { debuff: 1 } })],
    }];
  } };
}

function healing(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/24003';
  const read = parameters(id, cone.params);
  return { id, inspection(source, subject, view) {
    const effect = findModifier(view, source, id, subject);
    return effect ? { parameters: [{ modifier: effect.id, values: { dotBoost: read(1) } }] } : {};
  }, skillUse: [{ id, before: (view, use) => use.actor === owner && use.category === 'ultimate'
    ? [buff(view, owner, id, '孤独的疗愈', owner, [], { lifetime: duration(view, owner, read(2)) })] : [] }],
  hit: ({ attack }, view) => attack.actor === owner && attack.damageKind === 'dot' && findModifier(view, owner, id, owner)
    ? { boosts: read(1) } : {},
  listeners: () => [{ kind: 'entityDied', run(event, view) {
    if (!event.target || !event.actor || !event.dotSources?.includes(owner) ||
        entity(view, event.target)?.definition.team !== 'enemy') return [];
    const killer = entity(view, event.actor);
    if (!killer || killer.definition.team === 'enemy') return [];
    return energyGain(view, { affected: owner, source: owner, origin: 'equipment', scaling: 'base', amount: read(3) });
  } }] };
}

function chasingWind(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/21056';
  const group = 'MEquip_EquipUnique_BreakExrtaAddedRatio';
  const amount = need(cone.params[0], id);
  const cover = (view: BattleView, target: string, parent: string): Effect =>
    buff(view, owner, group, '追逐风的时候', target,
      [{ stat: 'break_boost', amount, aggregation: { group, policy: 'max' } }], { parent });
  return { id, opening: [{ kind: 'compute', run(view) {
    const parent = modifierId(view, owner, id, owner);
    return [buff(view, owner, id, '追逐风的时候', owner, [], { visible: false, dispellable: false }),
      ...living(view, 'ally').map(({ definition }) => cover(view, definition.id, parent))];
  } }], listeners: () => [{ kind: 'entitySpawned', run(event, view) {
    const root = findModifier(view, owner, id, owner);
    return root && event.target && !entity(view, event.target)?.definition.battleEvent && entity(view, event.target)?.definition.team === 'ally'
      ? [cover(view, event.target, root.id)] : [];
  } }] };
}

export const breakCones = { 21015: resolution, 23025: dream, 24003: healing, 21056: chasingWind };
export const breakSets = { '118/4': watchmaker, '119/4': cavalry, '316/2': forge };
