import type { CharacterDefinition } from '../../composition.js';
import { energyGain, teamEnergyTargets } from '../../energy.js';
import { formationNeighbors } from '../../formation.js';
import { isActive } from '../../lifecycle.js';
import { isShieldGrant } from '../../shield.js';
import type { PlayerData } from '../../scene-types.js';
import type { BattleView, Effect, EntityProfile, Fact, Hit, Modifier, Skill, Step } from '../../types.js';
import { activeTrace, buff, cleanDebuffs, counter, duration, entity, findModifier, need, options, param, rank, skill, trace } from '../queries.js';
import { attack, basic } from '../skill-steps.js';
import { poemValues, realmPoem } from './poems.js';

const kindling = 'phainon/kindling';
const overflow = 'phainon/overflow';
const scourge = 'phainon/scourge';
const realm = 'phainon/realm';
const guard = 'phainon/guard';
const guardMark = 'phainon/guard-target';
const killCount = 'phainon/kills';
const countdownOrder = 'phainon/countdown-order';
const rescue = 'phainon/lethal-recovery';
const finale = 'phainon/final-attack';
const counterattack = 'phainon/counterattack';
const shatterDamage = 'phainon/shatter-damage';
const shatterLabel = '毁伤弹射';
const pointB1 = '1408101';
const pointB2 = '1408102';
const pointB3 = '1408103';
const usedTrigger = 'phainon/skill-trigger';

function resource(owner: string, key: string, amount: number, source = owner,
  bounds: { max?: number; set?: true } = {}): Effect {
  return { kind: 'counter', entity: owner, key, amount, resource: { source }, ...bounds };
}

function gainPhainonKindling(view: BattleView, data: PlayerData, amount: number, source = data.id): Effect[] {
  const owner = data.id;
  const talent = skill(data, 'talent');
  const threshold = param(talent, 3);
  const fill = Math.min(amount, Math.max(0, threshold - counter(view, owner, kindling)));
  const excess = amount - fill;
  return [
    ...(fill > 0 ? [resource(owner, kindling, fill, source, { max: threshold })] : []),
    ...(excess > 0 ? [resource(owner, overflow, excess, source, data.eidolon >= 6 ? {} : { max: param(talent, 2) })] : []),
  ];
}

function startBonuses(data: PlayerData): Step[] {
  return [{ kind: 'compute', run(view) {
    const attackStacks = trace(data, pointB3, 1);
    const initial = trace(data, pointB1, 1) + (data.eidolon >= 6 ? rank(data, '140806', 1) : 0);
    return [...gainPhainonKindling(view, data, initial), ...(attackStacks > 0 ? [attackBonus(view, data, 1)] : [])];
  } }];
}

function attackBonus(view: BattleView, data: PlayerData, stacks: number): Effect {
  return buff(view, data.id, 'phainon/trace-attack', '行迹攻击力', data.id,
    [{ stat: 'atk', operation: 'whiteRatio', amount: trace(data, pointB3, 0) * stacks }], { stacks });
}

function techniqueAttack(data: PlayerData): Step {
  return { kind: 'compute', run(view) {
    const row = skill(data, 'technique');
    const strike = attack(data.id, { ...row, element: data.element, name: '秘技伤害',
      toughness: [0, (view.wave ?? 1) > 1 ? row.toughness?.[0] ?? 0 : 0] }, 'technique',
    options(view, 'enemy').map(({ id }) => id), { aoe: true });
    return strike.attack.hits.some(hit => hit.targets.length) ? [strike] : [];
  } };
}

function techniqueResources(data: PlayerData): Step[] {
  const owner = data.id;
  const row = skill(data, 'technique');
  return [{ kind: 'compute', run: view => [
    ...teamEnergyTargets(view).flatMap(target => energyGain(view, {
      origin: 'skill', source: owner, affected: target, scaling: 'fixed', amount: param(row, 2),
    })),
    resource(owner, scourge, param(row, 1), owner, { max: 7 }),
    { kind: 'points', actor: owner, amount: param(row, 3) },
    buff(view, owner, 'phainon/technique-waves', '秘技后续波次', owner, [], {
      visible: false, listeners: [{ kind: 'waveStarted', steps: () => [techniqueAttack(data)], run: () => [] }],
    }),
  ] }];
}

function profiles(data: PlayerData): EntityProfile[] {
  const owner = data.id;
  const talent = skill(data, 'talent');
  const form = skill(data, '140805');
  const ultimate = skill(data, 'ultimate');
  const chargeNeeded = param(ultimate, 1);
  const timer = `${owner}/realm-countdown`;
  const field = (view: BattleView) => findModifier(view, owner, realm, owner);
  const clocks = (view: BattleView) => view.entities.filter(unit => unit.definition.profile === timer && isActive(unit));
  const livingAlly = (view: BattleView, source?: string) => source !== undefined && source !== owner &&
    entity(view, source)?.definition.team === 'ally';
  const ready = (view: BattleView) => !!field(view);
  const poemEffects = (view: BattleView) => {
    const gift = view.modifiers.find(modifier => modifier.key === realmPoem && modifier.holder === owner);
    return gift && entity(view, gift.source)?.lifecycle === 'alive' ? poemValues(view, owner, realmPoem) : undefined;
  };

  function requestAction(view: BattleView): Effect[] {
    if (!ready(view)) return [];
    return [{ kind: 'enqueue', request: {
      kind: 'extraAction', actor: owner, phase: 'actionEnd', label: '境界内行动', eligible: ready,
    } }];
  }

  function finalRequest(view: BattleView): Effect[] {
    if (!ready(view) || view.requests.some(request => request.actor === owner && request.skill === finale)) return [];
    return [{ kind: 'enqueue', request: {
      kind: 'ability', actor: owner, skill: finale, phase: 'actionEnd', label: '境界最后一击',
      priority: 'reaction', actorPolicy: 'living', eligible: ready,
    } }];
  }

  function speedRatio(view: BattleView): number {
    return data.eidolon < 1 ? param(ultimate, 2) : Math.min(rank(data, '140801', 3),
      rank(data, '140801', 4) + counter(view, owner, killCount) * rank(data, '140801', 0));
  }

  function speedModifier(view: BattleView, subject: string): Effect {
    const ratio = speedRatio(view);
    const speed = buff(view, owner, 'phainon/countdown-speed', '境界计时速度', subject, [], { visible: false });
    return { ...speed, modifier: { ...speed.modifier, live: [{ id: `${speed.modifier.id}/speed`,
      source: { entity: owner, effectId: speed.modifier.key, instanceId: speed.modifier.id },
      target: { entity: subject, stat: 'spd' }, stage: 'conversion',
      reads: [{ entity: owner, stat: 'spd', view: 'white' }], evaluate: ([baseSpeed = 0]) => baseSpeed * ratio - 1,
    }] } };
  }

  function seedClocks(view: BattleView): Step[] {
    const count = param(ultimate, 3);
    const steps: Step[] = [];
    for (let index = 0; index < count; index++) {
      const id = `${timer}/${view.revision}/${index}`;
      steps.push({ kind: 'batch', effects: [
        { kind: 'spawn', entity: { id, name: index === count - 1 ? '境界最后一击计时' : '境界行动计时',
          profile: timer, team: 'ally', level: data.level, slot: 1, summonSource: owner, summoner: owner,
          battleEvent: true, battleEventType: 'assist', selectable: false, occupiesFormation: false,
          initialAgRatio: index / Math.max(1, count - 1),
          waveProgress: 'preserve', stats: { hp: { mode: 'total', effective: 1 },
            spd: { mode: 'split', white: 1, convertible: 1, converted: 0 } },
        } },
        speedModifier(view, id),
        resource(id, countdownOrder, index, owner, { set: true }),
      ] });
    }
    return steps;
  }

  function realmWeakness(view: BattleView, target: string, parent: string): Effect {
    const modifier = buff(view, owner, 'phainon/physical-weakness', '境界物理弱点', target, [], { parent, dispellable: false });
    return { ...modifier, modifier: { ...modifier.modifier, implant: 'physical' } };
  }

  function leaveRealm(view: BattleView, source: string): Effect[] {
    const supported = view.entities.filter(unit => unit.temporaryDepartures?.includes(source));
    const current = entity(view, owner);
    const effects: Effect[] = [
      ...clocks(view).map(unit => ({ kind: 'depart' as const, entity: unit.definition.id, reason: 'realmEnded' })),
      ...supported.map(unit => ({ kind: 'returnToBattle' as const, entity: unit.definition.id, key: source })),
    ];
    if (!current || !isActive(current)) return effects;
    const balance = counter(view, owner, overflow) + counter(view, owner, kindling);
    const refill = Math.min(balance + trace(data, pointB1, 0), chargeNeeded);
    effects.push(resource(owner, kindling, refill, owner, { set: true, max: chargeNeeded }),
      resource(owner, overflow, Math.max(0, balance + trace(data, pointB1, 0) - chargeNeeded), owner, { set: true }));
    if (activeTrace(data, pointB3)) {
      const current = findModifier(view, owner, 'phainon/trace-attack', owner);
      effects.push(attackBonus(view, data, Math.min(trace(data, pointB3, 1), (current?.stacks ?? 0) + 1)));
    }
    for (const unit of view.entities) {
      const { id, team, battleEvent, summoner } = unit.definition;
      if (team !== 'ally' || unit.lifecycle !== 'alive' || battleEvent || summoner) continue;
      effects.push(buff(view, owner, 'phainon/realm-exit-speed', '境界结束速度提高', id,
        [{ stat: 'spd', operation: 'whiteRatio', amount: param(form, 5) }], { lifetime: duration(view, id, 1) }));
    }
    return effects;
  }

  function enterRealm(view: BattleView): Step[] {
    const poem = poemEffects(view);
    const excessKindling = counter(view, owner, kindling) + counter(view, owner, overflow) - (poem?.kindlingNeeded ?? 0);
    const bonusCritical = poem ? Math.min(poem.critCap, Math.max(0, excessKindling) * poem.critPerKindling) : 0;
    const root = buff(view, owner, realm, '白厄境界', owner, [
      { stat: 'atk', operation: 'whiteRatio', amount: param(form, 3) },
      { stat: 'hp', operation: 'whiteRatio', amount: param(form, 4) },
    ], { dispellable: false, onRemove(event, next) { return leaveRealm(next, event.modifier!.id); } });
    const rootId = root.modifier.id;
    const saves = buff(view, owner, rescue, '境界濒死恢复', owner, [], {
      visible: false, parent: rootId, reviveRatio: param(form, 1), dispellable: false,
      onRemove: (event, current) => event.reason === 'revived' ? finalRequest(current) : [],
    });
    const dormant = view.entities.filter(e => e.definition.team === 'ally' && e.definition.id !== owner && isActive(e));
    const oldTurn = view.entities.find(e => e.definition.id === view.active && e.definition.team === 'ally' && !e.definition.battleEvent);
    const turns = view.modifiers.flatMap((modifier): Effect[] => {
      const life = modifier.lifetime;
      if (!life || !oldTurn || modifier.holder !== oldTurn.definition.id || modifier.values?.debuff || modifier.breakEffect ||
        modifier.inspection?.kind === 'debuff') return [];
      return [{ kind: 'modifier', modifier: { ...modifier, lifetime: { ...life, turns: life.turns + 1 } } }];
    });
    return [
      { kind: 'batch', effects: [
        resource(owner, kindling, -chargeNeeded),
        resource(owner, scourge, param(form, 0), owner, { max: 7 }),
        ...turns,
        { ...root, modifier: { ...root.modifier, blocksNaturalAction: true } }, saves,
        ...dormant.map(unit => ({ kind: 'temporarilyDepart' as const, entity: unit.definition.id, key: rootId })),
      ] },
      ...(data.eidolon >= 1 ? [buff(view, owner, 'phainon/rank-one-critical', '变身暴击伤害', owner,
        [{ stat: 'crit_dmg', amount: rank(data, '140801', 1) }], { lifetime: duration(view, owner, rank(data, '140801', 2)) })] : []),
      ...(poem ? [buff(view, owner, 'phainon/realm-poem-bonus', '境界赠诗增益', owner,
        [{ stat: 'all_dmg', amount: poem.damageBonus }, { stat: 'crit_dmg', amount: bonusCritical }], { parent: rootId })] : []),
      ...options(view, 'enemy').map(({ id }) => realmWeakness(view, id, rootId)),
      ...seedClocks(view),
    ];
  }

  function useTrigger(event: Fact, view: BattleView, type: 'target' | 'recovery'): Effect[] {
    const selected = event.skillTargeting;
    const action = event.context?.action;
    const ability = event.context?.skillUse?.id ?? event.context?.frame ?? action;
    const source = event.actor;
    if (!ability || !action || !source || source === owner) return [];
    if (type === 'target') {
      if (ready(view) || !selected || ![...selected.primary, ...selected.secondary ?? []].includes(owner)) return [];
    } else if (!activeTrace(data, pointB2) || event.target !== owner || !livingAlly(view, source) ||
      !livingAlly(view, event.context?.skillUse?.actor) || event.gain?.origin !== 'skill' ||
      event.gain.recovery?.tag !== 'skillRecovery') return [];
    const id = `${owner}/${usedTrigger}/${action}/${ability}/${type}`;
    if (view.modifiers.some(m => m.id === id)) return [];
    const token: Modifier = { id, holder: owner, source: owner, key: `${usedTrigger}/${action}`, name: '已结算技能触发', visible: false };
    return [
      { kind: 'modifier', modifier: token },
      ...gainPhainonKindling(view, data, type === 'target' ? 1 : trace(data, pointB2, 2), source),
      ...(type === 'target' && livingAlly(view, source) ? [buff(view, owner, 'phainon/target-critical',
        '友方技能目标暴击伤害', owner, [{ stat: 'crit_dmg', amount: param(talent, 0) }],
        { lifetime: duration(view, owner, param(talent, 1)) })] : []),
    ];
  }

  function blast(id: 'skill' | 'enhancedBasic', category: 'skill' | 'basic', transformed: boolean): Skill {
    const row = skill(data, id);
    const label = transformed ? '境界扩散普攻' : '扩散战技';
    const cost = transformed ? 0 : need(row.cost, '140802');
    const adjacent = (view: BattleView, target: string) => formationNeighbors(view.entities, 'enemy', target).map(e => e.definition.id);
    return {
      id, name: label, category, copyable: !transformed,
      legal: view => ready(view) === transformed && view.points >= cost,
      targets: view => options(view, 'enemy'),
      abilityTargets: (view, _actor, target) => ({ ability: String(row.id), primary: target ? [target] : [],
        secondary: target ? adjacent(view, target) : [] }),
      pay: () => cost ? [{ kind: 'points', actor: owner, amount: -cost }] : [],
      plan: (view, actor, target) => target ? [
        ...(transformed ? [resource(owner, scourge, param(row, 2), owner, { max: 7 })] :
          gainPhainonKindling(view, data, param(row, 2))),
        { kind: 'attack', attack: { actor, label, category, element: data.element,
          presentation: { pattern: 'blast', primary: target }, followUpTarget: target,
          hits: [{ targets: [target], scaling: { stat: 'atk', ratio: param(row, 0) }, toughness: row.toughness?.[0] ?? 0 },
            { targets: adjacent(view, target), scaling: { stat: 'atk', ratio: param(row, 1) }, toughness: row.toughness?.[2] ?? 0 }],
        } },
      ] : [],
    };
  }

  function guardSkill(view: BattleView): Step[] {
    const active = field(view);
    if (!active) return [];
    const row = skill(data, 'enhancedSkill');
    const targets = options(view, 'enemy').map(({ id }) => id);
    return [
      resource(owner, scourge, targets.length, owner, { max: 7 }),
      buff(view, owner, guard, '防御反击', owner, [], { parent: active.id, damageTaken: { reductions: param(row, 1) },
        stacks: 1 + (data.eidolon >= 4 ? rank(data, '140804', 0) : 0) }),
      { kind: 'setActionReady', targets: targets.map(id => ({ entity: id })) },
      ...targets.map(id => buff(view, owner, guardMark, '待反击目标', id, [], { visible: false, parent: active.id })),
    ];
  }

  function retaliationRequest(view: BattleView): Effect[] {
    if (!ready(view) || !findModifier(view, owner, guard, owner) || !options(view, 'enemy').length ||
      view.requests.some(request => request.actor === owner && request.skill === counterattack)) return [];
    return [{ kind: 'enqueue', request: {
      kind: 'ability', actor: owner, priority: 'reaction', phase: 'actionEnd',
      label: '防御反击', skill: counterattack, eligible: ready,
    } }];
  }

  function randomHits(count: number, ratio: number, toughness: number, label: string): Hit[] {
    return Array.from({ length: count }, (_, index) => ({ targets: [], randomTarget: {
      label: `${label} ${index + 1}`, options: current => options(current, 'enemy'),
    }, scaling: { stat: 'atk', ratio }, toughness }));
  }

  function shatter(view: BattleView): Step[] {
    const row = skill(data, 'enhancedSkill2');
    const count = Math.min(param(row, 3), counter(view, owner, scourge));
    const hits = randomHits(count * param(row, 2), param(row, 1), row.toughness?.[0] ?? 0, shatterLabel);
    const detonate = count >= param(row, 3);
    const steps: Step[] = [
      ...cleanDebuffs(view, owner, 'debuff', view.modifiers.length), resource(owner, scourge, -count),
      ...(data.eidolon >= 6 ? [resource(owner, shatterDamage, 0, owner, { set: true })] : []),
      ...(data.eidolon >= 2 && count >= rank(data, '140802', 0) ? requestAction(view) : []),
      { kind: 'attack', attack: { actor: owner, label: shatterLabel, category: 'skill', element: data.element, hits,
        ...(detonate ? { completion: 'action' as const } : {}),
        presentation: { pattern: 'bounce' },
      } },
    ];
    if (detonate) steps.push({ kind: 'compute', run(next) {
      const targets = options(next, 'enemy').map(({ id }) => id);
      if (!targets.length) return [];
      return [{ kind: 'attack', attack: { actor: owner, label: shatterLabel, category: 'skill', element: data.element,
        completion: 'chainEnd', presentation: { pattern: 'aoe' },
        hits: [{ targets, scaling: { stat: 'atk', ratio: param(row, 0) / targets.length }, toughness: row.toughness?.[1] ?? 0 }],
      } }];
    } });
    return steps;
  }

  function closeAttack(view: BattleView): Step[] {
    const active = field(view);
    if (!active) return [];
    const targets = options(view, 'enemy').map(({ id }) => id);
    const label = '境界最后一击';
    const remaining = clocks(view).length;
    return [
      ...(targets.length ? [{ kind: 'attack' as const, attack: { actor: owner, label, category: 'ultimate' as const,
        element: data.element, presentation: { pattern: 'aoe' as const }, hits: [{ targets,
          scaling: { stat: 'atk' as const, ratio: param(ultimate, 0) * Math.max(0, 1 - remaining * param(form, 2)) / targets.length },
          toughness: ultimate.toughness?.[1] ?? 0,
        }],
      } }] : []),
      { kind: 'compute', run(next) {
        const poem = poemEffects(next);
        return poem && remaining === 0 ? [resource(owner, scourge, poem.scourge, owner, { max: 7 }), ...seedClocks(next)] :
          [{ kind: 'removeModifier', id: active.id, reason: 'realmFinale' }];
      } },
    ];
  }

  function retaliation(view: BattleView): Step[] {
    const state = findModifier(view, owner, guard, owner);
    if (!state) return [];
    const row = skill(data, 'enhancedSkill');
    const targets = options(view, 'enemy').map(({ id }) => id);
    const ratio = 1 + (state.stacks ?? 0) * param(row, 4);
    const label = '防御反击';
    return [
      { kind: 'attack', attack: { actor: owner, label, category: 'skill', element: data.element,
        hits: [{ targets, scaling: { stat: 'atk', ratio: param(row, 0) * ratio }, toughness: row.toughness?.[1] ?? 0 },
          ...randomHits(param(row, 2), param(row, 3) * ratio, row.toughness?.[0] ?? 0, label)],
      } },
      { kind: 'removeModifier', id: state.id, reason: 'counterattackComplete' },
      ...view.modifiers.flatMap((mark): Effect[] => mark.key === guardMark && mark.source === owner ?
        [{ kind: 'removeModifier', id: mark.id, reason: 'counterattackComplete' }] : []),
    ];
  }

  const normal = skill(data, 'basic');
  return [{
    id: owner,
    activateUltimate(view, _actor, source) {
      const remaining = chargeNeeded - counter(view, owner, kindling);
      return !ready(view) && remaining > 0 ? gainPhainonKindling(view, data, remaining, source) : [];
    },
    inspection: (_profile, subject, view) => subject !== owner ? {} : { resources: [
      { id: kindling, name: '火种', holder: owner, value: counter(view, owner, kindling), max: chargeNeeded },
      { id: overflow, name: '溢出火种', holder: owner, value: counter(view, owner, overflow),
        ...(data.eidolon >= 6 ? {} : { max: param(talent, 2) }) },
      ...(ready(view) ? [
        { id: scourge, name: '毁伤', holder: owner, value: counter(view, owner, scourge), max: 7 },
        { id: countdownOrder, name: '境界剩余计时', holder: owner, value: clocks(view).length, max: param(ultimate, 3) },
      ] : []),
    ] },
    skills: [
      { ...basic({ ...data, skills: { ...data.skills, basic: { ...normal, name: '常态普攻' } } }), legal: view => !ready(view),
        abilityTargets: (_view, _actor, target) => ({ ability: String(normal.id), primary: target ? [target] : [] }) },
      blast('skill', 'skill', false),
      { id: 'ultimate', name: '展开境界', category: 'ultimate', holdUltimateReservation: true,
        legal: view => !view.modifiers.some(m => m.key === realm) && counter(view, owner, kindling) >= chargeNeeded,
        plan: enterRealm },
      blast('enhancedBasic', 'basic', true),
      { id: 'enhancedSkill', name: '防御架势', category: 'skill', legal: ready, plan: guardSkill },
      { id: 'enhancedSkill2', name: shatterLabel, category: 'skill', legal: view => ready(view) && counter(view, owner, scourge) > 0,
        plan: shatter },
      { id: counterattack, name: '防御反击', category: 'skill', insertOnly: true, legal: ready, plan: retaliation },
      { id: finale, name: '境界最后一击', category: 'ultimate', insertOnly: true, legal: ready, plan: closeAttack },
    ],
    afterDamage(detail, attack) {
      if (data.eidolon < 6 || detail.kind !== 'regular' || attack.actor !== owner || attack.label !== shatterLabel ||
        attack.damageKind === 'additional' || attack.trueDamage) return [];
      return [resource(owner, shatterDamage, detail.creditedDamage ?? detail.result.damage)];
    },
    afterAttack(view, attack) {
      if (!ready(view) || attack.actor !== owner || attack.damageKind === 'additional' || attack.damageKind === 'dot') return [];
      const actor = entity(view, owner);
      if (!actor || !isActive(actor)) return [];
      const effects: Step[] = [{ kind: 'heal', source: owner, target: owner, amount: actor.maxHp * param(form, 6) }];
      const poem = poemEffects(view);
      if (poem && options(view, 'enemy').length) effects.push({ kind: 'attack', attack: {
        actor: owner, label: '境界赠诗附加伤害', category: 'extra', element: 'fire', damageKind: 'additional',
        hits: randomHits(poem.hits, poem.multiplier, 0, '境界赠诗附加伤害'),
      } });
      if (data.eidolon < 6 || attack.label !== shatterLabel) return effects;
      const target = options(view, 'enemy').toSorted((a, b) => entity(view, b.id)!.hp - entity(view, a.id)!.hp)[0];
      const amount = counter(view, owner, shatterDamage) * rank(data, '140806', 0);
      if (target && amount > 0) effects.push({ kind: 'attack', attack: { actor: owner, label: '毁伤星魂追加伤害',
        category: 'skill', element: data.element, damageKind: 'additional', trueDamage: true,
        hits: [{ targets: [target.id], flat: amount }] } });
      return effects;
    },
    hit({ attack }, view) {
      return attack.actor === owner && attack.element === 'physical' && data.eidolon >= 2 && ready(view)
        ? { penetration: rank(data, '140802', 1) } : {};
    },
    breakDamage({ actor, element }, view) {
      return actor === owner && element === 'physical' && data.eidolon >= 2 && ready(view)
        ? { penetration: rank(data, '140802', 1) } : {};
    },
    listeners: () => [{ kind: 'skillTargetsResolved', run: (event, view) => useTrigger(event, view, 'target') },
      { kind: 'energyRecovery', run: (event, view) => useTrigger(event, view, 'recovery') },
      { kind: 'actionStarted', run(event, view) {
        const poem = poemEffects(view);
        const unit = entity(view, owner);
        if (!poem || !unit || !ready(view) || event.actor !== owner || event.context?.requestKind !== 'extraAction') return [];
        return [{ kind: 'loseHp', source: owner, target: owner, amount: unit.hp * poem.healthCost, floor: 1 }];
      } },
      { kind: 'actionCompleted', run(event, view) {
        const effects: Effect[] = view.modifiers.flatMap(marker => marker.holder === owner && marker.key === `${usedTrigger}/${event.action}`
          ? [{ kind: 'removeModifier', id: marker.id, reason: 'skillActionComplete' }] : []);
        const state = findModifier(view, owner, guard, owner);
        if (!state || !event.actor || entity(view, event.actor)?.definition.team !== 'enemy') return effects;
        effects.push({ kind: 'modifier', modifier: { ...state, stacks: (state.stacks ?? 0) + 1 } });
        const mark = findModifier(view, owner, guardMark, event.actor);
        if (!mark || view.requests.some(request => request.actor === event.actor && request.kind === 'extraAction' && request.stage === 'queued')) return effects;
        effects.push({ kind: 'removeModifier', id: mark.id, reason: 'enemyActionComplete' });
        if (!view.modifiers.some(m => m.key === guardMark && m.source === owner && m.id !== mark.id &&
          (entity(view, m.holder)?.hp ?? 0) > 0)) effects.push(...retaliationRequest(view));
        return effects;
      } },
      { kind: 'entitySpawned', run(event, view) {
        const active = field(view);
        const unit = event.target === undefined ? undefined : entity(view, event.target);
        if (!active || !unit) return [];
        const { id, team, profile } = unit.definition;
        if (team === 'enemy') return [realmWeakness(view, id, active.id)];
        return team === 'ally' && id !== owner && profile !== timer ? [{ kind: 'temporarilyDepart', entity: id, key: active.id }] : [];
      } },
      { kind: 'entityDied', run(event, view) {
        if (data.eidolon < 1 || !event.actor || !event.target || entity(view, event.actor)?.definition.team !== 'ally' ||
          entity(view, event.target)?.definition.team !== 'enemy') return [];
        return [resource(owner, killCount, 1)];
      }, steps(event, view) {
        return data.eidolon >= 1 && event.actor && event.target && entity(view, event.actor)?.definition.team === 'ally' &&
          entity(view, event.target)?.definition.team === 'enemy' ? clocks(view).map(unit => speedModifier(view, unit.definition.id)) : [];
      } },
      { kind: 'healed', run(event, view) {
        return event.target === owner && livingAlly(view, event.actor) ? allyBenefit(view) : [];
      } },
      { kind: 'modifierAdded', run(event, view) {
        if (event.target === owner && event.modifier?.key === realmPoem) {
          const poem = poemEffects(view);
          return poem ? gainPhainonKindling(view, data, poem.kindling, event.actor) : [];
        }
        return event.target === owner && isShieldGrant(event) && livingAlly(view, event.actor) ? allyBenefit(view) : [];
      } },
      { kind: 'modifierChanged', run(event, view) {
        return event.target === owner && isShieldGrant(event) && livingAlly(view, event.actor) ? allyBenefit(view) : [];
      } },
    ],
  }, {
    id: timer,
    naturalActionByRequest: true,
    skills: [],
    onNaturalStart(view, actor) {
      const order = counter(view, actor, countdownOrder);
      return [
        ...retaliationRequest(view),
        ...order === param(ultimate, 3) - 1 ? finalRequest(view) : requestAction(view),
        { kind: 'depart', entity: actor, reason: 'countdownResolved' },
      ];
    },
  }];

  function allyBenefit(view: BattleView): Effect[] {
    const key = 'phainon/heal-shield-cooldown';
    if (!activeTrace(data, pointB2) || findModifier(view, owner, key, owner)) return [];
    const clock = entity(view, owner)?.turns ?? 0;
    return [
      buff(view, owner, key, '治疗护盾增伤冷却', owner, [], { visible: false,
        lifetime: { entity: owner, turns: 1, firstTurn: view.active === owner ? clock : clock + 1 } }),
      buff(view, owner, 'phainon/heal-shield-damage', '治疗护盾增伤', owner,
        [{ stat: 'all_dmg', amount: trace(data, pointB2, 0) }], { lifetime: duration(view, owner, trace(data, pointB2, 1)) }),
    ];
  }
}

export const phainonDefinition: CharacterDefinition = {
  avatarId: 1408, form: 0, maxSupportedEidolon: 6,
  profiles, passive: startBonuses, openingRules: { initiates: true },
  entryParts: (choice, data) => choice.kind === 'technique' ? [
    { phase: 'enter', priority: -80, steps: techniqueResources(data) },
    { phase: 'enter', priority: -60, steps: [techniqueAttack(data)] },
  ] : undefined,
};
