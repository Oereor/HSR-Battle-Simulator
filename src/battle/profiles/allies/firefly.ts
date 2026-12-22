import { isImmediateBreak } from '../../../damage/special.js';
import type { CharacterDefinition } from '../../composition.js';
import { formationNeighbors } from '../../formation.js';
import type { PlayerData } from '../../scene-types.js';
import type { BattleView, Effect, EntityProfile, Fact, Hit, Skill, Step } from '../../types.js';
import { activeTrace, buff, cleanDebuffs, counter, duration, energyMax, entity, findModifier, modifierId, need, options, param, rank, skill, trace } from '../queries.js';
import { attack, basic, grantEnergy } from '../skill-steps.js';

const mode = 'complete-combustion';
const enhanced = 'combustion-attack';
const overdrive = 'combustion-skill';
const delays = 'combustion-delays';
const bonusCooldown = 'combustion-extra-turn-cooldown';
const split = [0.15, 0.15, 0.15, 0.15, 0.4];

function implants(view: BattleView, owner: string, targets: readonly string[], turns: number): Effect[] {
  return targets.map(holder => ({ kind: 'modifier', modifier: {
    id: modifierId(view, owner, 'fire-implant', holder), holder, source: owner, name: '火属性弱点', key: 'fire-implant',
    implant: 'fire', lifetime: duration(view, holder, turns), inspection: { kind: 'debuff', recipients: [holder] },
  } }));
}

function passive(data: PlayerData): Step[] {
  const owner = data.id;
  const key = 'attack-to-break';
  return [{ kind: 'compute', run(view) {
    const minimum = energyMax(data) * param(skill(data, 'talent'), 1);
    const initial = entity(view, owner)!.energy;
    const effects: Effect[] = initial < minimum ? [{ kind: 'energy', entity: owner, amount: minimum - initial }] : [];
    if (activeTrace(data, '11310103')) {
      const id = modifierId(view, owner, key, owner);
      const value = (index: number) => trace(data, '11310103', index);
      effects.push(buff(view, owner, key, '攻击力转化为击破特攻', owner, [], { live: [{
        id: id + '/break', source: { instanceId: id, entity: owner, effectId: key },
        target: { entity: owner, stat: 'break_dmg' }, stage: 'conversion',
        reads: [{ entity: owner, stat: 'atk', view: 'convertible' }],
        evaluate: ([atk = 0]) => Math.floor(Math.max(0, atk - value(0)) / value(1)) * value(2),
      }] }));
    }
    return effects;
  } }];
}

function technique(data: PlayerData, implant: boolean): Step {
  const row = skill(data, 'technique');
  return { kind: 'compute', run(view) {
    const targets = options(view, 'enemy').map(o => o.id);
    if (implant) return implants(view, data.id, targets, param(row, 2));
    return [{ kind: 'attack', attack: {
      actor: data.id, label: row.name ?? '焦土陨击', category: 'technique', element: data.element,
      presentation: { pattern: 'aoe' },
      entryImplants: targets.filter(target => findModifier(view, data.id, 'fire-implant', target)),
      hits: [{ targets, scaling: { stat: 'atk', ratio: param(row, 1) },
        toughness: need(row.toughness?.[0], '1131007') }],
    } }];
  } };
}

function profiles(data: PlayerData): EntityProfile[] {
  const owner = data.id;
  const timer = owner + '/countdown';
  const standard = skill(data, 'skill');
  const ultimate = skill(data, 'ultimate');
  const talent = skill(data, 'talent');
  const burning = (view: BattleView) => !!findModifier(view, owner, mode, owner);
  const countdown = (view: BattleView) => view.entities.find(e => e.definition.profile === timer && e.hp > 0);
  const defense = (view: BattleView) => data.eidolon >= 1 && findModifier(view, owner, overdrive, owner)
    ? rank(data, '1131001', 0) : 0;
  const firePenetration = (view: BattleView, element: string) =>
    data.eidolon >= 6 && element === 'fire' && burning(view) ? rank(data, '1131006', 0) : 0;
  const setCooldown = (amount: number): Effect => ({ kind: 'counter', entity: owner, key: bonusCooldown, set: true, amount });

  function extraTurn(event: Fact, view: BattleView): Effect[] {
    const cast = event.context?.skillUse;
    if (data.eidolon < 2 || event.actor !== owner || !event.target || event.reason === 'summonerDied' ||
      entity(view, event.target)?.definition.team !== 'enemy' || !burning(view) || counter(view, owner, bonusCooldown) ||
      cast?.actor !== owner || !['enhancedBasic', 'enhancedSkill'].includes(cast.skill) ||
      event.kind === 'toughnessBroken' && event.breakLayer === 'extra' &&
      entity(view, event.target)?.extraToughness?.onBreak !== 'standard') return [];
    return [setCooldown(1), { kind: 'enqueue', request: {
      kind: 'extra', actor: owner, label: '完全燃烧·额外回合', priority: 'standard', acrossWave: 'retain',
      onCancel: [setCooldown(0)],
    } }];
  }

  function enhancedAction(isSkill: boolean): Skill {
    const id = isSkill ? 'enhancedSkill' : 'enhancedBasic';
    const row = skill(data, id);
    const cost = isSkill && data.eidolon === 0 ? need(row.cost, id) : 0;
    const label = row.name ?? id;
    return {
      id, name: label, category: isSkill ? 'skill' : 'basic', targets: view => options(view, 'enemy'),
      legal: view => burning(view) && view.points >= cost,
      pay: () => cost ? [{ kind: 'points', actor: owner, amount: -cost }] : [],
      plan(view, actor, target) {
        if (!target) return [];
        const adjacent = isSkill ? formationNeighbors(view.entities, 'enemy', target).map(e => e.definition.id) : [];
        const heal = view.stat(owner, 'hp') * (isSkill ? 0.25 : param(row, 1));
        const effect = isSkill ? Math.min(param(row, 6), view.stat(owner, 'break_dmg')) : 0;
        const hits: Hit[] = [];
        for (const part of split) {
          hits.push({ targets: [target], scaling: { stat: 'atk',
            ratio: part * (param(row, 0) + (isSkill ? effect * param(row, 4) : 0)) },
          toughness: part * need(row.toughness?.[0], id) });
          if (adjacent.length) hits.push({ targets: adjacent,
            scaling: { stat: 'atk', ratio: part * (param(row, 1) + effect * param(row, 5)) },
            toughness: part * need(row.toughness?.[2], id) });
        }
        const key = isSkill ? overdrive : enhanced;
        return [
          buff(view, owner, key, label, owner, [{ stat: 'break_efficiency',
            amount: param(ultimate, 1) + (data.eidolon >= 6 ? rank(data, '1131006', 1) : 0) }]),
          { kind: 'heal', source: actor, target: actor, amount: heal, scaling: 'base' },
          ...(isSkill ? implants(view, actor, [target, ...adjacent], 2) : []),
          { kind: 'attack', attack: { actor, label, category: isSkill ? 'skill' : 'basic', element: data.element,
            presentation: { pattern: isSkill ? 'blast' : 'single', primary: target },
            hits, followUpTarget: target } },
          { kind: 'removeModifier', id: modifierId(view, owner, key, owner), reason: 'attackComplete' },
          ...(!isSkill ? [{ kind: 'points' as const, actor, amount: 1 }] : []),
          ...grantEnergy(owner, row),
        ];
      },
    };
  }
  const attacking = (view: BattleView) => !!(findModifier(view, owner, enhanced, owner) || findModifier(view, owner, overdrive, owner));
  const cost = need(standard.cost, '1131002');
  return [{
    id: owner,
    inspection(source, subject, view) {
      const effect = findModifier(view, source, mode, subject);
      return effect ? { parameters: [{ modifier: effect.id, values: {
        enhancedBreakEfficiency: param(ultimate, 1), enhancedBreakVulnerability: param(ultimate, 0),
      } }] } : {};
    },
    skills: [{ ...basic(data), legal: view => !burning(view) }, {
      id: 'skill', name: standard.name ?? '天火轰击', category: 'skill', copyable: true,
      legal: view => !burning(view) && view.points >= cost, targets: view => options(view, 'enemy'),
      pay: () => [{ kind: 'points', actor: owner, amount: -cost }],
      plan: (view, actor, target) => target ? [
        { kind: 'loseHp', source: actor, target: actor, amount: view.stat(owner, 'hp') * param(standard, 1), floor: 1 },
        { kind: 'energy', entity: actor, amount: energyMax(data) * param(standard, 2) },
        attack(actor, standard, 'skill', [target], { split: [0.4, 0.6] }),
        { kind: 'counter', entity: owner, key: 'sam-advance', amount: 1 },
      ] : [],
    }, {
      id: 'ultimate', name: ultimate.name ?? '完全燃烧', category: 'ultimate', energyCost: energyMax(data),
      legal: view => !burning(view),
      plan: view => [
        { kind: 'spawn', entity: { id: timer + '/' + view.revision, profile: timer, name: '完全燃烧倒计时',
          team: 'neutral', level: data.level, slot: 1, selectable: false, occupiesFormation: false,
          stats: { hp: { mode: 'total', effective: 1 }, spd: { mode: 'total', effective: param(ultimate, 3) } } } },
        buff(view, owner, mode, '完全燃烧', owner, [
          { stat: 'spd', amount: param(ultimate, 2) }, { stat: 'effect_res', amount: param(talent, 3) },
          ...(data.eidolon >= 4 ? [{ stat: 'effect_res' as const, amount: rank(data, '1131004', 0) }] : []),
          ...(activeTrace(data, '11310101') ? [{ stat: 'break_dmg' as const, amount: trace(data, '11310101', 0) }] : []),
        ], { onRemove: (_event, next) => {
          const clock = countdown(next);
          return clock ? [{ kind: 'depart', entity: clock.definition.id, reason: 'combustionEnded' }] : [];
        } }),
        ...(activeTrace(data, '11310101') ? [{ kind: 'counter' as const, entity: owner, key: delays, amount: 0, set: true }] : []),
        { kind: 'advanceBatch', targets: [{ entity: owner, ratio: 1 }] },
        ...grantEnergy(owner, ultimate),
      ],
    }, enhancedAction(false), enhancedAction(true)],
    listeners: () => [{
      // The next natural action unlocks only at action completion.
      kind: 'actionCompleted', run(event, view) {
        const uses = counter(view, owner, 'sam-advance');
        if (event.actor !== owner || !uses) return [];
        return [{ kind: 'counter', entity: owner, key: 'sam-advance', amount: 0, set: true },
          { kind: 'advanceBatch', targets: [{ entity: owner, ratio: uses * param(standard, 3) }] }];
      },
    }, {
      kind: 'turnStarted', run: (event, view) =>
        event.actor === owner && counter(view, owner, bonusCooldown) ? [setCooldown(0)] : [],
    }, {
      kind: 'entityDied', run: extraTurn,
    }, {
      kind: 'phaseDepleted', run: extraTurn,
    }, {
      kind: 'toughnessBroken', run: extraTurn,
    }, {
      kind: 'energyChanged', run: (event, view) => event.target === owner && (event.amount ?? 0) > 0 &&
        entity(view, owner)?.energy === energyMax(data) ? cleanDebuffs(view, owner, 'debuff', view.modifiers.length) : [],
    }, {
      kind: 'toughnessBroken', run(event, view) {
        const clock = countdown(view);
        if (!clock || event.actor !== owner || !attacking(view) || counter(view, owner, delays) >= trace(data, '11310101', 2) ||
          (event.breakLayer === 'extra' && event.target && entity(view, event.target)?.extraToughness?.onBreak !== 'standard')) return [];
        return [{ kind: 'counter', entity: owner, key: delays, amount: 1 },
          { kind: 'advanceBatch', targets: [{ entity: clock.definition.id, ratio: -trace(data, '11310101', 1) }] }];
      },
    }],
    hit({ attack, target }, view) {
      if (target === owner) {
        const unit = entity(view, owner)!;
        const ratio = burning(view) ? 1 : Math.min(1, (1 - unit.hp / unit.maxHp) / (1 - param(talent, 2)));
        return { reductions: ratio * param(talent, 0) };
      }
      return attack.actor === owner ? { defenseIgnore: defense(view), penetration: firePenetration(view, attack.element) } : {};
    },
    breakDamage({ actor, kind, element }, view) {
      if (actor !== owner) return {};
      const penetration = firePenetration(view, element);
      return attacking(view) && isImmediateBreak(kind)
        ? { defenseIgnore: defense(view), vulnerabilities: param(ultimate, 0), penetration } : { penetration };
    },
    conversions(attack, _target, view, _provider, scope) {
      if (scope !== 'attack' || attack.actor !== owner || !burning(view) || !activeTrace(data, '11310102')) return [];
      const be = view.stat(owner, 'break_dmg');
      const value = (index: number) => trace(data, '11310102', index);
      const multiplier = be >= value(1) ? value(3) : be >= value(0) ? value(2) : 0;
      return multiplier ? [{ id: '11310102', order: 2, scope, actor: owner, element: data.element, multiplier,
        acceptsPreBreak: true, coefficient: 'settlement' }] : [];
    },
  }, {
    id: timer, autoSelectSkill: true, skills: [{
      id: 'expire', name: '完全燃烧结束', category: 'basic', plan: view =>
        [{ kind: 'removeModifier', id: modifierId(view, owner, mode, owner), reason: 'countdown' }],
    }],
  }];
}

export const fireflyDefinition: CharacterDefinition = {
  openingRules: { initiates: true },
  avatarId: 1310, form: 1, maxSupportedEidolon: 6, profiles, passive,
  entryParts: (choice, data) => choice.kind === 'technique' ? [
    { phase: 'enter', priority: -80, steps: [technique(data, true),
      { kind: 'compute', run: view => [buff(view, data.id, 'scorched-earth', '焦土陨击', data.id, [], {
        listeners: [{ kind: 'waveStarted', run: () => [{ kind: 'enqueue', request: {
          actor: data.id, label: '焦土陨击', kind: 'ability', priority: 'reaction',
          steps: [technique(data, true), technique(data, false)],
        } }] }],
      })] }] },
    { phase: 'enter', priority: -60, steps: [technique(data, false)] },
  ] : undefined,
};
