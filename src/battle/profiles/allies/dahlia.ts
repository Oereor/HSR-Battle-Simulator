import { energyGain } from '../../energy.js';
import type { CharacterDefinition } from '../../composition.js';
import { formationNeighbors } from '../../formation.js';
import type { PlayerData } from '../../scene-types.js';
import type { BattleView, Effect, EntityProfile, Fact, Listener, Step } from '../../types.js';
import { activeTrace, buff, counter, duration, energyMax, entity, findModifier, living, modifierId, need, options, param, skill, trace } from '../queries.js';
import { basic, grantEnergy } from '../skill-steps.js';

const dancer = 'dahlia-dancer';
const opening = 'dahlia-technique';
const aura = 'dahlia-zone';
const cooldown = 'dahlia-follow-up';
const refund = 'dahlia-refund';
const inspiration = 'dahlia-inspiration';

function partners(view: BattleView, owner: string, starter?: string): Effect[] {
  const allies = living(view, 'ally').filter(e => e.definition.id !== owner && !e.departed);
  const partner = allies.find(e => e.definition.id === starter) ?? allies.toSorted((a, b) =>
    view.stat(b.definition.id, 'break_dmg') - view.stat(a.definition.id, 'break_dmg'))[0];
  const root = modifierId(view, owner, dancer, owner);
  return [buff(view, owner, dancer, '共舞者', owner, []), ...(partner
    ? [buff(view, owner, dancer, '共舞者', partner.definition.id, [], { parent: root })] : [])];
}

function inspire(view: BattleView, data: PlayerData, turns: number): Effect[] {
  if (!activeTrace(data, '1321101')) return [];
  const amount = view.stat(data.id, 'break_dmg', 'convertible') * trace(data, '1321101', 0) + trace(data, '1321101', 2);
  return living(view, 'ally').filter(e => !e.definition.summoner && e.definition.id !== data.id)
    .map(({ definition: { id } }) => buff(view, data.id, inspiration, '击破特攻提高', id,
      [{ stat: 'break_dmg', amount, converted: true }], { lifetime: duration(view, id, turns) }));
}

function cover(view: BattleView, data: PlayerData, target: string, parent: string): Effect[] {
  const recipient = entity(view, target)?.definition;
  if (recipient?.battleEvent) return [];
  const team = recipient?.team;
  if (team === 'ally') return [buff(view, data.id, 'zone-efficiency', '弱点击破效率提高', target,
    [{ stat: 'break_efficiency', amount: param(skill(data, 'skill'), 2) }], { parent })];
  if (team !== 'enemy') return [];
  const key = 'zone-permission';
  return [{ kind: 'modifier', modifier: { id: modifierId(view, data.id, key, target), key, parent, holder: target,
    source: data.id, name: '未击破转化', allowPreBreak: true, dispellable: false } }];
}

function zone(view: BattleView, data: PlayerData): Effect[] {
  const owner = data.id;
  const root = modifierId(view, owner, aura, owner);
  return [buff(view, owner, aura, '结界', owner, [], {
    lifetime: { ...duration(view, owner, param(skill(data, 'skill'), 1)), boundary: 'start' },
  }), ...view.entities.filter(e => e.hp > 0 && !e.departed).flatMap(e => cover(view, data, e.definition.id, root))];
}

function wither(view: BattleView, data: PlayerData, holder: string): Effect[] {
  const row = skill(data, 'ultimate');
  const parent = modifierId(view, data.id, 'wither', holder);
  const elements = new Set(living(view, 'ally').filter(e => findModifier(view, data.id, dancer, e.definition.id))
    .flatMap(e => e.definition.element ? [e.definition.element] : []));
  return [buff(view, data.id, 'wither', '败谢', holder, [{ stat: 'def', operation: 'whiteRatio', amount: -param(row, 2) }],
    { lifetime: duration(view, holder, param(row, 1)), values: { debuff: 1 } }),
  ...[...elements].map((implant): Effect => {
    const key = 'wither-' + implant;
    return { kind: 'modifier', modifier: { id: modifierId(view, data.id, key, holder), key, holder, source: data.id,
      parent, name: '败谢·弱点植入', implant } };
  })];
}

function followUp(data: PlayerData): Step[] {
  const actor = data.id;
  const row = skill(data, 'talent');
  const label = row.name!;
  return [{ kind: 'compute', run(view) {
    const interval = trace(data, '1321102', 0);
    const count = counter(view, actor, refund);
    return [
      ...(interval && count % interval === 0 ? [{ kind: 'points' as const, actor, amount: 1 }] : []),
      ...(interval ? [{ kind: 'counter' as const, entity: actor, key: refund, amount: 1 }] : []),
      { kind: 'attack', attack: { actor, label, category: 'followUp', element: data.element,
        presentation: { pattern: 'bounce' },
        hits: Array.from({ length: param(row, 1) }, (_, i) => ({
          targets: [], randomTarget: { label: label + ' · ' + (i + 1), options: next => options(next, 'enemy') },
          scaling: { stat: 'atk', ratio: param(row, 0) }, toughness: need(row.toughness?.[0], label),
        })) } },
    ];
  } }];
}

function listeners(data: PlayerData): Listener[] {
  const owner = data.id;
  const onImplant = (event: Fact, view: BattleView): Effect[] => {
    if (!activeTrace(data, '1321103') || !event.modifier?.implant || !event.actor ||
      entity(view, event.actor)?.definition.team !== 'ally' || !entity(view, event.actor)?.hp) return [];
    return [buff(view, owner, 'implant-speed', '速度提高', event.actor,
      [{ stat: 'spd', amount: trace(data, '1321103', 2), operation: 'whiteRatio' }],
      { lifetime: duration(view, event.actor, trace(data, '1321103', 3)) })];
  };
  const partnerLost = (event: Fact, view: BattleView): Effect[] => {
    if (event.target === owner || !event.target || entity(view, event.target)?.definition.team !== 'ally' ||
        view.modifiers.some(m => m.key === dancer && m.source === owner && m.holder !== owner)) return [];
    return partners(view, owner);
  };
  const refresh = (event: Fact, view: BattleView): Effect[] => {
    if (!activeTrace(data, '1321101') || event.actor === owner || event.target !== owner ||
        !event.actor || entity(view, event.actor)?.definition.team !== 'ally' ||
        (event.kind !== 'healed' && !event.modifier?.hpShield) || counter(view, owner, 'inspired')) return [];
    return [{ kind: 'counter', entity: owner, key: 'inspired', amount: 1 },
      ...inspire(view, data, trace(data, '1321101', 3))];
  };
  return [
    { kind: 'modifierAdded', run: onImplant }, { kind: 'modifierChanged', run: onImplant },
    { kind: 'entityDied', run: partnerLost }, { kind: 'entityDeparted', run: partnerLost },
    { kind: 'healed', run: refresh }, { kind: 'modifierAdded', run: refresh }, { kind: 'modifierChanged', run: refresh },
    { kind: 'turnEnded', run: (_event, view) => counter(view, owner, 'inspired')
      ? [{ kind: 'counter', entity: owner, key: 'inspired', amount: 0, set: true }] : [] },
    { kind: 'entitySpawned', run(event, view) {
      const root = findModifier(view, owner, aura, owner);
      const partner = findModifier(view, owner, dancer, owner) ? partnerLost(event, view) : [];
      return [...partner, ...(root && event.target ? cover(view, data, event.target, root.id) : [])];
    } },
    { kind: 'attackEnded', run(event, view) {
      if (!event.actor || event.actor === owner || !event.targets?.length || !findModifier(view, owner, dancer, event.actor) ||
          !options(view, 'enemy').length || findModifier(view, owner, cooldown, owner) ||
          view.modifiers.some(m => m.holder === owner && m.blocksAction)) return [];
      return [buff(view, owner, cooldown, '追加攻击冷却', owner, [],
        { lifetime: { ...duration(view, owner, 1), boundary: 'start' }, visible: false }),
      { kind: 'enqueue', request: { actor: owner, label: skill(data, 'talent').name!, kind: 'followUp', exclusive: true,
        steps: followUp(data) } }];
    } },
  ];
}

function profile(data: PlayerData): EntityProfile {
  const owner = data.id;
  const row = skill(data, 'skill');
  const cost = need(row.cost, '132102');
  const ult = skill(data, 'ultimate');
  const talent = skill(data, 'talent');
  const fireActor = (view: BattleView, actor: string) => {
    const def = entity(view, actor)?.definition;
    return activeTrace(data, '1321103') && def?.team === 'ally' && !def.summoner && def.element === 'fire';
  };
  return {
    id: owner, listeners: () => listeners(data),
    inspection(source, subject, view) {
      const partner = findModifier(view, source, dancer, subject);
      const zone = findModifier(view, source, aura, subject);
      return { parameters: [
        ...(partner ? [{ modifier: partner.id, values: { superBreak: param(talent, 4) } }] : []),
        ...(zone ? [{ modifier: zone.id, values: { breakEfficiency: param(row, 2) } }] : []),
      ] };
    },
    skills: [basic(data), {
      id: 'skill', category: 'skill', name: row.name!, targets: view => options(view, 'enemy'),
      legal: view => view.points >= cost, pay: () => [{ kind: 'points', actor: owner, amount: -cost }],
      plan(view, actor, target) {
        if (!target) return [];
        const adjacent = formationNeighbors(view.entities, 'enemy', target).map(e => e.definition.id);
        return [{ kind: 'batch', effects: zone(view, data) }, { kind: 'attack', attack: { actor, label: row.name!,
          element: data.element, category: 'skill', followUpTarget: target, presentation: { pattern: 'blast', primary: target },
          hits: [[target], adjacent].map((targets, index) => ({ targets, scaling: { stat: 'atk', ratio: param(row, 0) },
            toughness: need(row.toughness?.[index * 2], '132102') })) } }, ...grantEnergy(actor, row)];
      },
    }, {
      id: 'ultimate', category: 'ultimate', name: ult.name!, energyCost: energyMax(data),
      plan(view, actor) {
        const targets = options(view, 'enemy').map(e => e.id);
        if (!targets.length) return [];
        return [{ kind: 'batch', effects: targets.flatMap(target => wither(view, data, target)) },
          { kind: 'attack', attack: { actor, category: 'ultimate', label: ult.name!, element: data.element, presentation: { pattern: 'aoe' }, hits: [{
            targets, scaling: { stat: 'atk', ratio: param(ult, 0) / targets.length }, // EqualSplitInTargets divides native stance as well as ATK scaling.
            toughness: need(ult.toughness?.[1], '132103') / targets.length,
          }] } }, ...grantEnergy(actor, ult)];
      },
    }],
    afterDamage(detail, attack) {
      return detail.kind === 'regular' && attack.actor === owner && attack.category === 'followUp'
        ? grantEnergy(owner, talent) : [];
    },
    closingReductions(attack, targets, view, _owner, _id, implants) {
      if (!fireActor(view, attack.actor)) return [];
      return targets.filter(t => implants.includes(t)).map(target => ({
        source: attack.actor, target, element: 'fire', amount: 3 * trace(data, '1321103', 4), fixed: true,
      }));
    },
    afterAttack(view, attack, targets, _owner, settlement) {
      const marker = attack.category === 'technique' && findModifier(view, owner, opening, attack.actor);
      const effects: Effect[] = marker ? [{ kind: 'removeModifier', id: marker.id, reason: 'attackComplete' }] : [];
      if (!fireActor(view, attack.actor) || !targets.some(t => settlement.implantedTargets.includes(t))) return effects;
      const actor = entity(view, attack.actor)!;
      const max = actor.definition.energyMax ?? 0;
      const amount = Math.min(max * trace(data, '1321103', 1), max * trace(data, '1321103', 0) - actor.energy);
      if (amount > 0) effects.push({ kind: 'energy', entity: attack.actor, source: owner, amount });
      return effects;
    },
    conversions(attack, target, view, _owner, scope) {
      if (entity(view, target)?.definition.team !== 'enemy') return [];
      const hit = scope === 'hit';
      const common = { scope, actor: attack.actor, element: attack.element, acceptsPreBreak: true, coefficient: 'settlement' as const };
      if (hit) return attack.actor === owner && attack.category === 'followUp'
        ? [{ ...common, id: 'dahlia-bounce', multiplier: param(talent, 2), accepts: record => !record.fixed }] : [];
      const conversions = [];
      if (findModifier(view, owner, dancer, attack.actor))
        conversions.push({ ...common, id: dancer, multiplier: param(talent, 4) });
      if (attack.category === 'technique' && view.wave === 1 && findModifier(view, owner, opening, attack.actor))
        conversions.push({ ...common, id: opening, multiplier: param(skill(data, 'technique'), 1) });
      return conversions;
    },
  };
}

export const dahliaDefinition: CharacterDefinition = {
  openingRules: { exclusiveGroup: 'field' },
  avatarId: 1321, form: 0, maxSupportedEidolon: 0, profiles: data => [profile(data)],
  entryParts(choice, data) {
    if (choice.kind === 'technique') return [{ phase: 'enter', priority: -80, steps: [{ kind: 'compute', run: view => [
      ...zone(view, data),
      ...(choice.starter ? [buff(view, data.id, opening, '开战超击破', choice.starter, [], { visible: false })] : []),
    ] }] }];
    if (choice.kind !== 'entry') return undefined;
    return [{ phase: 'enter', steps: [{ kind: 'compute', run(view) {
      return [...energyGain(view, { affected: data.id, origin: 'talent', scaling: 'base', amount: param(skill(data, 'talent'), 3) }),
        ...partners(view, data.id, choice.starter), ...inspire(view, data, trace(data, '1321101', 1))];
    } }] }];
  },
};
