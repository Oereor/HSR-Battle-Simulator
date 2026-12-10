import type { PlayerData } from '../../scene-types.js';
import type { BattleView, Effect, EntityProfile, Listener, Step } from '../../types.js';
import { finishRaid, meritUse } from './cerydra.js';
import { attack, basic, buff, chooseLivingEnemy, cone, counter, duration, entity, findModifier, grantEnergy, options, param, rank, set, skill, trace } from './shared.js';

function resetCircuit(actor: string): Effect[] {
  return ['circuit-attacks', 'circuit-manual'].map(key => ({
    kind: 'counter', entity: actor, key, amount: 0, set: true,
  }));
}

function archerListeners(data: PlayerData): Listener[] {
  return [
    {
      kind: 'pointsGained', run(event, view) {
        if (!event.amount || view.points < trace(data, '1015103', 2)) return [];
        return [buff(view, data.id, 'guardian', '守护者', data.id, [
          { stat: 'crit_dmg', amount: trace(data, '1015103', 0) },
        ], { lifetime: duration(view, data.id, trace(data, '1015103', 1)) })];
      },
    },
    {
      kind: 'attackEnded', run(event, view) {
        const attacker = event.actor ? entity(view, event.actor) : undefined;
        if (!attacker || attacker.definition.team !== 'ally' || event.actor === data.id ||
            counter(view, data.id, 'charge') <= counter(view, data.id, 'pending-followups') ||
            options(view, 'enemy').length === 0) return [];
        const row = skill(data, 'talent');
        const execute = (target: string): Step[] => [
          { kind: 'counter', entity: data.id, key: 'charge', amount: -1, min: 0 },
          attack(data.id, row, 'followUp', [target]),
          { kind: 'points', actor: data.id, amount: 1 },
          ...grantEnergy(data.id, row),
        ];
        const retarget: Step = event.target
          ? chooseLivingEnemy(event.target, '心眼（真）·备用目标', execute)
          : { kind: 'choose', label: '心眼（真）·目标', input: 'random',
            options: next => options(next, 'enemy'), select: execute };
        return [
          { kind: 'counter', entity: data.id, key: 'pending-followups', amount: 1 },
          { kind: 'enqueue', request: { actor: data.id, kind: 'followUp', label: '心眼（真）', exclusive: true,
            onCancel: [{ kind: 'counter', entity: data.id, key: 'pending-followups', amount: -1, min: 0 }], steps: [
            { kind: 'counter', entity: data.id, key: 'pending-followups', amount: -1, min: 0 },
            { kind: 'compute', run: next => options(next, 'enemy').length > 0 ? [retarget] : [] },
          ] } },
        ];
      },
    },
  ];
}

function fire(data: PlayerData, cerydra: PlayerData, view: BattleView, target: string, copied: boolean): Step[] {
  const actor = data.id;
  const row = skill(data, 'skill');
  const used = counter(view, actor, 'circuit-attacks');
  const extra = Math.min(used, param(row, 2)) * param(row, 1);
  const points = row.cost ?? 0;
  const counterAfter = used + 1;
  const weaponStacks = Math.min((findModifier(view, actor, 'ideal-skill', actor)?.stacks ?? 0) + 1, cone(data, 4));
  return [
    ...(copied ? [] : [
      { kind: 'points' as const, actor, amount: -points },
      ...meritUse(view, cerydra, actor),
    ]),
    attack(actor, row, 'skill', [target], { boosts: extra }),
    { kind: 'batch', effects: [
      { kind: 'counter', entity: actor, key: 'circuit-attacks', amount: 1 },
      ...(copied ? [] : [{ kind: 'counter' as const, entity: actor, key: 'circuit-manual', amount: 1 }]),
      buff(view, actor, 'ideal-skill', '理想燃烧的地狱·战技', actor,
        [{ stat: 'atk', amount: weaponStacks * cone(data, 3), operation: 'whiteRatio' }], { stacks: weaponStacks }),
    ] },
    ...grantEnergy(actor, row),
    ...(data.eidolon >= 1 && counterAfter === rank(data, '101501', 0)
      ? [{ kind: 'points' as const, actor, amount: rank(data, '101501', 1) }]
      : []),
  ];
}

function shot(data: PlayerData, cerydra: PlayerData, target: string): Step {
  return { kind: 'compute', run: view => {
    const actor = data.id;
    const peerage = findModifier(view, cerydra.id, 'peerage', actor);
    if (!peerage || !(entity(view, cerydra.id)?.hp) || counter(view, cerydra.id, 'raid') > 0) {
      return fire(data, cerydra, view, target, false);
    }
    return [{ kind: 'call', label: '奇袭', exclusive: true, steps: [
      { kind: 'counter', entity: cerydra.id, key: 'raid', amount: 1, set: true },
      { kind: 'call', label: '奇袭·复制战技', steps: fire(data, cerydra, view, target, true) },
      chooseLivingEnemy(target, '奇袭·原战技备用目标', (selected, next) => fire(data, cerydra, next, selected, false)),
      { kind: 'compute', run: next => finishRaid(next, cerydra, actor) },
    ] }];
  } };
}

function continuation(data: PlayerData, cerydra: PlayerData): Step {
  return { kind: 'compute', run: view => {
    const row = skill(data, 'skill');
    if (counter(view, data.id, 'circuit-manual') >= param(row, 4)) return resetCircuit(data.id);
    return [{
      kind: 'choose', label: '回路连接·继续或结束', input: 'player', ultimateWindow: 'interrupt',
      options: next => {
        if (!(entity(next, data.id)?.hp) || next.modifiers.some(mod => mod.holder === data.id && mod.blocksAction)) return [];
        const targets = options(next, 'enemy');
        if (targets.length === 0) return [];
        const end = { id: 'end', label: '结束连发' };
        return next.points < (row.cost ?? 0) ? [end] : [...targets, end];
      },
      onEmpty: () => resetCircuit(data.id),
      select: target => target === 'end' ? resetCircuit(data.id) : [
        shot(data, cerydra, target), continuation(data, cerydra),
      ],
    }];
  } };
}

export function archerProfile(data: PlayerData, cerydra: PlayerData): EntityProfile {
  const standard = skill(data, 'skill');
  const ultimate = skill(data, 'ultimate');
  const geniusDefenseIgnore = (view: BattleView, target: string): number =>
    set(data, 108, 4, 0) + (entity(view, target)?.definition.weaknesses?.includes('quantum') ? set(data, 108, 4, 1) : 0);
  return { id: data.id, skills: [
    basic(data, [0.3, 0.35, 0.35], 'atk', 0, (view, actor) => meritUse(view, cerydra, actor)),
    { id: 'skill', name: standard.name ?? '伪•螺旋剑', category: 'skill',
      legal: view => view.points >= (standard.cost ?? 0), targets: view => options(view, 'enemy'),
      plan: (_view, actor, target) => target ? [...resetCircuit(actor), shot(data, cerydra, target),
        continuation(data, cerydra)] : [],
    },
    { id: 'ultimate', name: ultimate.name ?? '无限剑制', category: 'ultimate',
      energyCost: data.energyMax, targets: view => options(view, 'enemy'), plan: (_view, actor, target) => target ? [
        attack(actor, ultimate, 'ultimate', [target], { split: [...Array<number>(14).fill(0.04), 0.44] }),
        { kind: 'counter', entity: actor, key: 'charge', amount: param(ultimate, 1), max: param(ultimate, 2) },
        ...grantEnergy(actor, ultimate),
      ] : [],
    },
  ], listeners: () => archerListeners(data), hit: ({ attack: move, target }, view) => {
    if (move.actor !== data.id) return {};
    const bonus = (move.category === 'basic' || move.category === 'skill') &&
      view.stat(data.id, 'crit_rate') >= set(data, 309, 2, 1) ? set(data, 309, 2, 2) : 0;
    return { boosts: bonus, defenseIgnore: geniusDefenseIgnore(view, target) };
  }, breakDamage: ({ actor, target, kind }, view) => actor === data.id && kind === 'direct'
    ? { defenseIgnore: geniusDefenseIgnore(view, target) }
    : {} };
}

export function archerOpening(data: PlayerData): Step[] {
  const technique = skill(data, 'technique');
  return [
    { kind: 'counter', entity: data.id, key: 'charge', amount: trace(data, '1015102', 0),
      max: param(skill(data, 'ultimate'), 2) },
    { kind: 'compute', run: view => [
      ...(view.pointLimit >= cone(data, 1) ? [buff(view, data.id, 'ideal-opening', '理想燃烧的地狱·入场', data.id,
        [{ stat: 'atk', amount: cone(data, 2), operation: 'whiteRatio' }])] : []),
      attack(data.id, technique, 'technique', options(view, 'enemy').map(option => option.id)),
    ] },
    { kind: 'counter', entity: data.id, key: 'charge', amount: param(technique, 1),
      max: param(skill(data, 'ultimate'), 2) },
  ];
}
