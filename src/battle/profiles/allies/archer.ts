import { hasAttackCategory } from '../../attack-category.js';
import type { PlayerData } from '../../scene-types.js';
import type { BattleView, Effect, EntityProfile, Listener, Step } from '../../types.js';
import { activeTrace, buff, counter, duration, energyMax, entity, modifierId, options, param, pointLimitAura, rank, skill, trace } from '../queries.js';
import { attack, basic, grantEnergy } from '../skill-steps.js';

function resetCircuit(actor: string): Effect[] {
  return ['circuit-attacks', 'circuit-manual'].map(key => ({
    kind: 'counter', entity: actor, key, amount: 0, set: true,
  }));
}

function archerListeners(data: PlayerData): Listener[] {
  return [
    {
      kind: 'turnStarted', run: event => data.eidolon >= 6 && event.actor === data.id
        ? [{ kind: 'points', actor: data.id, amount: 1 }] : [],
    },
    {
      kind: 'pointsGained', run(event, view) {
        if (!activeTrace(data, '1015103') || !event.amount || view.points < trace(data, '1015103', 2)) return [];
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
        const struck = new Set(event.targets);
        const retarget: Step = { kind: 'compute', run: next => {
          const enemies = options(next, 'enemy');
          if (enemies.length === 0) return [];
          if (event.target && enemies.some(({ id }) => id === event.target)) return execute(event.target);
          const struckEnemies = enemies.filter(({ id }) => struck.has(id));
          return [{ kind: 'choose', label: '心眼（真）·目标', input: 'random',
            options: () => struckEnemies.length ? struckEnemies : enemies, select: execute }];
        } };
        return [
          { kind: 'counter', entity: data.id, key: 'pending-followups', amount: 1 },
          { kind: 'enqueue', request: { actor: data.id, kind: 'followUp', label: '心眼（真）', exclusive: true,
            onCancel: [{ kind: 'counter', entity: data.id, key: 'pending-followups', amount: -1, min: 0 }], steps: [
            { kind: 'counter', entity: data.id, key: 'pending-followups', amount: -1, min: 0 },
            retarget,
          ] } },
        ];
      },
    },
  ];
}

function fire(data: PlayerData, view: BattleView, target: string, copied: boolean): Step[] {
  const actor = data.id;
  const row = skill(data, 'skill');
  const used = counter(view, actor, 'circuit-attacks');
  const limit = param(row, 2) + (data.eidolon >= 6 ? rank(data, '101506', 0) : 0);
  const extra = Math.min(used, limit) * param(row, 1);
  const counterAfter = used + 1;
  return [
    attack(actor, row, 'skill', [target], { boosts: extra }),
    { kind: 'batch', effects: [
      { kind: 'counter', entity: actor, key: 'circuit-attacks', amount: 1 },
      ...(copied ? [] : [{ kind: 'counter' as const, entity: actor, key: 'circuit-manual', amount: 1 }]),
    ] },
    ...grantEnergy(actor, row),
    ...(data.eidolon >= 1 && counterAfter === rank(data, '101501', 0)
      ? [{ kind: 'points' as const, actor, amount: rank(data, '101501', 1) }]
      : []),
  ];
}

function shot(data: PlayerData, target: string): Step {
  return { kind: 'skillUse', use: {
    actor: data.id, skill: 'skill', category: 'skill', target, copyable: true,
    pay: () => [{ kind: 'points', actor: data.id, amount: -(skill(data, 'skill').cost ?? 0) }],
    execute: (view, use) => use.target ? fire(data, view, use.target, use.copied === true) : [],
  } };
}

function continuation(data: PlayerData): Step {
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
        shot(data, target), continuation(data),
      ],
    }];
  } };
}

export function archerProfile(data: PlayerData): EntityProfile {
  const standard = skill(data, 'skill');
  const ultimate = skill(data, 'ultimate');
  return { id: data.id, skills: [
    basic(data, [0.3, 0.35, 0.35]),
    { id: 'skill', name: standard.name ?? '伪•螺旋剑', category: 'skill', managesUses: true,
      legal: view => view.points >= (standard.cost ?? 0), targets: view => options(view, 'enemy'),
      plan: (_view, actor, target) => target ? [...resetCircuit(actor), shot(data, target), continuation(data)] : [],
    },
    { id: 'ultimate', name: ultimate.name ?? '无限剑制', category: 'ultimate',
      energyCost: energyMax(data), targets: view => options(view, 'enemy'), plan: (view, actor, target) => target ? [
        ...(data.eidolon >= 2 ? [quantumWeakness(data, view, target)] : []),
        attack(actor, ultimate, 'ultimate', [target], { split: [...Array<number>(14).fill(0.04), 0.44] }),
        { kind: 'counter', entity: actor, key: 'charge', amount: param(ultimate, 1), max: param(ultimate, 2) },
        ...grantEnergy(actor, ultimate),
      ] : [],
    },
  ], listeners: () => archerListeners(data), hit: ({ attack: move }) => {
    if (move.actor !== data.id) return {};
    return {
      ...(data.eidolon >= 4 && hasAttackCategory(move, 'ultimate') ? { boosts: rank(data, '101504', 0) } : {}),
      ...(data.eidolon >= 6 && hasAttackCategory(move, 'skill') ? { defenseIgnore: rank(data, '101506', 1) } : {}),
    };
  } };
}

function quantumWeakness(data: PlayerData, view: BattleView, holder: string): Effect {
  const source = data.id;
  const key = 'archer-quantum-weakness';
  return { kind: 'modifier', modifier: {
    id: modifierId(view, source, key, holder), key, name: '量子属性弱点', holder, source,
    implant: 'quantum', lifetime: duration(view, holder, rank(data, '101502', 1)),
    damageTaken: { element: 'quantum', resistanceReduction: rank(data, '101502', 0) },
    values: { debuff: 1 },
  } };
}

export function archerPassive(data: PlayerData): Step[] {
  return [
    ...(activeTrace(data, '1015101') ? [{ kind: 'compute' as const, run: (view: BattleView) => [{
      kind: 'batch' as const, effects: pointLimitAura(view, data.id, '投影魔术', trace(data, '1015101', 0)),
    }] }] : []),
    ...(activeTrace(data, '1015102') ? [{ kind: 'counter' as const, entity: data.id, key: 'charge',
      amount: trace(data, '1015102', 0), max: param(skill(data, 'ultimate'), 2) }] : []),
  ];
}

export function archerOpening(data: PlayerData): Step[] {
  const technique = skill(data, 'technique');
  return [
    { kind: 'compute', run: view => [
      attack(data.id, technique, 'technique', options(view, 'enemy').map(option => option.id)),
    ] },
    { kind: 'counter', entity: data.id, key: 'charge', amount: param(technique, 1),
      max: param(skill(data, 'ultimate'), 2) },
  ];
}
