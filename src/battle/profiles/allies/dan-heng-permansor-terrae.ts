import type { CharacterDefinition } from '../../composition.js';
import { energyGain } from '../../energy.js';
import { formationPosition } from '../../formation.js';
import { isActive, isLiving } from '../../lifecycle.js';
import type { PlayerData, SkillData } from '../../scene-types.js';
import type { Attack, BattleView, Effect, EntityProfile, EntityState, Step } from '../../types.js';
import { activeTrace, buff, counter, duration, energyMax, entity, findModifier, living, modifierId, need, options, param, rank, skill, trace } from '../queries.js';
import { attack, basic, grantEnergy } from '../skill-steps.js';

const companionMarker = 'dan-heng-companion';
const shieldKey = 'dan-heng-shield';
const generations = 'dan-heng-dragon-generation';
const empoweredTurns = 'dan-heng-dragon-empowered';
const rankOne = 'dan-heng-companion-penetration';
const dragonProfileId = (owner: string) => owner + '/dragon';

function dragon(view: BattleView, owner: string) {
  return view.entities.find(unit => unit.definition.profile === dragonProfileId(owner) && isLiving(unit));
}

function partyTargets(view: BattleView) {
  return options(view, 'ally').filter(({ id }) => !entity(view, id)?.definition.summoner);
}

function addShield(view: BattleView, data: PlayerData, holder: string, amount: number, turns: number): Effect {
  const owner = data.id;
  const row = skill(data, 'skill');
  const cap = (view.stat(owner, 'atk') * param(row, 0) + param(row, 1)) * param(row, 3);
  const { modifier } = buff(view, owner, shieldKey, '叠加护盾', holder, [], { lifetime: duration(view, holder, turns) });
  return { kind: 'modifier', modifier: { ...modifier, hpShield: amount }, shieldStackCap: cap };
}

function shieldParty(data: PlayerData, row: SkillData, offset: number, multiplier = 1): Step {
  return { kind: 'compute', run: view => {
    const amount = (view.stat(data.id, 'atk') * param(row, offset) + param(row, offset + 1)) * multiplier;
    return [{ kind: 'batch', effects: living(view, 'ally').map(({ definition }) =>
      addShield(view, data, definition.id, amount, param(row, offset + 2))) }];
  } };
}

function recruit(view: BattleView, data: PlayerData, target: string): Step[] {
  const owner = data.id;
  const row = skill(data, 'skill');
  const caster = entity(view, owner)!;
  const existing = dragon(view, owner);
  const id = existing?.definition.id ?? `${dragonProfileId(owner)}/${counter(view, owner, generations) + 1}`;
  const previous = view.modifiers.find(m => m.source === owner && m.key === companionMarker && m.holder !== target);
  const effects: Effect[] = previous ? [{ kind: 'removeModifier', id: previous.id, reason: 'retarget' }] : [];
  const marker = modifierId(view, owner, companionMarker, target);
  effects.push(buff(view, owner, companionMarker, '同袍关联', target, [], {
    ...(data.eidolon >= 4 ? { damageTaken: { reductions: rank(data, '141404', 0) } } : {}),
    ...(activeTrace(data, '1414101') ? { live: [{
      id: marker + '/atk', source: { instanceId: marker, effectId: companionMarker, entity: owner }, stage: 'conversion',
      target: { entity: target, stat: 'atk' }, reads: [{ entity: owner, stat: 'atk', view: 'convertible' }],
      evaluate: ([atk]) => atk! * trace(data, '1414101', 0),
    }] } : {}),
  }));
  if (!existing) {
    effects.push(
      { kind: 'counter', entity: owner, key: generations, amount: 1 },
      { kind: 'spawn', entity: {
        id, name: '关联战斗事件', profile: dragonProfileId(owner), team: 'ally', slot: caster.definition.slot,
        level: data.level, element: data.element, summoner: owner, summonSource: owner, battleEvent: true, battleEventType: 'dummy',
        selectable: false, occupiesFormation: false, immuneToDebuffs: true, immuneToControl: true,
        stats: { hp: { mode: 'total', effective: 1 }, spd: { mode: 'total', effective: param(skill(data, 'talent'), 4) } },
      } },
    );
  }
  effects.push({ kind: 'associateAction', entity: id, partner: target });
  return [{ kind: 'batch', effects }, shieldParty(data, row, 0), ...grantEnergy(owner, row)];
}

function technique(data: PlayerData): Step[] {
  return [{ kind: 'compute', run: view => {
    const target = partyTargets(view).toSorted((a, b) =>
      entity(view, a.id)!.definition.slot - entity(view, b.id)!.definition.slot)[0]?.id;
    return target === undefined ? [] : [{ kind: 'skillUse', use: {
      actor: data.id, skill: 'skill', category: 'skill', target, automatic: true, copyable: false,
      abilityTargets: () => ({ ability: 'Avatar_DanHengPT_00_Skill02_Phase02', primary: [target] }),
      execute: current => recruit(current, data, target),
    } }];
  } }];
}

function additional(partner: EntityState, targets: readonly string[], ratio: number): Attack {
  return { actor: partner.definition.id, label: '同袍附加伤害', category: 'extra', damageKind: 'additional',
    element: partner.definition.element ?? 'physical',
    hits: [{ targets, scaling: { stat: 'atk', ratio } }] };
}

function dragonAttack(data: PlayerData, dragonId: string): Step {
  return { kind: 'compute', run: view => {
    const owner = data.id;
    const row = skill(data, 'ultimate');
    const partnerId = entity(view, dragonId)?.actionAssociation;
    const partner = partnerId && entity(view, partnerId);
    const foes = options(view, 'enemy').map(({ id }) => id);
    if (!foes.length) return [];
    const leading = attack(owner, row, 'extra', foes,
      { aoe: true, ratio: param(row, 1), split: [0.25, 0.25, 0.25, 0.25] });
    if (!partner || !isActive(partner)) return [leading];
    const extraMultiplier = data.eidolon >= 2 ? rank(data, '141402', 1) : 1;
    const combo: Step = { kind: 'jointAttack', label: '龙灵强化攻击',
      attacks: [leading.attack, additional(partner, foes, param(row, 7) * extraMultiplier)] };
    return [{ kind: 'call', label: '龙灵强化伤害', exclusive: true, steps: [
      combo,
      ...(activeTrace(data, '1414103') ? [{ kind: 'compute' as const, run: (next: BattleView): Step[] => {
        const target = living(next, 'enemy').toSorted((a, b) => b.hp - a.hp ||
          formationPosition(a.definition) - formationPosition(b.definition))[0];
        const current = entity(next, partner.definition.id);
        return target && current && isActive(current) ? [{ kind: 'attack',
          attack: additional(current, [target.definition.id], trace(data, '1414103', 0) * extraMultiplier) }] : [];
      } }] : []),
    ] }];
  } };
}

function dragonAction(data: PlayerData, dragonId: string, boosted: boolean): Effect {
  const row = skill(data, 'talent');
  const label = boosted ? '龙灵强化行动' : '龙灵护盾行动';
  const multiplier = boosted && data.eidolon >= 2 ? rank(data, '141402', 2) : 1;
  const steps: Step[] = [
    { kind: 'compute', run: view => {
      const targets = living(view, 'ally').map(({ definition }) => definition.id);
      return [{ kind: 'skillTargeting', actor: dragonId, selection: {
        ability: boosted ? 'Avatar_DanHengPT_00_BE_InsertAttack_Phase01' : 'Avatar_DanHengPT_00_BE_InsertShield_Phase01',
        timing: 'beforeUse', primary: boosted ? options(view, 'enemy').map(({ id }) => id) : targets,
      } }, ...targets.flatMap(target => view.modifiers.toReversed()
        .filter(modifier => modifier.holder === target && modifier.dispellable !== false && modifier.values?.debuff === 1)
        .slice(0, param(row, 5)).map((m): Effect => ({ kind: 'removeModifier', id: m.id, reason: 'dispelled' })))];
    } },
    shieldParty(data, row, 0, multiplier),
    ...(activeTrace(data, '1414103') ? [{ kind: 'compute' as const, run(view: BattleView) {
      const shieldTotals = new Map<string, number>();
      for (const { holder, hpShield } of view.modifiers) if (hpShield !== undefined)
        shieldTotals.set(holder, (shieldTotals.get(holder) ?? 0) + hpShield);
      const holder = living(view, 'ally').toSorted((a, b) =>
        (shieldTotals.get(a.definition.id) ?? 0) - (shieldTotals.get(b.definition.id) ?? 0) ||
        formationPosition(a.definition) - formationPosition(b.definition))[0]?.definition.id;
      if (!holder) return [];
      const amount = view.stat(data.id, 'atk') * trace(data, '1414103', 1) + trace(data, '1414103', 2);
      return [addShield(view, data, holder, amount * multiplier, param(row, 2))];
    } }] : []),
    ...(boosted ? [
      { kind: 'counter' as const, entity: data.id, key: empoweredTurns, amount: -1, resource: { source: dragonId } },
      dragonAttack(data, dragonId),
    ] : []),
  ];
  return { kind: 'enqueue', request: {
    kind: 'ability', actor: dragonId, label, steps, observeAbilityStart: true,
    eligible: view => {
      const caster = entity(view, data.id);
      return !!caster && isLiving(caster);
    },
  } };
}

function profiles(data: PlayerData): EntityProfile[] {
  const owner = data.id;
  const row = skill(data, 'skill');
  const ultimate = skill(data, 'ultimate');
  const cost = need(row.cost, '141402/cost');
  const markActive = (view: BattleView) => {
    const id = dragon(view, owner)?.actionAssociation;
    return id !== undefined && findModifier(view, owner, companionMarker, id) !== undefined;
  };
  const vulnerability = (view: BattleView, target: string) =>
    data.eidolon >= 6 && markActive(view) && entity(view, target)?.definition.team === 'enemy' ? rank(data, '141406', 0) : 0;
  const defenseIgnore = (view: BattleView, actor: string) =>
    data.eidolon >= 6 && findModifier(view, owner, companionMarker, actor) ? rank(data, '141406', 2) : 0;
  return [{
    id: owner,
    skills: [basic(data, [0.3, 0.7]), {
      id: 'skill', name: row.name ?? '指定同袍与护盾', category: 'skill', targets: partyTargets,
      legal: view => view.points >= cost, pay: () => [{ kind: 'points', actor: owner, amount: -cost }],
      abilityTargets: (_view, _actor, selected) => ({ ability: 'Avatar_DanHengPT_00_Skill02_Phase02',
        primary: selected === undefined ? [] : [selected] }),
      plan: (view, _actor, target) => target ? recruit(view, data, target) : [],
    }, {
      id: 'ultimate', name: ultimate.name ?? '全体攻击与护盾', category: 'ultimate', energyCost: energyMax(data),
      abilityTargets: view => ({ ability: 'Avatar_DanHengPT_00_Skill03_Phase02', primary: options(view, 'enemy').map(t => t.id) }),
      plan(view) {
        const targets = options(view, 'enemy').map(t => t.id);
        const main = attack(owner, ultimate, 'ultimate', targets, { aoe: true });
        const linked = dragon(view, owner);
        const partner = linked?.actionAssociation && entity(view, linked.actionAssociation);
        const damage: Step = data.eidolon >= 6 && partner && isActive(partner) ?
          { kind: 'jointAttack', label: '终结技与同袍附伤',
            attacks: [main.attack, additional(partner, targets, rank(data, '141406', 1))] } : main;
        return [
          ...(data.eidolon >= 1 ? [
            { kind: 'points' as const, actor: owner, amount: rank(data, '141401', 0) },
            ...(partner && isActive(partner) ? [buff(view, owner, rankOne, '同袍抗性穿透', partner.definition.id, [], {
              lifetime: duration(view, partner.definition.id, rank(data, '141401', 2)),
              damageDealt: { penetration: rank(data, '141401', 1) },
            })] : []),
          ] : []),
          damage,
          { kind: 'counter', entity: owner, key: empoweredTurns,
            amount: param(ultimate, 2) + (data.eidolon >= 2 ? rank(data, '141402', 0) : 0), resource: { source: owner } },
          shieldParty(data, ultimate, 3), ...grantEnergy(owner, ultimate),
          ...(linked && data.eidolon >= 2 ? [{ kind: 'setActionReady' as const, targets: [{ entity: linked.definition.id }] }] : []),
        ];
      },
    }],
    beforeHitOnce: 'dan-heng-companion-before-attack',
    beforeHit({ attack }, view) {
      const linked = dragon(view, owner);
      if (!activeTrace(data, '1414102') || !linked || !isActive(linked) || attack.actor !== linked.actionAssociation ||
          attack.damageKind === 'additional' || attack.damageKind === 'dot' || attack.trueDamage) return [];
      return [
        ...energyGain(view, { origin: 'talent', source: attack.actor, affected: owner,
          scaling: 'base', amount: trace(data, '1414102', 1) }),
        { kind: 'advanceBatch', targets: [{ entity: linked.definition.id, ratio: trace(data, '1414102', 2) }] },
      ];
    },
    hit: ({ attack, target }, view) => ({ vulnerabilities: vulnerability(view, target), defenseIgnore: defenseIgnore(view, attack.actor) }),
    breakDamage: ({ actor, target, kind }, view) => ({
      vulnerabilities: vulnerability(view, target),
      defenseIgnore: kind === 'direct' || kind === 'super-break' ? defenseIgnore(view, actor) : 0,
    }),
    listeners: () => [{ kind: 'turnStarted', run(event, view) {
      const linked = dragon(view, owner);
      return linked && event.actor === linked.definition.id ?
        [dragonAction(data, linked.definition.id, counter(view, owner, empoweredTurns) > 0)] : [];
    } }],
  }, { id: dragonProfileId(owner), naturalActionByRequest: true, skills: [] }];
}

export const danHengPermansorTerraeDefinition: CharacterDefinition = {
  avatarId: 1414, form: 0, maxSupportedEidolon: 6, openingRules: {}, profiles, technique,
  entryParts: (choice, data) => choice.kind === 'technique'
    ? [{ phase: 'enter', priority: -55, steps: technique(data) }] : undefined,
  passive: data => activeTrace(data, '1414102') ? [{
    kind: 'advanceBatch', targets: [{ entity: data.id, ratio: trace(data, '1414102', 0) }],
  }] : [],
};
