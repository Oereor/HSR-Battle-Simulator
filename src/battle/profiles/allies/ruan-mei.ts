import type { CharacterDefinition } from '../../composition.js';
import { energyGain } from '../../energy.js';
import { isActive } from '../../lifecycle.js';
import type { PlayerData } from '../../scene-types.js';
import { isBroken } from '../../toughness.js';
import type { BattleView, Effect, EntityProfile, Fact, Step } from '../../types.js';
import { activeTrace, buff, duration, energyMax, entity, findModifier, living, modifierId, need, param, rank, skill, trace } from '../queries.js';
import { basic, grantEnergy } from '../skill-steps.js';

const talentAura = 'ruan-mei-talent';
const skillAura = 'ruan-mei-skill';
const field = 'ruan-mei-ultimate';
const imprint = 'ruan-mei-recovery-imprint';
const cooldown = 'ruan-mei-recovery-cooldown';
const rankFour = 'ruan-mei-rank-four';

function refreshTeam(view: BattleView, data: PlayerData, key: string, parent: string, holders: readonly string[]): Effect[] {
  const owner = data.id;
  if (key === talentAura) {
    return holders.flatMap(holder => [
      ...(holder === owner ? [] : [buff(view, owner, talentAura + '-speed', '队友速度提高', holder,
        [{ stat: 'spd', operation: 'whiteRatio', amount: param(skill(data, 'talent'), 0) }], { parent })]),
      ...(activeTrace(data, '1303101') ? [buff(view, owner, talentAura + '-break', '击破特攻提高', holder,
        [{ stat: 'break_dmg', amount: trace(data, '1303101', 0) }], { parent })] : []),
    ]);
  }
  if (key === field) {
    return holders.map(holder => buff(view, owner, field + '-benefit', '全属性抗性穿透', holder, [],
      { parent, damageDealt: { penetration: param(skill(data, 'ultimate'), 0) } }));
  }
  const row = skill(data, 'skill');
  const base = param(row, 0);
  return holders.map(holder => {
    const benefit = skillAura + '-benefit';
    const id = modifierId(view, owner, benefit, holder);
    return buff(view, owner, benefit, '队伍击破效率与增伤', holder, [
      { stat: 'break_efficiency', amount: param(row, 1) },
      ...(activeTrace(data, '1303103') ? [] : [{ stat: 'all_dmg' as const, amount: base }]),
    ], {
      parent,
      ...(activeTrace(data, '1303103') ? { live: [{
        id: id + '/damage', source: { instanceId: id, effectId: benefit, entity: owner }, stage: 'afterConversion' as const,
        target: { entity: holder, stat: 'all_dmg' as const },
        reads: [{ entity: owner, stat: 'break_dmg' as const, view: 'effective' as const }],
        evaluate: ([breakEffect]: readonly number[]) => {
          const steps = Math.floor((breakEffect! - trace(data, '1303103', 0)) / trace(data, '1303103', 1) + 1e-9);
          return base + Math.max(0, Math.min(trace(data, '1303103', 3), steps * trace(data, '1303103', 2)));
        },
      }] } : {}),
    });
  });
}

function aura(view: BattleView, data: PlayerData, key: string, label: string, turns?: number): Step {
  const owner = data.id;
  const id = modifierId(view, owner, key, owner);
  const recipients = living(view, 'ally').map(({ definition }) => definition.id);
  return { kind: 'batch', effects: [
    buff(view, owner, key, label, owner, [], turns === undefined ? {} :
      { lifetime: { ...duration(view, owner, turns), boundary: 'start' } }),
    ...refreshTeam(view, data, key, id, recipients),
  ] };
}

function useSkill(view: BattleView, data: PlayerData): Step[] {
  const row = skill(data, 'skill');
  return [aura(view, data, skillAura, '队伍战技增益', param(row, 2)), ...grantEnergy(data.id, row)];
}

function technique(data: PlayerData): Step[] {
  const actor = data.id;
  return [{ kind: 'skillUse', use: {
    actor, skill: 'skill', category: 'skill', automatic: true, copyable: false,
    abilityTargets: () => ({ ability: 'Avatar_RuanMei_Skill02_Phase02', primary: [actor] }),
    execute: view => useSkill(view, data),
  } }];
}

function profile(data: PlayerData): EntityProfile {
  const owner = data.id;
  const row = skill(data, 'skill');
  const ultimate = skill(data, 'ultimate');
  const talent = skill(data, 'talent');
  const cost = need(row.cost, '130302/cost');
  const rankOne = (view: BattleView, actor: string) =>
    data.eidolon >= 1 && findModifier(view, owner, field + '-benefit', actor) ? rank(data, '130301', 0) : 0;
  const hasOwner = (view: BattleView) => {
    const caster = entity(view, owner);
    return !!caster && isActive(caster);
  };
  const spawned = (event: Fact, view: BattleView) => {
    const recipient = event.target && entity(view, event.target);
    if (!recipient || recipient.definition.team !== 'ally' || recipient.definition.battleEvent) return [];
    return [talentAura, skillAura, field].flatMap(key => {
      const parent = findModifier(view, owner, key, owner);
      return parent ? refreshTeam(view, data, key, parent.id, [recipient.definition.id]) : [];
    });
  };
  const eligibleBreaker = (event: Fact, view: BattleView) => {
    const attacker = event.actor && entity(view, event.actor);
    return !!attacker && attacker.definition.team === 'ally' && !attacker.definition.battleEvent;
  };
  return {
    id: owner,
    skills: [basic(data), {
      id: 'skill', name: row.name ?? '团队增益战技', category: 'skill',
      legal: view => view.points >= cost,
      pay: () => [{ kind: 'points', amount: -cost, actor: owner }],
      abilityTargets: () => ({ ability: 'Avatar_RuanMei_Skill02_Phase02', primary: [owner] }),
      plan: view => useSkill(view, data),
    }, {
      id: 'ultimate', name: ultimate.name ?? '抗性穿透领域', category: 'ultimate', energyCost: energyMax(data),
      abilityTargets: view => ({ ability: 'Avatar_RuanMei_Skill03_Phase02',
        primary: living(view, 'ally').map(({ definition }) => definition.id) }),
      plan(view) {
        const turns = param(ultimate, 1) + (data.eidolon >= 6 ? rank(data, '130306', 0) : 0);
        return [aura(view, data, field, '抗性穿透领域', turns), ...grantEnergy(owner, ultimate)];
      },
    }],
    onNaturalStart(view) {
      return activeTrace(data, '1303102') ? energyGain(view, {
        source: owner, affected: owner, amount: trace(data, '1303102', 0), origin: 'talent', scaling: 'base',
      }) : [];
    },
    hit({ attack, target, hit }, view) {
      const defenseIgnore = rankOne(view, attack.actor);
      const defender = entity(view, target);
      if (data.eidolon < 2 || !hasOwner(view) || !defender || !isBroken(defender) ||
          entity(view, attack.actor)?.definition.team !== 'ally' ||
          hit.scaling?.stat !== 'atk' || hit.scaling.entity && hit.scaling.entity !== attack.actor || attack.trueDamage) return { defenseIgnore };
      const { ratio } = hit.scaling;
      const atk = view.stat(attack.actor, 'atk');
      const base = atk * ratio + (hit.flat ?? 0);
      return base <= 0 ? { defenseIgnore } : { defenseIgnore,
        original: [1 + view.stat(attack.actor, 'atk', 'white') * ratio * rank(data, '130302', 0) / base] };
    },
    breakDamage({ actor, kind }, view) {
      return kind === 'direct' || kind === 'super-break' ? { defenseIgnore: rankOne(view, actor) } : {};
    },
    beforeBreakDamage({ target, kind, layer }, view) {
      const defender = entity(view, target);
      if (data.eidolon < 4 || kind !== 'direct' || layer === undefined || defender?.definition.team !== 'enemy') return [];
      return [buff(view, owner, rankFour, '击破后击破特攻提高', owner, [
        { stat: 'break_dmg', amount: rank(data, '130304', 0) },
      ], { lifetime: { ...duration(view, owner, rank(data, '130304', 1)), boundary: 'start' } })];
    },
    delayBreakRecovery(view, _owner, target) {
      const mark = findModifier(view, owner, imprint, target);
      if (!mark) return [];
      const delay = param(ultimate, 2) * view.stat(owner, 'break_dmg') + param(ultimate, 3);
      return [
        { kind: 'removeModifier', id: mark.id, reason: 'breakDelayApplied' },
        { kind: 'breakDamage', actor: owner, target, element: data.element, ratio: param(ultimate, 4) },
        { kind: 'advanceBatch', targets: [{ entity: target, ratio: -delay }] },
      ];
    },
    listeners: () => [
      { kind: 'entitySpawned', run: spawned },
      { kind: 'attackEnded', run(event, view) {
        if (!eligibleBreaker(event, view) || !findModifier(view, owner, field, owner)) return [];
        return (event.targets ?? []).flatMap(target => {
          const defender = entity(view, target);
          return defender?.definition.team === 'enemy' && isActive(defender) && !findModifier(view, owner, cooldown, target) ? [
            buff(view, owner, imprint, '击破恢复印记', target, [], { dispellable: false }),
            buff(view, owner, cooldown, '印记冷却', target, [], { visible: false }),
          ] : [];
        });
      } },
      { kind: 'toughnessBroken', run: () => [], steps(event, view) {
        if (!eligibleBreaker(event, view) || !event.target || entity(view, event.target)?.definition.team !== 'enemy') return [];
        const ratio = param(talent, 1) + (data.eidolon >= 6 ? rank(data, '130306', 1) : 0);
        return [{ kind: 'breakDamage', actor: owner, target: event.target, element: data.element, ratio }];
      } },
      { kind: 'toughnessChanged', run(event, view) {
        if (!event.target || event.reason !== 'recovered') return [];
        return [cooldown, imprint].flatMap(key => {
          const modifier = findModifier(view, owner, key, event.target!);
          return modifier ? [{ kind: 'removeModifier' as const, id: modifier.id, reason: 'breakRecovered' }] : [];
        });
      } },
    ],
  };
}

export const ruanMeiDefinition: CharacterDefinition = {
  avatarId: 1303, form: 0, maxSupportedEidolon: 6, openingRules: {},
  profiles: data => [profile(data)], technique,
  entryParts: (choice, data) => choice.kind === 'technique'
    ? [{ phase: 'enter', priority: -55, steps: technique(data) }] : undefined,
  passive: data => [{ kind: 'compute', run: view => [aura(view, data, talentAura, '天赋队伍增益')] }],
};
