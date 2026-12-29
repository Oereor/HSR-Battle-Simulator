import { hasAttackCategory } from '../../attack-category.js';
import type { PlayerData } from '../../scene-types.js';
import type { BattleView, Effect, EntityProfile, Listener, Step } from '../../types.js';
import { energyGain } from '../../energy.js';
import { activeTrace, buff, cleanDebuffs, counter, duration, energyMax, entity, findModifier, living, modifierId, options, param, rank, skill, trace } from '../queries.js';
import { attack, basic, grantEnergy } from '../skill-steps.js';
import { meritPoem, poemValues } from './poems.js';

export function meritTarget(view: BattleView, source: string): string | undefined {
  const target = view.modifiers.find(entry => entry.source === source && entry.key === 'military-merit')?.holder;
  return target && (entity(view, target)?.hp ?? 0) > 0 ? target : undefined;
}

function poemMerit(view: BattleView, cerydra: PlayerData, target: string, parent: string): Effect[] {
  const poem = poemValues(view, cerydra.id, meritPoem);
  return poem ? [buff(view, cerydra.id, `${meritPoem}/recipient`, '军功·暴击伤害提高', target,
    [{ stat: 'crit_dmg', amount: poem.critDamage }], { parent })] : [];
}

function merit(view: BattleView, cerydra: PlayerData, target: string): Effect[] {
  const key = 'military-merit';
  const id = modifierId(view, cerydra.id, key, target);
  const ratio = param(skill(cerydra, 'talent'), 1);
  const base = buff(view, cerydra.id, key, '军功', target, cerydra.eidolon >= 2
    ? [{ stat: 'all_dmg', amount: rank(cerydra, '141202', 0) }] : [], {
    listeners: [{ kind: 'entityDied', run: event =>
      event.target === cerydra.id ? [{ kind: 'removeModifier', id, reason: 'sourceDied' }] : [] }],
    live: [{
      id: `${id}/atk`, source: { instanceId: id, entity: cerydra.id, effectId: key },
      target: { entity: target, stat: 'atk' }, stage: 'conversion',
      reads: [{ entity: cerydra.id, stat: 'atk', view: 'convertible' }],
      evaluate: values => (values[0] ?? 0) * ratio,
    }],
  });
  const effects = [base, ...poemMerit(view, cerydra, target, id)];
  if (cerydra.eidolon < 2 || target === cerydra.id) return effects;
  return [...effects, buff(view, cerydra.id, `military-merit/self-damage/${target}`, '军功·伤害提高', cerydra.id,
    [{ stat: 'all_dmg', amount: rank(cerydra, '141202', 1) }], { parent: id })];
}

function charge(cerydra: PlayerData, amount: number): Effect {
  return { kind: 'counter', entity: cerydra.id, key: 'military-charge', amount, min: 0,
    max: param(skill(cerydra, 'skill'), 2) };
}

function title(view: BattleView, cerydra: PlayerData, target: string): Effect {
  const parent = modifierId(view, cerydra.id, 'military-merit', target);
  return buff(view, cerydra.id, 'peerage', '爵位', target, [], { parent });
}


function promotion(view: BattleView, cerydra: PlayerData): Effect[] {
  const target = meritTarget(view, cerydra.id);
  if (!target || findModifier(view, cerydra.id, 'peerage', target) ||
      counter(view, cerydra.id, 'military-charge') < param(skill(cerydra, 'skill'), 3)) return [];
  return [title(view, cerydra, target), ...cleanDebuffs(view, target, 'control', view.modifiers.length)];
}

function promote(cerydra: PlayerData): Step {
  return { kind: 'compute', run: view => promotion(view, cerydra) };
}

function ensureMerit(cerydra: PlayerData): Step {
  return { kind: 'compute', run: view => {
    if (view.modifiers.some(item => item.key === 'military-merit' && item.source === cerydra.id)) return [];
    const allies = living(view, 'ally').filter(({ definition }) => !definition.summoner);
    const first = allies.find(({ definition }) => definition.slot === 1);
    if (first) return merit(view, cerydra, first.definition.id);
    if (allies.length === 0) return [];
    return [{ kind: 'choose', input: 'random', label: '军功·备用目标',
      options: () => allies.map(({ definition }) => ({ id: definition.id, label: definition.name })),
      select: (target, next) => merit(next, cerydra, target),
    }];
  } };
}

function finishRaid(view: BattleView, cerydra: PlayerData, target: string): Step[] {
  const militaryTitle = findModifier(view, cerydra.id, 'peerage', target);
  if (!militaryTitle) return [];
  const restored = poemValues(view, cerydra.id, meritPoem)?.raidCharge ?? 0;
  return [
    { kind: 'batch', effects: [
      charge(cerydra, restored - param(skill(cerydra, 'skill'), 3)),
      { kind: 'removeModifier', id: militaryTitle.id, reason: '奇袭完成' },
      { kind: 'counter', entity: cerydra.id, key: 'raid', amount: 0, set: true },
    ] },
    promote(cerydra),
  ];
}

function meritUse(view: BattleView, cerydra: PlayerData, actor: string, copied = false): Effect[] {
  if (meritTarget(view, cerydra.id) !== actor || !(entity(view, cerydra.id)?.hp)) return [];
  return [
    ...(!copied && counter(view, cerydra.id, 'raid') === 0 ? [charge(cerydra, param(skill(cerydra, 'talent'), 0))] : []),
    ...(activeTrace(cerydra, '1412103') ? [
      { kind: 'energy' as const, entity: cerydra.id, amount: trace(cerydra, '1412103', 0) },
    ] : []),
  ];
}

export function train(view: BattleView, cerydra: PlayerData, target: string, paid = false): Step[] {
  const row = skill(cerydra, 'skill');
  const prior = meritTarget(view, cerydra.id);
  const previous = view.modifiers.find(item => item.key === 'military-merit' && item.source === cerydra.id);
  const speed = trace(cerydra, '1412103', 1);
  const turns = trace(cerydra, '1412103', 2);
  return [
    ...(paid ? [{ kind: 'points' as const, actor: cerydra.id, amount: -paramCost(row.cost) }] : []),
    { kind: 'batch', effects: [
      ...(previous && prior !== target ? [
        { kind: 'removeModifier' as const, id: previous.id, reason: '军功转移' },
        { kind: 'counter' as const, entity: cerydra.id, key: 'military-charge', amount: 0, set: true },
      ] : []),
      ...merit(view, cerydra, target),
      ...(activeTrace(cerydra, '1412103') ? [...new Set([cerydra.id, target])].map(holder =>
        buff(view, cerydra.id, 'conqueror', '征服者', holder,
          [{ stat: 'spd', amount: speed }], { lifetime: duration(view, holder, turns) })) : []),
      charge(cerydra, param(row, 1)),
    ] },
    ...(cerydra.eidolon >= 1 ? [{ kind: 'compute' as const, run: (next: BattleView) => energyGain(next, {
      origin: 'skill', source: cerydra.id, affected: target, amount: rank(cerydra, '141201', 2), scaling: 'fixed',
      // The native effect is tagged. Publish the new fact for the Phase 6.4 special resource consumer.
      ...(entity(next, target)?.definition.avatarId === 1408 ? {
        recovery: { effectSource: '141201', tag: 'skillRecovery' as const },
      } : {}),
    }) }] : []),
    ...grantEnergy(cerydra.id, row),
    promote(cerydra),
  ];
}

function paramCost(value: number | undefined): number {
  if (!(value && value > 0)) throw new Error('Missing Cerydra skill point cost');
  return value;
}

function listeners(cerydra: PlayerData): readonly Listener[] {
  const unit = cerydra.id;
  const talent = skill(cerydra, 'talent');
  const bonus = param(talent, 2) + (cerydra.eidolon >= 6 ? rank(cerydra, '141206', 1) : 0);
  return [
    ...(['modifierAdded', 'modifierChanged'] as const).map(kind => ({ kind, run(event, view) {
      if (event.modifier?.key !== meritPoem || event.target !== unit) return [];
      const target = meritTarget(view, unit);
      const parent = target && findModifier(view, unit, 'military-merit', target);
      return target && parent ? poemMerit(view, cerydra, target, parent.id) : [];
    } } satisfies Listener)),
    {
      kind: 'attackEnded', priority: 10, run(event, view) {
        if (!event.attack || !event.actor || event.actor !== meritTarget(view, unit)) return [];
        const promoted = promotion(view, cerydra);
        if (counter(view, unit, 'pursued') >= param(talent, 3)) return promoted;
        const targets = [...new Set(event.targets ?? (event.target ? [event.target] : []))];
        const resolve: Step = { kind: 'compute', run(next) {
          const valid = targets.filter(target => (entity(next, target)?.hp ?? 0) > 0);
          const damage = (target: string): Step[] => [
            { kind: 'counter', entity: unit, key: 'pursued', amount: 1, max: param(talent, 3) },
            { kind: 'attack', attack: { actor: unit, label: '军功·附加伤害',
              category: 'extra', element: 'wind', damageKind: 'additional', hits: [{
                targets: [target], scaling: { stat: 'atk', ratio: bonus },
              }] } },
          ];
          if (valid.length < 2) return valid[0] ? damage(valid[0]) : [];
          return [{ kind: 'choose', input: 'random', label: '军功附加伤害目标',
            options: state => options(state, 'enemy').filter(option => valid.includes(option.id)), select: damage }];
        } };
        return [...promoted, { kind: 'enqueue', request: {
          actor: unit, kind: 'ability', label: '军功·附加伤害', phase: { afterAttack: event.attack },
          actorPolicy: 'living', steps: [resolve],
        } }];
      },
    },
    {
      kind: 'skillStarted', run(event, view) {
        if (!activeTrace(cerydra, '1412102') || event.category !== 'ultimate' || event.actor !== meritTarget(view, unit) ||
            counter(view, unit, 'seer') !== 0 || counter(view, unit, 'military-charge') >= param(skill(cerydra, 'skill'), 2)) return [];
        return [charge(cerydra, trace(cerydra, '1412102', 0)),
          { kind: 'counter', entity: unit, key: 'seer', amount: 1, set: true }];
      },
    },
  ];
}

export function cerydraPassive(data: PlayerData): Step {
  return { kind: 'compute', run: view => {
    const [source, key] = [data.id, 'advent'];
    const id = modifierId(view, source, key, source);
    const threshold = trace(data, '1412101', 0);
    const interval = trace(data, '1412101', 1);
    const gain = trace(data, '1412101', 2);
    const maximum = trace(data, '1412101', 3);
    return [
      ...(activeTrace(data, '1412101') ? [buff(view, source, key, '来者', source, [], { live: [{
        id: `${id}/crit-dmg`, source: { entity: source, effectId: key, instanceId: id },
        target: { entity: source, stat: 'crit_dmg' }, stage: 'conversion',
        reads: [{ entity: source, stat: 'atk', view: 'convertible' }],
        evaluate: ([attack = threshold]) => Math.min(maximum, Math.floor(Math.max(0, attack - threshold) / interval) * gain),
      }] })] : []),
      ...(activeTrace(data, '1412102') ? [buff(view, source, 'seer', '见者', source,
        [{ stat: 'crit_rate', amount: 1 }])] : []),
    ];
  } };
}

export function cerydraOpening(data: PlayerData, target: string): Step {
  return { kind: 'skillUse', use: {
    actor: data.id, skill: 'skill', category: 'skill', target,
    execute: (view, use) => use.target ? train(view, data, use.target) : [],
  } };
}

export function cerydraProfile(cerydra: PlayerData): EntityProfile {
  const standard = skill(cerydra, 'skill');
  const ultimate = skill(cerydra, 'ultimate');
  const adjustments = (view: BattleView, actor: string, isSkill: boolean) => {
    const holder = meritTarget(view, cerydra.id);
    const hasMerit = holder === actor;
    const titled = hasMerit && !!findModifier(view, cerydra.id, 'peerage', actor);
    return {
      defenseIgnore: cerydra.eidolon >= 1 && hasMerit
        ? rank(cerydra, '141201', 0) + (titled && isSkill ? rank(cerydra, '141201', 1) : 0) : 0,
      penetration: (titled ? param(standard, 4) : 0) +
        (cerydra.eidolon >= 6 && holder && (hasMerit || actor === cerydra.id) ? rank(cerydra, '141206', 0) : 0),
      critDamage: titled && isSkill ? param(standard, 0) : 0,
    };
  };
  return { id: cerydra.id, skills: [
    basic(cerydra),
    { id: 'skill', name: standard.name ?? '升变，士皆可帅', category: 'skill',
      legal: view => view.points >= paramCost(standard.cost),
      targets: view => options(view, 'ally').filter(option => !entity(view, option.id)?.definition.summoner),
      pay: (_view, actor) => [{ kind: 'points', actor, amount: -paramCost(standard.cost) }],
      plan: (view, _actor, target) => target ? train(view, cerydra, target) : [],
    },
    { id: 'ultimate', name: ultimate.name ?? '世事如棋，四步堪杀', category: 'ultimate', energyCost: energyMax(cerydra),
      plan: (view, actor) => [
        { kind: 'counter', entity: actor, key: 'pursued', amount: 0, set: true },
        ensureMerit(cerydra),
        charge(cerydra, param(ultimate, 1)),
        promote(cerydra),
        attack(actor, ultimate, 'ultimate', options(view, 'enemy').map(option => option.id),
          { aoe: true, ratio: param(ultimate, 0) + (cerydra.eidolon >= 4 ? rank(cerydra, '141204', 0) : 0) }),
        ...grantEnergy(actor, ultimate),
      ],
    },
  ], listeners: () => listeners(cerydra), skillUse: [{
    id: 'cerydra/military-merit',
    before(view, use) {
      const type = use.gameplayType ?? use.category;
      return type === 'basic' || type === 'skill' ? meritUse(view, cerydra, use.actor, use.copied) : [];
    },
    copy(view, use) {
      if ((use.gameplayType ?? use.category) !== 'skill' || counter(view, cerydra.id, 'raid') > 0 ||
          !findModifier(view, cerydra.id, 'peerage', use.actor)) return undefined;
      return {
        label: '奇袭', begin: [{ kind: 'counter', entity: cerydra.id, key: 'raid', amount: 1, set: true }],
        finish: next => finishRaid(next, cerydra, use.actor),
      };
    },
  }], hit: ({ attack: move }, view) => adjustments(view, move.actor, hasAttackCategory(move, 'skill')),
  breakDamage: ({ actor }, view) => {
    if (cerydra.eidolon < 1) return {};
    const { defenseIgnore, penetration } = adjustments(view, actor, false);
    return { defenseIgnore, penetration: cerydra.eidolon >= 6 ? penetration : 0 };
  } };
}
