import { aggregateContributions } from '../../stat/aggregation.js';
import { energyGain, resolveEnergyOwner } from '../energy.js';
import { isActive } from '../lifecycle.js';
import type { LightConeData } from '../scene-types.js';
import type { BattleView, Effect, EntityState, Step } from '../types.js';
import type { EquipmentBehavior } from './equipment.js';
import { buff, counter, duration, entity, findModifier, living, need } from './queries.js';

function mirror(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/23019';
  const name = '镜中故我';
  const damage = need(cone.params[1], id);
  const turns = need(cone.params[2], id);
  const breakThreshold = need(cone.params[3], id);
  const energy = need(cone.params[4], id);
  const group = id + '/wave-energy';
  function recover(view: BattleView): Effect[] {
    const candidates = living(view, 'ally').flatMap(({ definition: { id: source } }) => {
      const amount = findModifier(view, source, group, source)?.values?.energy;
      return amount === undefined ? [] : [{ id: source, amount, aggregation: { group, policy: 'max' as const } }];
    });
    const selected = aggregateContributions(candidates);
    if (!selected[candidates.findIndex(candidate => candidate.id === owner)]) return [];
    return living(view, 'ally').flatMap(({ definition: unit }) => {
      const gauge = resolveEnergyOwner(view, unit.id);
      if (gauge !== unit.id && (gauge !== undefined || unit.summoner)) return [];
      return energyGain(view, { origin: 'equipment', source: owner, affected: unit.id, amount: energy, scaling: 'fixed',
        recovery: { effectSource: id } });
    });
  }
  return { id, opening: [{ kind: 'compute', run: recover }], listeners: () => [
    // Register every wearer before the opening steps can award the first wave's fixed energy.
    { kind: 'battleStarted', run: (_, view) => [buff(view, owner, group, name, owner, [], {
      visible: false, dispellable: false, values: { energy },
    })] },
    { kind: 'waveStarted', run: (_, view) => recover(view) },
  ],
    skillUse: [{ id, after(view, use) {
      if (use.actor !== owner || (use.gameplayType ?? use.category) !== 'ultimate') return [];
      return [
        ...living(view, 'ally').map(({ definition: { id: target } }) =>
          buff(view, owner, id, name, target, [{ stat: 'all_dmg', amount: damage }], { lifetime: duration(view, target, turns) })),
        ...(view.stat(owner, 'break_dmg') >= breakThreshold ? [{ kind: 'points', actor: owner, amount: 1 } as const] : []),
      ];
    } }],
  };
}

function groundedAscent(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/23034';
  const name = '回到大地的飞行';
  const energy = need(cone.params[0], id);
  const damage = need(cone.params[1], id);
  const cap = need(cone.params[2], id);
  const turns = need(cone.params[3], id);
  const refundEvery = need(cone.params[4], id);
  return { id, skillUse: [{ id, after(view, use) {
    const type = use.gameplayType ?? use.category;
    if (use.actor !== owner || (type !== 'skill' && type !== 'ultimate') || !use.resolvedTargets) return [];
    const { primary, secondary } = use.resolvedTargets;
    const active = (target: string) => {
      const unit = entity(view, target);
      return unit !== undefined && isActive(unit);
    };
    const selected = [...new Set(primary)].filter(active);
    const target = selected[0];
    if (selected.length !== 1 || target === undefined || entity(view, target)?.definition.team !== 'ally') return [];
    const sunday = entity(view, owner)?.definition.avatarId === 1313;
    if (!sunday && secondary?.some(active)) return [];
    const recipients = sunday ? [target, ...living(view, 'ally').filter(({ definition }) =>
      definition.summoner === target && definition.energyOwner === 'summoner').map(({ definition }) => definition.id)] : [target];
    const count = counter(view, owner, id) + 1;
    return [
      ...recipients.map(recipient => {
        const stacks = Math.min(cap, (findModifier(view, owner, id, recipient)?.stacks ?? 0) + 1);
        return buff(view, owner, id, name, recipient, [{ stat: 'all_dmg', amount: stacks * damage }],
          { stacks, lifetime: duration(view, recipient, turns) });
      }),
      ...energyGain(view, { origin: 'equipment', affected: owner, amount: energy, scaling: 'base', source: owner,
        recovery: { effectSource: id } }),
      { kind: 'counter', entity: owner, key: id, amount: count === refundEvery ? 0 : count, set: true },
      ...(count === refundEvery ? [{ kind: 'points' as const, actor: owner, amount: 1 }] : []),
    ];
  } }] };
}

function dawn(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/23044';
  const name = '黎明恰如此燃烧';
  const defenseIgnore = need(cone.params[1], id);
  const damage = need(cone.params[2], id);
  return { id,
    hit: ({ attack }) => attack.actor === owner ? { defenseIgnore } : {},
    breakDamage: ({ actor }) => actor === owner ? { defenseIgnore } : {},
    skillUse: [{ id, after: (view, use) => use.actor === owner && (use.gameplayType ?? use.category) === 'ultimate'
      ? [buff(view, owner, id, name, owner, [{ stat: 'all_dmg', amount: damage }],
        { lifetime: { ...duration(view, owner, 1), boundary: 'start' } })] : [] }],
  };
}

function journey(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/23051';
  const name = '纵然山河万程';
  const damage = need(cone.params[1], id);
  const bonus = need(cone.params[2], id);
  const turns = need(cone.params[3], id);
  const heal = need(cone.params[4], id);
  const lowestHeal = need(cone.params[5], id);
  const restore = (target: EntityState, ratio: number): Effect => ({ kind: 'heal', source: owner, target: target.definition.id,
    amount: target.maxHp * ratio, scaling: 'base', effectSource: id });
  const lightTeam = (view: BattleView) => view.entities.filter(unit => unit.definition.team === 'ally' && isActive(unit));
  return { id, skillUse: [{ id, before(view, use): readonly Step[] {
    if (use.actor !== owner || (use.gameplayType ?? use.category) !== 'ultimate') return [];
    const team = lightTeam(view);
    return [
      ...team.map(({ definition: { id: target } }) => {
        const associated = team.some(unit => unit.actionAssociation === target && unit.definition.battleEventType === 'dummy' ||
          unit.definition.summoner === target && unit.definition.energyOwner === 'summoner');
        return buff(view, owner, id, name, target, [{ stat: 'all_dmg', amount: damage + (associated ? bonus : 0) }],
          { lifetime: duration(view, target, turns) });
      }),
      ...living(view, 'ally').map(target => restore(target, heal)),
      { kind: 'compute', run(next) {
        const target = living(next, 'ally').toSorted((a, b) => a.hp - b.hp || a.definition.slot - b.definition.slot)[0];
        return target ? [restore(target, lowestHeal)] : [];
      } },
    ];
  } }] };
}

export const phaseSixFourCones = { 23019: mirror, 23034: groundedAscent, 23044: dawn, 23051: journey };
