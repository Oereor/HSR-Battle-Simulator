import type { CharacterDefinition } from '../../composition.js';
import { energyGain } from '../../energy.js';
import { isFormationTarget } from '../../formation.js';
import { isActive } from '../../lifecycle.js';
import type { PlayerData, SkillData } from '../../scene-types.js';
import type { BattleView, Effect, EntityProfile, Skill, Step } from '../../types.js';
import { activeTrace, buff, cleanDebuffs, counter, duration, energyMax, entity, findModifier, modifierId, param, rank, skill, trace } from '../queries.js';
import { basic, grantEnergy } from '../skill-steps.js';

const link = 'sunday/ultimate-link';
const linked = 'sunday/ultimate-recipient';
const critical = 'sunday/critical-rate';
const defense = 'sunday/defense-ignore';
const techniqueReady = 'sunday/technique-ready';
const firstUltimate = 'sunday/first-ultimate';

function selectableAllies(view: BattleView) {
  return view.entities.filter(unit => unit.definition.team === 'ally' && !unit.definition.battleEvent &&
    isFormationTarget(unit) && (!unit.definition.summoner ||
      !view.entities.some(owner => owner.definition.id === unit.definition.summoner && isFormationTarget(owner))))
    .map(({ definition }) => ({ id: definition.id, label: definition.name }));
}

function servants(view: BattleView, target: string): string[] {
  return view.entities.filter(unit => unit.definition.team === 'ally' && !unit.definition.battleEvent &&
    unit.definition.summoner === target && isActive(unit)).map(({ definition }) => definition.id);
}

function actionUnits(view: BattleView, target: string): string[] {
  return view.entities.filter(unit => unit.definition.team === 'ally' && unit.definition.natural !== false && isActive(unit) &&
    (unit.actionAssociation ?? unit.definition.summoner) === target).map(({ definition }) => definition.id);
}

function targetFacts(row: SkillData): NonNullable<Skill['abilityTargets']> {
  return (view, _actor, target) => {
    if (target === undefined) return { ability: String(row.id), primary: [] };
    const source = entity(view, target)?.definition;
    const secondary = source?.summoner ? [source.summoner].filter(id => {
      const owner = entity(view, id);
      return owner !== undefined && isActive(owner);
    }) : servants(view, target);
    return { ability: String(row.id), primary: [target], secondary };
  };
}

function energy(data: PlayerData, amount: number): Step {
  return { kind: 'compute', run: view => energyGain(view, {
    origin: 'talent', affected: data.id, source: data.id, amount, scaling: 'base',
  }) };
}

function techniqueBonus(view: BattleView, data: PlayerData, recipients: readonly string[]): Effect[] {
  if (counter(view, data.id, techniqueReady) === 0) return [];
  const row = skill(data, 'technique');
  return [
    { kind: 'clearCounter', entity: data.id, key: techniqueReady },
    ...recipients.map(holder => buff(view, data.id, 'sunday/technique-damage', '秘技增伤', holder,
      [{ stat: 'all_dmg', amount: param(row, 0) }], { lifetime: duration(view, holder, param(row, 1)) })),
  ];
}

function criticalBonus(view: BattleView, data: PlayerData, holder: string): Effect {
  const talent = skill(data, 'talent');
  const e6 = data.eidolon >= 6;
  const stacks = e6 ? Math.min(rank(data, '131306', 0), (findModifier(view, data.id, critical, holder)?.stacks ?? 0) + 1) : 1;
  const turns = param(talent, 1) + (e6 ? rank(data, '131306', 2) : 0);
  const instanceId = modifierId(view, data.id, critical, holder);
  return buff(view, data.id, critical, '暴击率提高', holder, [{ stat: 'crit_rate', amount: param(talent, 0) * stacks }],
    { stacks, lifetime: duration(view, holder, turns), ...(e6 ? { live: [{
      id: instanceId + '/overflow', source: { entity: data.id, effectId: critical, instanceId },
      target: { entity: holder, stat: 'crit_dmg' }, stage: 'conversion',
      reads: [{ entity: holder, stat: 'crit_rate', view: 'convertible' }],
      evaluate: ([rate = 0]) => Math.max(0, rate - 1) * rank(data, '131306', 1) * 100,
    }] } : {}) });
}

function linkRecipient(view: BattleView, data: PlayerData, holder: string, parent: string): Effect {
  const ultimate = skill(data, 'ultimate');
  const instanceId = modifierId(view, data.id, linked, holder);
  return buff(view, data.id, linked, '终结技受益者', holder, data.eidolon >= 2
    ? [{ stat: 'all_dmg', amount: rank(data, '131302', 0) }] : [],
  { parent, dispellable: false, live: [{
    id: instanceId + '/crit-damage', source: { entity: data.id, effectId: linked, instanceId },
    target: { entity: holder, stat: 'crit_dmg' }, stage: 'conversion',
    reads: [{ entity: data.id, stat: 'crit_dmg', view: 'convertible' }],
    evaluate: ([value = 0]) => value * param(ultimate, 1) + param(ultimate, 3),
  }] });
}

function sundayProfile(data: PlayerData): EntityProfile {
  const owner = data.id;
  const standard = skill(data, 'skill');
  const ultimate = skill(data, 'ultimate');
  const attackSkill = basic(data);
  const cost = standard.cost ?? 1;
  const linkMarker = (view: BattleView) => findModifier(view, owner, link, owner);
  const e1Defense = (view: BattleView, holder: string) => {
    const defenseIgnore = findModifier(view, owner, defense, holder)?.values?.ignore;
    return defenseIgnore === undefined ? {} : { defenseIgnore };
  };
  return {
    id: owner,
    skills: [{ ...attackSkill, abilityTargets: targetFacts(skill(data, 'basic')) }, {
      id: 'skill', name: '定向支援', category: 'skill', targets: selectableAllies,
      abilityTargets: targetFacts(standard),
      legal: view => view.points >= cost,
      pay: (_view, actor) => [{ kind: 'points', actor, amount: -cost }],
      plan(view, _actor, target) {
        if (target === undefined) return [];
        const companions = actionUnits(view, target);
        const recipients = [target, ...servants(view, target)];
        const damage = param(standard, 1) + (recipients.length > 1 || companions.length > 0 ? param(standard, 3) : 0);
        const effects: Step[] = [
          ...(activeTrace(data, '1313103') ? recipients.flatMap(holder =>
            cleanDebuffs({ modifiers: view.modifiers.toReversed() }, holder, 'debuff', trace(data, '1313103', 0))) : []),
          ...recipients.map(holder => buff(view, owner, 'sunday/skill-damage', '战技增伤', holder,
            [{ stat: 'all_dmg', amount: damage }], { lifetime: duration(view, holder, param(standard, 2)) })),
          ...techniqueBonus(view, data, recipients),
          ...(findModifier(view, owner, linked, target) ? [{ kind: 'points' as const, actor: owner, amount: 1 }] : []),
        ];
        if (entity(view, target)?.definition.path !== 'Shaman') effects.push({
          kind: 'setActionReady', targets: [target, ...companions].map(id => ({ entity: id })),
          order: companions.map(id => ({ before: target, after: id })),
        });
        effects.push(...recipients.map(holder => criticalBonus(view, data, holder)));
        if (data.eidolon >= 1) effects.push(...[...new Set([...recipients, ...companions])].map(holder =>
          buff(view, owner, defense, '无视防御', holder, [], {
            lifetime: duration(view, target, rank(data, '131301', 0)),
            values: { ignore: rank(data, '131301', holder === target && !entity(view, target)?.definition.summoner ? 1 : 2) },
          })));
        return [...effects, ...grantEnergy(owner, standard)];
      },
    }, {
      id: 'ultimate', name: '回能与暴击伤害支援', category: 'ultimate', energyCost: energyMax(data),
      targets: selectableAllies, abilityTargets: targetFacts(ultimate), holdUltimateReservation: true,
      plan(view, _actor, target) {
        if (target === undefined) return [];
        const current = entity(view, target);
        const targetMax = current?.definition.panelEnergyMax ?? current?.definition.energyMax ?? 0;
        const amount = Math.max(trace(data, '1313101', 0), targetMax * param(ultimate, 0));
        const recipients = [target, ...servants(view, target)];
        const marker = linkMarker(view);
        return [
          ...(data.eidolon >= 2 && counter(view, owner, firstUltimate) > 0 ? [
            { kind: 'clearCounter' as const, entity: owner, key: firstUltimate },
            { kind: 'points' as const, actor: owner, amount: rank(data, '131302', 1) },
          ] : []),
          ...energyGain(view, {
            origin: 'skill', source: owner, affected: target, amount, scaling: 'fixed',
            recovery: { effectSource: String(ultimate.id), tag: 'skillRecovery' },
          }),
          ...(target === owner ? [] : [
            ...(marker ? [{ kind: 'removeModifier' as const, id: marker.id, reason: 'retarget' }] : []),
            { kind: 'compute' as const, run: (current: BattleView) => {
              const root = buff(current, owner, link, '终结技持续时间', owner, [], {
                lifetime: { ...duration(current, owner, param(ultimate, 2)), boundary: 'start' }, dispellable: false,
              });
              return [root, ...recipients.map(holder => linkRecipient(current, data, holder, root.modifier.id))];
            } },
          ]),
          ...techniqueBonus(view, data, recipients),
          ...(data.eidolon >= 6 ? recipients.map(holder => criticalBonus(view, data, holder)) : []),
          ...grantEnergy(owner, ultimate),
        ];
      },
    }],
    listeners: () => data.eidolon < 4 ? [] : [{
      kind: 'turnStarted', steps: event => event.actor === owner ? [energy(data, rank(data, '131304', 0))] : [], run: () => [],
    }],
    hit: ({ attack }, view) => e1Defense(view, attack.actor),
    breakDamage: ({ actor }, view) => e1Defense(view, actor),
  };
}

export const sundayDefinition: CharacterDefinition = {
  avatarId: 1313, form: 0, maxSupportedEidolon: 6, profiles: data => [sundayProfile(data)], openingRules: {},
  entryParts(choice, data) {
    if (choice.kind === 'technique') return [{ phase: 'enter', priority: -80, steps: [
      { kind: 'counter', entity: data.id, key: techniqueReady, amount: 1, set: true },
    ] }];
    if (choice.kind !== 'entry') return;
    const steps: Step[] = [];
    if (activeTrace(data, '1313102')) steps.push(energy(data, trace(data, '1313102', 0)));
    if (data.eidolon >= 2) steps.push({ kind: 'counter', entity: data.id, key: firstUltimate, amount: 1, set: true });
    return [{ phase: 'enter', priority: -80, steps }];
  },
};
