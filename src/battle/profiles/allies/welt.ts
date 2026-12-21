import { effectProbability } from '../../break.js';
import type { CharacterDefinition } from '../../composition.js';
import { energyGain } from '../../energy.js';
import type { PlayerData } from '../../scene-types.js';
import type { Attack, BattleView, Effect, EntityProfile, Hit, Step } from '../../types.js';
import { activeTrace, buff, duration, energyMax, entity, findModifier, modifierId, need, options, param, rank, skill, trace } from '../queries.js';
import { basic, grantEnergy } from '../skill-steps.js';

const weightless = 'MAvatar_Advanced_Welt_00_Weightless';
const slow = 'MAvatar_Advanced_Welt_00_BPSkill_SpeedDown';
const confine = 'MCommon_Confine';
const rally = 'MAvatar_Advanced_Welt_00_SkillTree01_AllDamageTypeAddedRatio';
const traceOne = '11004101';
const traceTwo = '11004102';
const traceThree = '11004103';
const traceMark = 'MAvatar_Welt_00_SkillTree02_HitMark';
const rankMark = 'MAvatar_Welt_00_Rank01_HitMark';

function abilityHit(attack: Attack): boolean {
  return !attack.trueDamage && attack.damageKind !== 'additional' && attack.damageKind !== 'dot';
}

function slowed(view: BattleView, target: string): boolean {
  return view.modifiers.some(m => m.holder === target && (m.values?.speedDown === 1 ||
    m.breakEffect?.element === 'imaginary' || m.key === confine));
}

function energy(data: PlayerData, view: BattleView, amount: number): Effect[] {
  return energyGain(view, { origin: 'talent', scaling: 'base', source: data.id, affected: data.id, amount });
}

function applyConfine(data: PlayerData, target: string, chance: number, delay: number, speed: number): Step {
  const actor = data.id;
  return {
    kind: 'chance', label: `禁锢 · ${target}`,
    probability: view => debuffChance(view, actor, target, chance, true),
    success: view => {
      const effect = buff(view, actor, confine, '禁锢', target,
        [{ stat: 'spd', amount: -speed, operation: 'whiteRatio' }], {
          lifetime: { ...duration(view, target, 1), boundary: 'start' },
          values: { debuff: 1, control: 1, speedDown: 1 },
        });
      return [{ ...effect, modifier: { ...effect.modifier, blocksAction: true } },
        { kind: 'advanceBatch', adjustCurrentTurn: true, targets: [{ entity: target, ratio: -delay }] }];
    },
  };
}

function debuffChance(view: BattleView, actor: string, target: string, base: number, control: boolean): number {
  const unit = entity(view, target);
  if (!unit?.hp || unit.definition.immuneToDebuffs || (control && (unit.definition.immuneToControl ||
      view.modifiers.some(m => m.holder === target && m.immuneToControl)))) return 0;
  const resistance = unit.definition.debuffRes;
  return effectProbability(base, view.stat(actor, 'effect_hit'),
    unit.definition.stats.effect_res ? view.stat(target, 'effect_res') : 0,
    control ? resistance?.STAT_Confine ?? resistance?.STAT_CTRL ?? 0 : 0);
}

function passive(data: PlayerData): Step[] {
  const owner = data.id;
  return [{ kind: 'compute', run(view) {
    const effects = energy(data, view, trace(data, traceOne, 3));
    if (!activeTrace(data, traceThree)) return effects;
    const threshold = trace(data, traceThree, 0);
    const interval = trace(data, traceThree, 1);
    const perStep = trace(data, traceThree, 2);
    const maximum = trace(data, traceThree, 3);
    const key = 'MAvatar_Advanced_Welt_00_SkillTree03_AttackUp';
    const instanceId = modifierId(view, owner, key, owner);
    effects.push(buff(view, owner, key, '裁决', owner, [], { visible: false, live: [{
      id: instanceId + '/atk', source: { instanceId, effectId: key, entity: owner },
      target: { entity: owner, stat: 'atk' }, stage: 'conversion', reads: [
        { entity: owner, stat: 'effect_hit', view: 'convertible' }, { entity: owner, stat: 'atk', view: 'white' },
      ],
      evaluate: ([hit = 0, white = 0]) => white * Math.min(maximum,
        Math.floor(Math.max(0, hit - threshold) / interval + 1e-9) * perStep),
    }] }));
    return effects;
  } }];
}

function technique(data: PlayerData): Step[] {
  const row = skill(data, 'technique');
  return [{ kind: 'compute', run: view => options(view, 'enemy').map(({ id }) =>
    applyConfine(data, id, param(row, 0), param(row, 1), param(row, 2))) }];
}

function profile(data: PlayerData): EntityProfile {
  const owner = data.id;
  const row = skill(data, 'skill');
  const ultimate = skill(data, 'ultimate');
  const talent = skill(data, 'talent');
  const cost = need(row.cost, `${row.id}/cost`);
  const label = row.name ?? String(row.id);
  const maxDelays = param(ultimate, 5);
  const weight = (view: BattleView, target: string) => findModifier(view, owner, weightless, target);
  const isOffensiveSkill = (category: Attack['category']) => category === 'skill' || category === 'ultimate';

  function lowerSpeed(target: string): Step {
    return { kind: 'chance', label: `速度降低 · ${target}`,
      probability: view => debuffChance(view, owner, target, param(row, 1), false),
      success: view => [buff(view, owner, slow, '速度降低', target,
        [{ stat: 'spd', amount: -param(row, 2), operation: 'whiteRatio' }], {
          lifetime: duration(view, target, param(row, 3)), values: { debuff: 1, speedDown: 1 },
        })],
    };
  }

  function weightlessStatus(view: BattleView, target: string): Effect {
    return buff(view, owner, weightless, '失重', target, [
      { stat: 'def', amount: -param(talent, 1), operation: 'whiteRatio' },
      { stat: 'spd', amount: -param(talent, 2), operation: 'whiteRatio' },
    ], {
      lifetime: duration(view, target, param(ultimate, 6)),
      values: { debuff: 1, speedDown: 1, remainingDelays: maxDelays }, dispellable: false,
      ...(data.eidolon >= 4 ? { damageTaken: { resistanceReduction: rank(data, '1100404', 0) } } : {}),
    });
  }

  function pursued(label: string, target: string, ratio: number): Step {
    return { kind: 'attack', attack: {
      actor: owner, category: 'extra', damageKind: 'additional', label, element: data.element,
      allowDepletedTarget: true, hits: [{ targets: [target], scaling: { stat: 'atk', ratio } }],
    } };
  }

  function markedDamage(view: BattleView, target: string, mark: string, label: string, multiplier: number): Step[] {
    // Keep the invisible claim through the end of the cast, including a target awaiting defeat.
    const key = `${mark}/${target}`;
    return findModifier(view, owner, key, owner) ? [] : [
      buff(view, owner, key, label, owner, [], { visible: false }), pursued(label, target, multiplier),
    ];
  }

  const standardBasic = basic(data);
  const basicAttack = skill(data, 'basic');
  return {
    id: owner,
    skills: [{ ...standardBasic, plan: (view, actor, target) => standardBasic.plan(view, actor, target)
      .map(step => step.kind === 'attack' ? { ...step, attack: { ...step.attack, deferDefeat: 'chain' } } : step) }, {
      id: 'skill', name: label, category: 'skill', copyable: true,
      legal: view => view.points >= cost, targets: view => options(view, 'enemy'),
      pay: () => [{ kind: 'points', actor: owner, amount: -cost }],
      plan(_view, actor, target) {
        if (!target) return [];
        const hit = { scaling: { stat: 'atk', ratio: param(row, 0) },
          toughness: need(row.toughness?.[0], `${row.id}/toughness`), after: (_next: BattleView, target: string) => [lowerSpeed(target)] } as const;
        const bounces: Hit[] = Array.from({ length: 4 }, (_, index) => ({
          ...hit, targets: [], randomTarget: { label: `${label}·弹射 ${index + 1}`, options: view => options(view, 'enemy') },
        }));
        return [{ kind: 'attack', attack: {
          actor, label, category: 'skill', element: data.element, followUpTarget: target, deferDefeat: 'chain',
          presentation: { pattern: 'bounce', primary: target }, hits: [{ ...hit, targets: [target] }, ...bounces],
        } }];
      },
    }, {
      id: 'ultimate', name: ultimate.name ?? String(ultimate.id), category: 'ultimate', energyCost: energyMax(data),
      plan(view, actor) {
        const targets = options(view, 'enemy').map(({ id }) => id);
        return [{ kind: 'attack', attack: {
          actor, label: ultimate.name ?? String(ultimate.id), category: 'ultimate', element: data.element,
          deferDefeat: 'chain', presentation: { pattern: 'aoe' }, hits: [0.1, 0.9].map(part => ({
            targets, scaling: { stat: 'atk', ratio: param(ultimate, 0) * part },
            toughness: need(ultimate.toughness?.[1], `${ultimate.id}/toughness`) * part,
          })),
        } }, { kind: 'compute', run: next => options(next, 'enemy').map(({ id }) =>
          applyConfine(data, id, param(ultimate, 2), param(ultimate, 1), param(ultimate, 3))) },
        ...grantEnergy(actor, ultimate)];
      },
    }],
    skillUse: [{
      id: 'welt-skill-effects',
      before: (view, use) => use.actor === owner && use.category === 'ultimate'
        ? energy(data, view, trace(data, traceThree, 4)) : [],
      after(view, use) {
        if (use.actor !== owner) return [];
        const marks: Effect[] = view.modifiers.filter(m => m.source === owner &&
          (m.key.startsWith(traceMark + '/') || m.key.startsWith(rankMark + '/')))
          .map(m => ({ kind: 'removeModifier', id: m.id, reason: 'resolved' }));
        return use.category === 'ultimate'
          ? [...marks, ...options(view, 'enemy').map(({ id }) => weightlessStatus(view, id))] : marks;
      },
    }],
    beforeHitOnce: target => weightless + '/' + target,
    beforeHit({ attack, target }, view) {
      const affected = weight(view, target);
      const attacker = entity(view, attack.actor)?.definition;
      if (!affected || !abilityHit(attack) || !attacker) return [];
      const steps: Effect[] = [];
      const remaining = affected.values?.remainingDelays ?? 0;
      if (remaining > 0) steps.push(
        { kind: 'advanceBatch', adjustCurrentTurn: true, targets: [{ entity: target, ratio: -param(ultimate, 4) }] },
        { kind: 'modifier', modifier: { ...affected, values: { ...affected.values, remainingDelays: remaining - 1 } } },
      );
      if (attacker.team === 'ally' && !attacker.battleEvent && activeTrace(data, traceOne)) {
        const stacks = Math.min(trace(data, traceOne, 1), (findModifier(view, owner, rally, attack.actor)?.stacks ?? 0) + 1);
        steps.push(buff(view, owner, rally, '惩戒', attack.actor,
          [{ stat: 'all_dmg', amount: trace(data, traceOne, 0) * stacks }], {
            lifetime: duration(view, attack.actor, trace(data, traceOne, 2)), stacks,
          }));
      }
      return steps;
    },
    hit({ attack, target }, view) {
      return data.eidolon >= 6 && attack.actor === owner && abilityHit(attack) &&
        isOffensiveSkill(attack.category) && slowed(view, target)
        ? { critRate: rank(data, '1100406', 0), critDamage: rank(data, '1100406', 1) } : {};
    },
    afterDamage(detail, attack, view) {
      if (detail.kind !== 'regular' || attack.actor !== owner || !abilityHit(attack) ||
          !['basic', 'skill', 'ultimate'].includes(attack.category)) return [];
      const { target } = detail;
      const effects: Step[] = [];
      if (data.eidolon >= 1 && isOffensiveSkill(attack.category) && weight(view, target)) {
        effects.push(...markedDamage(view, target, rankMark, '名的传承',
          param(ultimate, 0) * rank(data, '1100401', 0)));
      }
      if (slowed(view, target)) effects.push(pursued(talent.name ?? String(talent.id), target, param(talent, 0)),
        ...(data.eidolon >= 2 ? energy(data, view, rank(data, '1100402', 0)) : []));
      if (activeTrace(data, traceTwo) && (attack.category === 'basic' || attack.category === 'skill')) {
        const index = attack.category === 'basic' ? 0 : 1;
        effects.push(...markedDamage(view, target, traceMark, '审判',
          param(index === 0 ? basicAttack : row, 0) * trace(data, traceTwo, index)));
      }
      if (attack.category === 'skill') effects.push(...grantEnergy(owner, row));
      return effects;
    },
    listeners: () => [{ kind: 'turnEnded', run(event, view) {
      const effect = event.actor && weight(view, event.actor);
      return effect ? [{ kind: 'modifier', modifier: { ...effect,
        values: { ...effect.values, remainingDelays: maxDelays } } }] : [];
    } }, ...(['entityDied', 'entityDeparted'] as const).map(kind => ({ kind, run: (event: { target?: string }, view: BattleView): Effect[] =>
      event.target === owner ? view.modifiers.filter(m => m.source === owner && m.key === weightless)
        .map(m => ({ kind: 'removeModifier', id: m.id, reason: 'sourceDeparted' })) : [],
    }))],
  };
}

export const weltDefinition: CharacterDefinition = {
  avatarId: 1004, form: 1, maxSupportedEidolon: 6, openingRules: { exclusiveGroup: 'field', fieldAttack: true },
  attack: () => [],
  profiles: data => [profile(data)], passive, technique,
  entryParts(choice, data) {
    if (choice.kind === 'passive') return [{ phase: 'enter', priority: -80, steps: passive(data) }];
    return choice.kind === 'technique' ? [{ phase: 'enter', priority: -80, steps: technique(data) }] : undefined;
  },
};
