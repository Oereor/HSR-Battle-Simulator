import type { CharacterDefinition } from '../../composition.js';
import { energyGain } from '../../energy.js';
import { isFormationTarget } from '../../formation.js';
import { isLiving } from '../../lifecycle.js';
import type { PlayerData } from '../../scene-types.js';
import type { BattleView, Effect, EntityProfile, ExecutionContext, Fact, Step } from '../../types.js';
import { activeTrace, buff, counter, duration, energyMax, entity, findModifier, options, param, rank, skill, trace } from '../queries.js';
import { attack, basic, grantEnergy } from '../skill-steps.js';

const resurgence = 'seele-resurgence';
const amplified = 'seele-amplified';
const speed = 'seele-speed';
const killDamage = 'seele-kill-damage';
const mark = 'seele-butterfly';
const ultimateDamage = 'seele-ultimate-damage';
const autoState = 'seele-auto-skill';
const automaticAttack = '归刃·自动施放';
const advanceAfterTurn = 'seele-advance-after-turn';
const ready = 0;
const spent = 1;
const retry = 2;

function amplify(data: PlayerData, view: BattleView): Effect {
  const talent = skill(data, 'talent');
  return buff(view, data.id, amplified, '增幅', data.id, [{ stat: 'all_dmg', amount: param(talent, 0) }],
    { lifetime: duration(view, data.id, param(talent, 1)) });
}

function technique(data: PlayerData): readonly Step[] {
  const row = skill(data, 'technique');
  return [{ kind: 'choose', input: 'random', label: `${row.name!}·目标`, options: view => options(view, 'enemy'),
    select: target => [{ kind: 'attack', attack: { actor: data.id, label: row.name!, category: 'technique',
      element: data.element, hits: [{ targets: [target], scaling: { stat: 'atk', ratio: param(skill(data, 'skill'), 0) }, crit: true }],
      deferDefeat: true,
    } }],
  }];
}

export function seeleProfile(data: PlayerData): EntityProfile {
  const owner = data.id;
  const row = skill(data, 'skill');
  const ultimate = skill(data, 'ultimate');
  const talent = skill(data, 'talent');
  const cost = row.cost!;
  const resurgenceName = talent.name!;
  const nextResurgence: Effect = { kind: 'enqueue', request: {
    kind: 'extra', actor: owner, label: resurgenceName, priority: 'standard', phase: 'actionEnd', acrossWave: 'cancel',
  } };

  function speedUp(view: BattleView): Effect {
    const cap = data.eidolon >= 2 ? rank(data, '1110202', 0) : 1;
    const stacks = Math.min(cap, (findModifier(view, owner, speed, owner)?.stacks ?? 0) + 1);
    return buff(view, owner, speed, row.name!, owner, [{ stat: 'spd', operation: 'whiteRatio', amount: stacks * param(row, 1) }],
      { stacks, lifetime: duration(view, owner, param(row, 2)) });
  }

  function battleSkill(view: BattleView, target: string, automatic: boolean): readonly Step[] {
    const damage = attack(owner, row, 'skill', [target], { split: [0.2, 0.1, 0.1, 0.6] });
    return [speedUp(view), { ...damage, attack: { ...damage.attack, deferDefeat: true } },
      ...(automatic ? [] : grantEnergy(owner, row))];
  }

  function inResurgence(view: BattleView, context?: ExecutionContext): boolean {
    return view.requests.some(request => request.actor === owner && request.kind === 'extra' &&
      request.label === resurgenceName && request.stage === 'executing' && context?.turn === `extraTurn:${request.sequence}`);
  }

  function defeated(event: Fact, view: BattleView): Effect[] {
    if (event.target === owner) return view.modifiers.filter(modifier => modifier.source === owner && modifier.key === mark)
      .map(({ id }) => ({ kind: 'removeModifier', id, reason: 'sourceDied' }));
    if (!event.target || event.reason === 'summonerDied' || entity(view, event.target)?.definition.team !== 'enemy') return [];
    const effects: Effect[] = [];
    if (event.actor === owner) {
      if (data.eidolon >= 4) effects.push(...energyGain(view, { origin: 'talent', source: owner, affected: owner,
        amount: rank(data, '1110204', 0), scaling: 'base' }));
      if (activeTrace(data, '11102101')) {
        const stacks = Math.min(trace(data, '11102101', 1), (findModifier(view, owner, killDamage, owner)?.stacks ?? 0) + 1);
        effects.push(buff(view, owner, killDamage, '夜行', owner,
          [{ stat: 'all_dmg', amount: stacks * trace(data, '11102101', 0) }],
          { stacks, lifetime: duration(view, owner, trace(data, '11102101', 2)) }));
      }
    }
    if (inResurgence(view, event.context)) return effects;

    if (event.holderModifiers?.some(modifier => modifier.source === owner && modifier.key === mark)) {
      return [...effects, amplify(data, view), nextResurgence];
    }
    const use = event.context?.skillUse;
    if (event.actor === owner && use?.actor === owner && ['basic', 'skill', 'ultimate'].includes(use.category)) {
      const pending = `${resurgence}/${use.id}`;
      if (!findModifier(view, owner, pending, owner)) {
        effects.push(amplify(data, view), buff(view, owner, pending, resurgenceName, owner, [], { visible: false }));
      }
    }
    return effects;
  }

  function autoPending(view: BattleView): boolean {
    return view.requests.some(request => request.kind === 'extraAction' && request.actor === owner && request.label === automaticAttack);
  }

  function targetByHp(view: BattleView, ids?: readonly string[]) {
    return view.entities.filter(target => target.definition.team === 'enemy' && isFormationTarget(target) &&
      (!ids || ids.includes(target.definition.id))).sort((left, right) => left.hp - right.hp ||
        left.definition.slot - right.definition.slot)[0];
  }

  function autoSkill(view: BattleView, targets?: readonly string[]): Effect[] {
    if (counter(view, owner, autoState) === spent || autoPending(view)) return [];
    const qualifying = targets?.filter(id => {
      const target = entity(view, id);
      return target?.definition.team === 'enemy' && target.lifecycle !== 'departed' && target.hp / target.maxHp <= param(row, 3);
    });
    if (qualifying?.length === 0) return [];
    const preferred = targetByHp(view, qualifying);
    if (!targets && !preferred) return [];
    return [{ kind: 'enqueue', request: {
      kind: 'extraAction', actor: owner, label: automaticAttack, priority: 'standard', acrossWave: 'retain',
      eligible: next => counter(next, owner, autoState) !== spent && !!targetByHp(next),
      onCancel: [{ kind: 'counter', entity: owner, key: autoState, amount: retry, set: true }],
      steps: [{ kind: 'compute', run(next) {
        const prior = preferred && entity(next, preferred.definition.id);
        const target = prior && isFormationTarget(prior) ? prior : targetByHp(next);
        if (!target) return [];
        return [{ kind: 'counter', entity: owner, key: autoState, amount: spent, set: true }, { kind: 'skillUse', use: {
          actor: owner, skill: 'skill', category: 'skill', automatic: true, target: target.definition.id, copyable: true,
          execute: (current, use) => use.target ? battleSkill(current, use.target, true) : [],
        } }];
      } }],
    } }];
  }

  function retryAuto(view: BattleView): Effect[] {
    return counter(view, owner, autoState) === retry && !view.modifiers.some(modifier => modifier.holder === owner && modifier.blocksAction)
      ? autoSkill(view) : [];
  }

  function advance(view: BattleView, key: string): Effect[] {
    const times = counter(view, owner, key);
    return times > 0 ? [{ kind: 'clearCounter', entity: owner, key }, {
      kind: 'advanceBatch', targets: [{ entity: owner, ratio: times * trace(data, '11102103', 0) }],
    }] : [];
  }

  function rankOne(view: BattleView, target: string): boolean {
    const unit = entity(view, target);
    return data.eidolon >= 1 && unit !== undefined && unit.hp / unit.maxHp <= rank(data, '1110201', 0);
  }

  const normal = basic(data, [0.3, 0.7]);
  return {
    id: owner,
    skills: [{ ...normal, plan: (view, actor, target) => normal.plan(view, actor, target).map(step => step.kind === 'attack'
      ? { ...step, attack: { ...step.attack, deferDefeat: true } } : step) }, {
      id: 'skill', name: row.name!, category: 'skill', copyable: true, targets: view => options(view, 'enemy'),
      legal: view => view.points >= cost, pay: () => [{ kind: 'points', actor: owner, amount: -cost }],
      plan: (view, _actor, target) => target ? battleSkill(view, target, false) : [],
    }, {
      id: 'ultimate', name: ultimate.name!, category: 'ultimate', energyCost: energyMax(data),
      targets: view => options(view, 'enemy'), plan: (view, actor, target) => target ? [amplify(data, view),
        attack(actor, ultimate, 'ultimate', [target]), ...grantEnergy(owner, ultimate)] : [],
    }],
    listeners: () => [
      { kind: 'entityDied', run: defeated },
      { kind: 'turnStarted', run: event => event.actor === owner
        ? [{ kind: 'counter', entity: owner, key: autoState, amount: ready, set: true }] : [] },
      { kind: 'waveStarted', run: (_event, view) => retryAuto(view) },
      { kind: 'phaseStarted', run: (_event, view) => retryAuto(view) },
      { kind: 'modifierRemoved', run: (event, view) => event.target === owner && event.modifier?.blocksAction ? retryAuto(view) : [] },
      { kind: 'actionCompleted', run: (_event, view) => retryAuto(view) },
      { kind: 'turnEnded', run: (event, view) => event.actor === owner ? advance(view, advanceAfterTurn) : [] },
      { kind: 'extraTurnEnded', run: (event, view) => event.actor === owner ? advance(view, advanceAfterTurn) : [] },
    ],
    hit({ attack: move, target }, view) {
      if (move.actor !== owner) return {};
      return { ...(rankOne(view, target) ? { critRate: rank(data, '1110201', 1), defenseIgnore: rank(data, '1110201', 2) } : {}),
        ...(move.element === 'quantum' && findModifier(view, owner, amplified, owner) ? { penetration: trace(data, '11102102', 0) } : {}),
      };
    },
    breakDamage: ({ actor, element, target }, view) => actor !== owner ? {} : {
      ...(rankOne(view, target) ? { defenseIgnore: rank(data, '1110201', 2) } : {}),
      ...(element === 'quantum' && findModifier(view, owner, amplified, owner) ? { penetration: trace(data, '11102102', 0) } : {}),
    },
    afterDamage(detail, move) {
      return data.eidolon >= 6 && detail.kind === 'regular' && detail.actor === owner && move.category === 'ultimate'
        ? [{ kind: 'counter', entity: owner, key: ultimateDamage, amount: detail.result.damage, set: true }] : [];
    },
    afterAttack(view, move, targets) {
      const extra = targets.flatMap((target): Step[] => {
        const unit = entity(view, target);
        const value = findModifier(view, owner, mark, target)?.values?.damage;
        return value && unit && isLiving(unit) ? [{ kind: 'attack', attack: { actor: owner, label: '乱蝶·真实伤害', category: 'extra',
          damageKind: 'additional', trueDamage: true, element: data.element, hits: [{ targets: [target], flat: value, crit: false }],
        } }] : [];
      });
      if (entity(view, move.actor)?.definition.team !== 'ally' || !targets.length) return extra;
      return [...extra, { kind: 'compute', run: next => autoSkill(next, targets) }];
    },
    skillUse: [{ id: 'seele-after-skill', after(view, use, _owner, context) {
      if (use.actor !== owner) return [];
      const steps: Effect[] = [];
      const pending = findModifier(view, owner, `${resurgence}/${context.skillUse?.id}`, owner);
      if (pending) steps.push({ kind: 'removeModifier', id: pending.id, reason: 'skillFinished' }, nextResurgence);
      if (use.category === 'ultimate' && data.eidolon >= 6 && use.target) {
        const amount = counter(view, owner, ultimateDamage);
        const target = entity(view, use.target);
        if (amount > 0 && target && isLiving(target)) {
          const effect = buff(view, owner, mark, '乱蝶', use.target, [], {
            dispellable: false, lifetime: duration(view, use.target, rank(data, '1110206', 1)),
            values: { damage: amount * rank(data, '1110206', 0) },
          });
          steps.push({ ...effect, modifier: { ...effect.modifier, rememberOnDeath: true } });
        }
        steps.push({ kind: 'clearCounter', entity: owner, key: ultimateDamage });
      }
      if (use.category === 'basic' && activeTrace(data, '11102103')) {
        if (context.actionKind === 'natural') steps.push({ kind: 'advanceBatch', adjustCurrentTurn: true,
          targets: [{ entity: owner, ratio: trace(data, '11102103', 0) }] });
        else if (context.turnActor === owner) steps.push({ kind: 'counter', entity: owner, key: advanceAfterTurn, amount: 1 });
        else steps.push({ kind: 'advanceBatch', targets: [{ entity: owner, ratio: trace(data, '11102103', 0) }] });
      }
      return steps;
    } }],
  };
}

export const seeleDefinition: CharacterDefinition = {
  avatarId: 1102, form: 1, maxSupportedEidolon: 6, profiles: data => [seeleProfile(data)],
  openingRules: { fieldAttack: true, requiresAttack: true }, attack: () => [],
  entryParts(choice, data) {
    if (choice.kind !== 'technique') return undefined;
    return [{ phase: 'enter', priority: -80, steps: [{ kind: 'compute', run: view => [amplify(data, view)] }] },
      { phase: 'enter', priority: -60, steps: technique(data) }];
  },
};
