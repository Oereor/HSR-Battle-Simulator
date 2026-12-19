import type { PlayerData } from '../../scene-types.js';
import type { BattleView, BreakDamageHookContext, Effect, EntityProfile, Listener, Step } from '../../types.js';
import { activeTrace, buff, counter, duration, energyMax, entity, findModifier, living, modifierId, options, param, pointLimitAura, skill, trace } from '../queries.js';
import { basic, grantEnergy } from '../skill-steps.js';

function attackAura(data: PlayerData, view: BattleView, target: string): Effect {
  return buff(view, data.id, 'nocturne', '夜想曲', target,
    [{ stat: 'atk', operation: 'whiteRatio', amount: trace(data, '11306103', 0) }],
    { parent: modifierId(view, data.id, 'point-limit', data.id) });
}

export function sparklePassive(data: PlayerData): Step[] {
  return [
    { kind: 'compute', run: view => [{ kind: 'batch', effects: [
      ...pointLimitAura(view, data.id, '叙述性诡计', param(skill(data, 'talent'), 2)),
      ...(activeTrace(data, '11306103') ? living(view, 'ally').map(ally => attackAura(data, view, ally.definition.id)) : []),
    ] }] },
  ];
}

export function sparkleOpening(data: PlayerData): Step[] {
  const technique = skill(data, 'technique');
  return [
    { kind: 'points', actor: data.id, amount: param(technique, 0) },
    { kind: 'energy', entity: data.id, amount: param(technique, 1) },
  ];
}

function listeners(data: PlayerData): Listener[] {
  const talent = skill(data, 'talent');
  // Halo.SubModifierList includes unselectable enemies. Only a new recipient
  // gets a debuff event. Stack and duration changes belong to the parent.
  const recipients = (view: BattleView, beforeSkillUse = false): Effect[] => {
    const aura = findModifier(view, data.id, 'illusion', data.id);
    if (!aura) return [];
    return living(view, 'enemy')
      .filter(({ definition }) => !findModifier(view, data.id, 'illusion/recipient', definition.id))
      .map(({ definition }) => buff(view, data.id, 'illusion/recipient', '易伤', definition.id, [], {
        parent: aura.id, dispellable: false,
        values: { debuff: 1, ...(beforeSkillUse ? { beforeSkillUse: 1 } : {}) },
      }));
  };
  return [
    {
      kind: 'modifierAdded', run(event, view) {
        const aura = event.modifier;
        // BP payment precedes CallBackBefore_OnListenBeforeSkillUse.
        return aura?.source === data.id && aura.key === 'illusion' ? recipients(view, true) : [];
      },
    },
    { kind: 'phaseStarted', run: (_, view) => recipients(view) },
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
          ...(activeTrace(data, '11306102') ? [{ kind: 'counter' as const, entity: event.actor, key: 'turn-spent', amount: spent }] : []),
        ];
        if (activeTrace(data, '11306102') && counter(view, event.actor, 'turn-spent') + spent >= trace(data, '11306102', 0)) {
          effects.push({ kind: 'counter', entity: data.id, key: 'free-skill', amount: 1, set: true });
        }
        if (activeTrace(data, '11306101') && findModifier(view, data.id, 'dreamfish', event.actor)) {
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
        const reset: Effect[] = activeTrace(data, '11306102')
          ? [{ kind: 'counter', entity: event.actor, key: 'turn-spent', amount: 0, set: true }] : [];
        return stock > 0 ? [
          ...reset,
          { kind: 'counter', entity: data.id, key: 'stored-points', amount: -stock, min: 0 },
          { kind: 'points', actor: data.id, amount: stock },
        ] : reset;
      },
    },
    {
      kind: 'entitySpawned', run(event, view) {
        const target = event.target ?? event.actor;
        if (target && entity(view, target)?.definition.team === 'enemy') return recipients(view);
        return target && activeTrace(data, '11306103') && findModifier(view, data.id, 'point-limit', data.id) &&
          !entity(view, target)?.definition.battleEvent && entity(view, target)?.definition.team === 'ally' ? [attackAura(data, view, target)] : [];
      },
    },
  ];
}

export function sparkleProfile(data: PlayerData): EntityProfile {
  const standard = skill(data, 'skill');
  const ultimate = skill(data, 'ultimate');
  const talent = skill(data, 'talent');
  const vulnerability = (view: BattleView) => {
    const aura = findModifier(view, data.id, 'illusion', data.id);
    const stacks = aura?.stacks ?? 0;
    return { aura, base: stacks * param(talent, 1), cipherBonus: stacks * param(ultimate, 2) };
  };
  const vulnerabilityAgainst = (view: BattleView, actor: string, target: string, snapshot?: BreakDamageHookContext['attackerModifiers']): number => {
    if (!findModifier(view, data.id, 'illusion/recipient', target)) return 0;
    const { base, cipherBonus } = vulnerability(view);
    if (entity(view, actor)?.definition.team !== 'ally') return base;
    const hasCipher = snapshot?.some(({ key, source }) => key === 'cipher' && source === data.id)
      ?? (findModifier(view, data.id, 'cipher', actor) !== undefined);
    return base + (hasCipher ? cipherBonus : 0);
  };
  const affects = (view: BattleView, target: string): boolean => entity(view, target)?.definition.team === 'enemy';
  const dreamfishPenetration = (view: BattleView, actor: string): number =>
    findModifier(view, data.id, 'dreamfish', actor) ? trace(data, '11306103', 1) : 0;
  return {
    id: data.id, listeners: () => listeners(data), skills: [
      basic(data, undefined, 'atk', trace(data, '11306101', 0)),
      {
        id: 'skill', name: standard.name ?? '梦游鱼', category: 'skill',
        legal: view => view.points >= (standard.cost ?? 0) || counter(view, data.id, 'free-skill') > 0,
        targets: view => options(view, 'ally').filter(option => !entity(view, option.id)?.definition.summoner),
        pay: (view, actor) => [
          counter(view, actor, 'free-skill') > 0
            ? { kind: 'counter', entity: actor, key: 'free-skill', amount: 0, set: true }
            : { kind: 'points', actor, amount: -(standard.cost ?? 0) },
        ],
        plan: (_view, actor, target) => target ? [
          { kind: 'compute', run: next => {
            const amount = param(standard, 0) * next.stat(actor, 'crit_dmg') + param(standard, 1);
            return [
              buff(next, actor, 'dreamfish', '梦游鱼', target, [
                { stat: 'crit_dmg', amount, converted: true },
              ], { lifetime: duration(next, target, param(standard, 2)), values: { critDamage: amount } }),
              ...(actor !== target ? [{ kind: 'advanceBatch' as const, targets: [{ entity: target, ratio: param(standard, 3) }] }] : []),
              ...grantEnergy(actor, standard),
            ];
          } },
        ] : [],
      },
      {
        id: 'ultimate', name: ultimate.name ?? '一人千役', category: 'ultimate', energyCost: energyMax(data),
        plan: (view, actor) => {
          const gain = param(ultimate, 1);
          const overflow = Math.max(0, gain - (view.pointLimit - view.points));
          return [
            { kind: 'points', actor, amount: gain },
            { kind: 'counter', entity: actor, key: 'stored-points', amount: overflow, max: param(ultimate, 4) },
            ...living(view, 'ally').map(ally => buff(view, actor, 'cipher', '谜诡', ally.definition.id, [],
              { lifetime: duration(view, ally.definition.id, param(ultimate, 3)) })),
            ...grantEnergy(actor, ultimate),
          ];
        },
      },
    ],
    hit: ({ attack, target }, view) => {
      if (!affects(view, target)) return {};
      return {
        vulnerabilities: vulnerabilityAgainst(view, attack.actor, target),
        penetration: dreamfishPenetration(view, attack.actor),
      };
    },
    breakDamage: ({ actor, target, kind, attackerModifiers }, view) => affects(view, target) ? {
      vulnerabilities: vulnerabilityAgainst(view, actor, target, attackerModifiers),
      ...(kind === 'direct' ? { penetration: dreamfishPenetration(view, actor) } : {}),
    } : {},
    inspection: (_owner, subject, view) => {
      if (entity(view, subject)?.definition.team !== 'enemy') return {};
      const { aura, base, cipherBonus } = vulnerability(view);
      const recipient = findModifier(view, data.id, 'illusion/recipient', subject);
      if (!aura || !recipient) return {};
      return { effects: [{
        id: recipient.id, key: recipient.key, name: '易伤', kind: 'debuff', dispellable: false, source: data.id, holder: subject,
        recipients: [subject], parent: aura.id,
        ...(aura.stacks === undefined ? {} : { stacks: aura.stacks }),
        ...(aura.lifetime === undefined ? {} : { lifetime: aura.lifetime }),
        description: '来自花火持有的【幻相】。攻击者持有其【谜诡】时，计入额外易伤。',
        values: [
          { label: '易伤', value: base, format: 'percent' },
          { label: '持有【谜诡】时额外易伤', value: cipherBonus, format: 'percent' },
        ],
      }] };
    },
  };
}
