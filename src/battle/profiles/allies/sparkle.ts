import type { PlayerData } from '../../scene-types.js';
import type { BattleView, Effect, EntityProfile, Listener, Step } from '../../types.js';
import { meritUse } from './cerydra.js';
import { basic, buff, cone, counter, duration, entity, findModifier, grantEnergy, living, modifierId, options, param, pointLimitAura, priest, set, skill, trace } from './shared.js';

function attackAura(data: PlayerData, view: BattleView, target: string): Effect {
  return buff(view, data.id, 'nocturne', '夜想曲', target,
    [{ stat: 'atk', operation: 'whiteRatio', amount: trace(data, '11306103', 0) }],
    { parent: modifierId(view, data.id, 'point-limit', data.id) });
}

export function sparkleOpening(data: PlayerData): Step[] {
  const technique = skill(data, 'technique');
  return [
    { kind: 'compute', run: view => [{ kind: 'batch', effects: [
      ...pointLimitAura(view, data.id, '叙述性诡计', param(skill(data, 'talent'), 2)),
      ...living(view, 'ally').map(ally => attackAura(data, view, ally.definition.id)),
    ] }] },
    { kind: 'points', actor: data.id, amount: param(technique, 0) },
    { kind: 'energy', entity: data.id, amount: param(technique, 1) },
    { kind: 'compute', run: view => view.stat(data.id, 'spd') >= set(data, 308, 2, 1)
      ? [{ kind: 'advanceBatch', targets: [{ entity: data.id, ratio: set(data, 308, 2, 2) }] }]
      : [] },
  ];
}

function listeners(data: PlayerData): Listener[] {
  const talent = skill(data, 'talent');
  return [
    {
      kind: 'pointsSpent', run(event, view) {
        if (!event.actor || !event.amount || entity(view, event.actor)?.definition.team !== 'ally') return [];
        const spent = Math.abs(event.amount);
        const prior = findModifier(view, data.id, 'illusion', data.id)?.stacks ?? 0;
        const stacks = Math.min(prior + spent, param(talent, 3));
        const effects: Effect[] = [
          buff(view, data.id, 'illusion', '幻相', data.id, [], {
            stacks, lifetime: duration(view, data.id, param(talent, 0)),
          }),
          { kind: 'counter', entity: event.actor, key: 'turn-spent', amount: spent },
        ];
        if (counter(view, event.actor, 'turn-spent') + spent >= trace(data, '11306102', 0)) {
          effects.push({ kind: 'counter', entity: data.id, key: 'free-skill', amount: 1, set: true });
        }
        if (findModifier(view, data.id, 'dreamfish', event.actor)) {
          effects.push({ kind: 'energy', entity: data.id, amount: trace(data, '11306101', 1) });
        }
        return effects;
      },
    },
    {
      kind: 'turnEnded', run(event, view) {
        if (!event.actor) return [];
        const actor = entity(view, event.actor);
        if (!actor || actor.definition.team !== 'ally' || actor.definition.summoner) return [];
        const stock = Math.min(counter(view, data.id, 'stored-points'), view.pointLimit - view.points);
        const reset: Effect = { kind: 'counter', entity: event.actor, key: 'turn-spent', amount: 0, set: true };
        return stock > 0 ? [
          reset,
          { kind: 'counter', entity: data.id, key: 'stored-points', amount: -stock, min: 0 },
          { kind: 'points', actor: data.id, amount: stock },
        ] : [reset];
      },
    },
    {
      kind: 'entitySpawned', run(event, view) {
        const target = event.target ?? event.actor;
        return target && findModifier(view, data.id, 'point-limit', data.id) &&
          entity(view, target)?.definition.team === 'ally' ? [attackAura(data, view, target)] : [];
      },
    },
  ];
}

export function sparkleProfile(data: PlayerData, cerydra: PlayerData): EntityProfile {
  const standard = skill(data, 'skill');
  const ultimate = skill(data, 'ultimate');
  const talent = skill(data, 'talent');
  const vulnerability = (view: BattleView, actor: string): number => {
    const illusion = findModifier(view, data.id, 'illusion', data.id)?.stacks ?? 0;
    const cipher = findModifier(view, data.id, 'cipher', actor) ? param(ultimate, 2) : 0;
    return illusion * (param(talent, 1) + cipher);
  };
  const affects = (view: BattleView, actor: string, target: string): boolean =>
    entity(view, actor)?.definition.team === 'ally' && entity(view, target)?.definition.team === 'enemy';
  const dreamfishPenetration = (view: BattleView, actor: string): number =>
    findModifier(view, data.id, 'dreamfish', actor) ? trace(data, '11306103', 1) : 0;
  return {
    id: data.id, listeners: () => listeners(data), skills: [
      basic(data, undefined, 'atk', trace(data, '11306101', 0), (view, actor) => meritUse(view, cerydra, actor)),
      {
        id: 'skill', name: standard.name ?? '梦游鱼', category: 'skill',
        legal: view => view.points >= (standard.cost ?? 0) || counter(view, data.id, 'free-skill') > 0,
        targets: view => options(view, 'ally').filter(option => !entity(view, option.id)?.definition.summoner),
        plan: (view, actor, target) => target ? [
          counter(view, actor, 'free-skill') > 0
            ? { kind: 'counter', entity: actor, key: 'free-skill', amount: 0, set: true }
            : { kind: 'points', actor, amount: -(standard.cost ?? 0) },
          { kind: 'compute', run: next => {
            const amount = param(standard, 0) * next.stat(actor, 'crit_dmg') + param(standard, 1);
            return [
              buff(next, actor, 'dreamfish', '梦游鱼', target, [
                { stat: 'crit_dmg', amount, converted: true },
              ], { lifetime: duration(next, target, param(standard, 2)), values: { critDamage: amount } }),
              priest(next, data, target),
              ...(actor !== target ? [{ kind: 'advanceBatch' as const, targets: [{ entity: target, ratio: param(standard, 3) }] }] : []),
              ...grantEnergy(actor, standard),
            ];
          } },
        ] : [],
      },
      {
        id: 'ultimate', name: ultimate.name ?? '一人千役', category: 'ultimate', energyCost: data.energyMax,
        plan: (view, actor) => {
          const gain = param(ultimate, 1);
          const overflow = Math.max(0, gain - (view.pointLimit - view.points));
          return [
            { kind: 'points', actor, amount: gain },
            { kind: 'counter', entity: actor, key: 'stored-points', amount: overflow, max: param(ultimate, 4) },
            ...living(view, 'ally').map(ally => buff(view, actor, 'cipher', '谜诡', ally.definition.id, [],
              { lifetime: duration(view, ally.definition.id, param(ultimate, 3)) })),
            { kind: 'advanceBatch', targets: living(view, 'ally').filter(ally => ally.definition.natural !== false)
              .map(ally => ({ entity: ally.definition.id, ratio: cone(data, 0) })) },
            ...grantEnergy(actor, ultimate),
          ];
        },
      },
    ],
    hit: ({ attack, target }, view) => {
      if (!affects(view, attack.actor, target)) return {};
      return {
        vulnerabilities: vulnerability(view, attack.actor),
        penetration: dreamfishPenetration(view, attack.actor),
      };
    },
    breakDamage: ({ actor, target, kind }, view) => affects(view, actor, target) ? {
      vulnerabilities: vulnerability(view, actor),
      ...(kind === 'direct' ? { penetration: dreamfishPenetration(view, actor) } : {}),
    } : {},
  };
}
