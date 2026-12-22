import { effectProbability } from '../../break.js';
import type { CharacterDefinition } from '../../composition.js';
import { energyGain } from '../../energy.js';
import { formationNeighbors } from '../../formation.js';
import type { PlayerData } from '../../scene-types.js';
import type { BattleView, Effect, EntityProfile, Fact, Step } from '../../types.js';
import { activeTrace, buff, counter, duration, energyMax, entity, findModifier, living, modifierId, need, options, param, rank, skill, trace } from '../queries.js';
import { basic, grantEnergy } from '../skill-steps.js';

const scorching = 'fugue-scorching';
const prayer = 'fugue-prayer';
const sharedBreak = 'fugue-break-effect';

function passive(data: PlayerData): Step[] {
  if (!activeTrace(data, '1225102') && data.eidolon < 6) return [];
  return [{ kind: 'compute', run: view => [
    ...(activeTrace(data, '1225102') ? [
      buff(view, data.id, 'fugue-b2', '涂山玄设', data.id, [{ stat: 'break_dmg', amount: trace(data, '1225102', 0) }]),
    ] : []),
    ...(data.eidolon >= 6 ? [buff(view, data.id, 'fugue-rank-six', '弱点击破效率提高', data.id,
      [{ stat: 'break_efficiency', amount: rank(data, '122506', 0) }])] : []),
  ] }];
}

function lowerDefense(data: PlayerData, target: string, chance: number): Step {
  const row = skill(data, 'skill');
  return { kind: 'chance', label: `忘归人 · 防御降低 · ${target}`,
    probability(view) {
      const enemy = entity(view, target);
      if (!enemy?.hp || enemy.definition.immuneToDebuffs) return 0;
      return effectProbability(chance, view.stat(data.id, 'effect_hit'),
        enemy.definition.stats.effect_res ? view.stat(target, 'effect_res') : 0);
    },
    success: view => [buff(view, data.id, 'fugue-defense', '防御力降低', target,
      [{ stat: 'def', operation: 'whiteRatio', amount: -param(row, 3) }],
      { lifetime: duration(view, target, param(row, 4)), values: { debuff: 1 } })],
  };
}

function technique(data: PlayerData): Step[] {
  const row = skill(data, 'technique');
  return [{ kind: 'compute', run: view => view.wave !== 1 ? [] : [
    { kind: 'advanceBatch', targets: [{ entity: data.id, ratio: param(row, 3) }] },
    ...options(view, 'enemy').map(({ id }) => lowerDefense(data, id, param(row, 1))),
  ] }];
}

function prayerStatus(view: BattleView, data: PlayerData, target: string, parent: string): Effect {
  const owner = data.id;
  const row = skill(data, 'skill');
  const binding = {
    parent, ignoreWeakness: param(row, 5),
    onRemove(event: Fact, next: BattleView): Effect[] {
      if (data.eidolon >= 6 || event.reason === 'parentRemoved' || event.reason === 'retarget') return [];
      return next.modifiers.some(m => m.id === parent)
        ? [{ kind: 'removeModifier', id: parent, reason: 'prayerEnded' }] : [];
    },
  };
  return buff(view, owner, prayer, '狐祈', target, [
    { stat: 'break_dmg', amount: param(row, 1) },
    ...(data.eidolon >= 1 ? [{ stat: 'break_efficiency' as const, amount: rank(data, '122501', 0) }] : []),
  ], binding);
}

function grantPrayer(view: BattleView, data: PlayerData, target: string): Step[] {
  const owner = data.id;
  const row = skill(data, 'skill');
  const parent = modifierId(view, owner, scorching, owner);
  const recipients = data.eidolon >= 6 ? living(view, 'ally').map(e => e.definition.id) : [target];
  const prior = view.modifiers.find(m => m.source === owner && m.key === prayer && !recipients.includes(m.holder));
  const effects: Effect[] = [];
  if (prior) effects.push({ kind: 'removeModifier', id: prior.id, reason: 'retarget' });
  effects.push(
    buff(view, owner, scorching, '炽灼', owner, [],
      { lifetime: { ...duration(view, owner, param(row, 0)), boundary: 'start' } }),
    ...recipients.map(holder => prayerStatus(view, data, holder, parent)),
  );
  return [{ kind: 'batch', effects }, ...grantEnergy(owner, row)];
}

function profile(data: PlayerData): EntityProfile {
  const owner = data.id;
  const standard = skill(data, 'skill');
  const enhanced = skill(data, 'enhancedBasic');
  const ultimate = skill(data, 'ultimate');
  const talent = skill(data, 'talent');
  const cost = need(standard.cost, '122502/cost');
  const active = (view: BattleView) => !!findModifier(view, owner, scorching, owner);
  const addLayer = (event: Fact, view: BattleView): Effect[] => {
    const target = event.target && entity(view, event.target);
    if (!target || !target.hp || target.definition.team !== 'enemy' || !target.definition.toughness) return [];
    const maximum = target.definition.toughness * param(talent, 1);
    if (target.extraToughness) return target.extraToughness.source === owner ? []
      : [{ kind: 'unsupported', reason: '尚未确认多个额外韧性来源共存规则' }];
    return [{ kind: 'extraToughness', entity: target.definition.id,
      layer: { source: owner, maximum, remaining: maximum, overflow: 'carry', recovery: 'restore', onBreak: 'standard' } }];
  };
  const removeLayers = (event: Fact, view: BattleView): Effect[] => event.target !== owner ? [] :
    living(view, 'enemy').filter(e => e.extraToughness?.source === owner)
      .map(e => ({ kind: 'extraToughness', entity: e.definition.id, layer: null }));
  return {
    id: owner,
    skills: [{ ...basic(data), legal: view => !active(view) }, {
      id: 'enhancedBasic', name: enhanced.name!, category: 'basic', legal: active, targets: view => options(view, 'enemy'),
      plan(view, actor, target) {
        if (!target) return [];
        const adjacent = formationNeighbors(view.entities, 'enemy', target).map(e => e.definition.id);
        return [{ kind: 'attack', attack: { actor, label: enhanced.name!, category: 'basic', element: data.element,
          followUpTarget: target, presentation: { pattern: 'blast', primary: target }, hits: [
            { targets: [target], scaling: { stat: 'atk', ratio: param(enhanced, 0) },
              toughness: need(enhanced.toughness?.[0], '122508/main') },
            { targets: adjacent, scaling: { stat: 'atk', ratio: param(enhanced, 1) },
              toughness: need(enhanced.toughness?.[2], '122508/adjacent') },
          ] } }, { kind: 'points', actor, amount: 1 }, ...grantEnergy(actor, enhanced)];
      },
    }, {
      id: 'skill', name: standard.name!, category: 'skill', legal: view => view.points >= cost,
      targets: view => options(view, 'ally'), pay: () => [{ kind: 'points', actor: owner, amount: -cost }],
      plan: (view, _actor, target) => target ? grantPrayer(view, data, target) : [],
    }, {
      id: 'ultimate', name: ultimate.name!, category: 'ultimate', energyCost: energyMax(data),
      plan(view, actor) {
        const targets = options(view, 'enemy').map(o => o.id);
        return [{ kind: 'attack', attack: { actor, label: ultimate.name!, category: 'ultimate', element: data.element,
          hits: [0.6, 0.1, 0.1, 0.1, 0.1].map(part => ({
            targets, scaling: { stat: 'atk', ratio: param(ultimate, 0) * part },
            toughness: need(ultimate.toughness?.[1], '122503') * part, ignoreWeakness: 1,
          })) } }, ...grantEnergy(actor, ultimate)];
      },
    }],
    skillUse: [{ id: 'fugue-first-refund', after(view, use) {
      if (use.actor === owner && use.skill === 'ultimate' && data.eidolon >= 2) {
        const ratio = rank(data, '122502', 1);
        return [{ kind: 'advanceBatch', targets: living(view, 'ally').map(({ definition }) => ({ entity: definition.id, ratio })) }];
      }
      if (use.actor !== owner || use.skill !== 'skill' || !activeTrace(data, '1225102') ||
          counter(view, owner, 'fugue-refunded')) return [];
      return [{ kind: 'counter', entity: owner, key: 'fugue-refunded', amount: 1 },
        { kind: 'points', actor: owner, amount: trace(data, '1225102', 1) }];
    } }],
    listeners: () => [
      { kind: 'entitySpawned', run(event, view) {
        const parent = data.eidolon >= 6 ? findModifier(view, owner, scorching, owner) : undefined;
        const id = event.target;
        if (parent && id && living(view, 'ally').some(({ definition }) => definition.id === id)) {
          return [prayerStatus(view, data, id, parent.id)];
        }
        return addLayer(event, view);
      } },
      { kind: 'phaseStarted', run: addLayer },
      { kind: 'entityDied', run: removeLayers }, { kind: 'entityDeparted', run: removeLayers },
      { kind: 'toughnessBroken', run(event, view) {
        const target = event.target && entity(view, event.target);
        const delay = trace(data, '1225101', 0);
        if (!delay || !target || !target.hp || target.definition.team !== 'enemy' ||
            !event.actor || entity(view, event.actor)?.definition.team !== 'ally') return [];
        return [{ kind: 'advanceBatch', targets: [{ entity: target.definition.id, ratio: -delay }] }];
      } },
      { kind: 'toughnessBroken', run(event, view) {
        if (data.eidolon < 2 || !event.target) return [];
        const target = entity(view, event.target);
        if (target?.definition.team !== 'enemy' ||
          event.breakLayer === 'extra' && target.extraToughness?.onBreak !== 'standard') return [];
        return energyGain(view, { affected: owner, source: owner, origin: 'talent', scaling: 'base', amount: rank(data, '122502', 0) });
      } },
    ],
    beforeHitOnce: target => 'fugue-defense/' + target,
    beforeHit({ attack, target }, view) {
      if (attack.trueDamage || attack.damageKind === 'additional' || attack.damageKind === 'dot' ||
          !findModifier(view, owner, prayer, attack.actor) || entity(view, target)?.definition.team !== 'enemy') return [];
      return [lowerDefense(data, target, param(standard, 2))];
    },
    beforeBreakDamage({ target, kind }, view) {
      if (kind !== 'direct' || !activeTrace(data, '1225103') || entity(view, target)?.definition.team !== 'enemy') return [];
      const value = (index: number) => trace(data, '1225103', index);
      const amount = value(0) + (view.stat(owner, 'break_dmg') >= value(3) ? value(4) : 0);
      return living(view, 'ally').filter(e => e.definition.id !== owner).map(({ definition: { id } }) => {
        const stacks = Math.min(value(2), (findModifier(view, owner, sharedBreak, id)?.stacks ?? 0) + 1);
        return buff(view, owner, sharedBreak, '玑星太素', id, [{ stat: 'break_dmg', amount: amount * stacks }],
          { stacks, lifetime: duration(view, id, value(1)) });
      });
    },
    breakDamage: ({ actor, kind }, view) => data.eidolon >= 4 && (kind === 'direct' || kind === 'super-break') &&
      findModifier(view, owner, prayer, actor) ? { breakBoost: rank(data, '122504', 0) } : {},
    conversions(attack, target, view, _provider, scope) {
      if (scope !== 'attack' || entity(view, attack.actor)?.definition.team !== 'ally' ||
          entity(view, target)?.definition.team !== 'enemy') return [];
      return [{ id: 'fugue-talent', scope, actor: attack.actor, element: attack.element,
        // Provisional tie order from Scenario C at 99.38s and 190.9s.
        order: -1,
        multiplier: param(talent, 0), acceptsPreBreak: true, coefficient: 'settlement' }];
    },
  };
}

export const fugueDefinition: CharacterDefinition = {
  openingRules: {},
  avatarId: 1225, form: 0, maxSupportedEidolon: 6,
  profiles: data => [profile(data)], passive, technique,
  entryParts: (choice, data) => choice.kind === 'technique'
    ? [{ phase: 'enter', priority: -80, steps: technique(data) }] : undefined,
};
