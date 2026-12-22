import { hasDamageCategory } from '../../attack-category.js';
import type { CharacterDefinition } from '../../composition.js';
import { energyGain } from '../../energy.js';
import { matchesAliveMask } from '../../lifecycle.js';
import { depletedPhase } from '../../phase.js';
import type { PlayerData } from '../../scene-types.js';
import type { BattleView, Effect, EntityProfile, Fact, Hit, Skill, Step } from '../../types.js';
import { activeTrace, buff, cleanDebuffs, counter, duration, energyMax, entity, findModifier, living, modifierId, need, options, param, rank, skill, trace } from '../queries.js';
import { attack, grantEnergy } from '../skill-steps.js';

const domain = 'boundless-wrath';
const charge = 'wrath-charge';
const stock = 'overflow-energy';
const extra = 'extraSkill';
const bloodChargeCooldown = 'wrath-blood-charge-cooldown';

function taunt(view: BattleView, source: string, holder: string): Effect {
  return buff(view, source, 'taunt', '嘲讽', holder, [], {
    values: { taunt: 1, debuff: 1, control: 1 }, lifetime: duration(view, holder, 1),
    stacking: { policy: 'replace', group: 'taunt' },
  });
}

function minimumEnergy(data: PlayerData, view: BattleView): Effect[] {
  const owner = entity(view, data.id);
  if (!owner?.hp || !activeTrace(data, '1507101')) return [];
  const floor = energyMax(data) * trace(data, '1507101', 0);
  return owner.energy < floor ? [{ kind: 'energy', entity: data.id, source: data.id, amount: floor - owner.energy }] : [];
}

function technique(data: PlayerData): Step[] {
  const row = skill(data, 'technique');
  return [{ kind: 'compute', run: view => [
    ...options(view, 'enemy').map(({ id }) => taunt(view, data.id, id)),
    buff(view, data.id, 'ten-directions', row.name!, data.id, [], {
      damageTaken: { reductions: param(row, 0) }, lifetime: duration(view, data.id, param(row, 1)),
    }),
  ] }];
}

function profiles(data: PlayerData): EntityProfile[] {
  const owner = data.id;
  const timer = owner + '/countdown';
  const standard = skill(data, 'skill');
  const ultimate = skill(data, 'ultimate');
  const enhanced = skill(data, 'enhancedUltimate');
  const talent = skill(data, 'talent');
  const rank1 = data.eidolon >= 1;
  const rank2 = data.eidolon >= 2;
  const rank4 = data.eidolon >= 4;
  const rank6 = data.eidolon >= 6;
  const threshold = rank2 ? rank(data, '150702', 1) : param(talent, 0);
  const capacity = trace(data, '1507101', 1);
  const ward = (view: BattleView) => findModifier(view, owner, domain, owner);
  const legalSkill = (view: BattleView) => !!ward(view) && (entity(view, owner)?.hp ?? 0) > 1 && !!options(view, 'enemy').length;
  const ready = (view: BattleView) => legalSkill(view) && counter(view, owner, charge) >= threshold &&
    !view.entities.some(e => e.definition.team === 'enemy' && depletedPhase(e));

  function tryExtra(view: BattleView): Effect[] {
    if (!ready(view) || view.modifiers.some(m => m.holder === owner && m.blocksAction) ||
        view.requests.some(r => r.actor === owner && r.skill === extra && r.stage !== 'executing')) return [];
    // TurnInsertAction uses the standard queue even though Skill21 attacks count as follow-ups.
    return [{ kind: 'enqueue', request: {
      actor: owner, kind: 'extra', skill: extra, label: skill(data, extra).name!, priority: 'standard',
      eligible: ready, acrossWave: 'cancel',
    } }];
  }

  function scorch(view: BattleView, holder: string): Effect[] {
    const target = entity(view, holder);
    const targetMask = 'aliveOrLimbo';
    if (!target || !matchesAliveMask(target, targetMask)) return [];
    const mark = buff(view, owner, 'scorching-fetters', '煞火缠身', holder,
      [{ stat: 'def', operation: 'whiteRatio', amount: -param(ultimate, 6) }], {
        damageTaken: { vulnerabilities: param(ultimate, 3) }, dispellable: false,
        lifetime: duration(view, holder, param(ultimate, 7)), values: { debuff: 1 },
      });
    return [{ ...mark, targetMask }];
  }

  function resistanceAura(view: BattleView, holder: string, parent: string): Effect[] {
    const target = entity(view, holder);
    const targetMask = 'aliveOrLimbo';
    if (!rank1 || target?.definition.team !== 'enemy' || !matchesAliveMask(target, targetMask) ||
      findModifier(view, owner, 'wrath-resistance', holder)?.parent === parent) return [];
    return [{ ...buff(view, owner, 'wrath-resistance', '无量忿怒·全属性抗性降低', holder, [], {
      parent, damageTaken: { resistanceReduction: rank(data, '150701', 0) }, dispellable: false,
    }), targetMask }];
  }

  function afterAttack(event: Fact, view: BattleView): Effect[] {
    if (!ward(view) || !event.actor || !event.targets?.length) return [];
    const team = entity(view, event.actor)?.definition.team;
    const gain: Effect = { kind: 'counter', entity: owner, key: charge, amount: 1, resource: { source: event.actor } };
    if (team === 'enemy' && event.targets.includes(owner) && activeTrace(data, '1507102')) {
      return [gain, ...scorch(view, event.actor)];
    }
    if (team !== 'ally' || entity(view, event.actor)?.definition.battleEvent) return [];
    const enemies = event.targets.filter(id => entity(view, id)?.definition.team === 'enemy');
    return enemies.length ? [...enemies.flatMap(id => scorch(view, id)), gain] : [];
  }

  function aura(view: BattleView, holder: string, parent: string): Effect[] {
    const member = entity(view, holder);
    if (!activeTrace(data, '1507103') || !member?.hp || member.definition.team !== 'ally' || member.definition.battleEvent) return [];
    const otherWarlock = view.entities.some(({ definition: d }) =>
      d.team === 'ally' && d.id !== owner && !d.summoner && d.path === 'Warlock');
    const amount = trace(data, '1507103', 0) + (holder === owner && !otherWarlock ? trace(data, '1507103', 2) : 0)
      + (rank4 ? rank(data, '150704', 0) : 0);
    return [buff(view, owner, 'wrath-aura', '无量忿怒·伤害提高', holder,
      [{ stat: 'all_dmg', amount }], { parent, values: { ultimateBoost: otherWarlock ? trace(data, '1507103', 1) : 0 } })];
  }

  function openDomain(view: BattleView): Step[] {
    const id = modifierId(view, owner, domain, owner);
    const clock = timer + '/' + view.revision;
    const field = buff(view, owner, domain, '无量忿怒', owner, [
      { stat: 'crit_rate', amount: param(ultimate, 1) }, { stat: 'crit_dmg', amount: param(ultimate, 2) },
    ], {
      dispellable: false,
      reviveRatio: param(ultimate, 5),
      onRemove(event, next) {
        const end: Effect[] = entity(next, clock)?.hp ? [{ kind: 'depart', entity: clock, reason: 'domainEnded' }] : [];
        if (event.reason === 'revived') end.push(...cleanDebuffs(next, owner, 'debuff', next.modifiers.length));
        return [...end, ...minimumEnergy(data, next)];
      },
    });
    return [
      ...options(view, 'enemy').flatMap(({ id }) => scorch(view, id)),
      { kind: 'loseHp', source: owner, target: owner, amount: view.stat(owner, 'hp') * param(ultimate, 0), floor: 1 },
      { kind: 'spawn', entity: { id: clock, profile: timer, name: '无量忿怒倒计时', team: 'neutral', level: data.level, battleEvent: true,
        slot: 1, selectable: false, occupiesFormation: false,
        stats: { hp: { mode: 'total', effective: 1 }, spd: { mode: 'total', effective: param(ultimate, 4) } } } },
      field,
      ...view.entities.flatMap(({ definition }) => resistanceAura(view, definition.id, id)),
      ...(activeTrace(data, '1507102') ? [buff(view, owner, 'wrath-stats', '千锻魂', owner,
        [{ stat: 'heal_taken', amount: trace(data, '1507102', 2) }],
        { parent: id, values: { aggroRatio: trace(data, '1507102', 0) },
          damageTaken: { reductions: trace(data, '1507102', 1) } })] : []),
      ...living(view, 'ally').flatMap(e => aura(view, e.definition.id, id)),
      ...grantEnergy(owner, ultimate),
      { kind: 'compute', run: tryExtra },
    ];
  }

  function basic(isEnhanced: boolean): Skill {
    const id = isEnhanced ? 'enhancedBasic' : 'basic';
    const row = skill(data, id);
    return {
      id, category: 'basic', name: row.name!, legal: view => !!ward(view) === isEnhanced,
      targets: view => options(view, 'enemy'),
      plan: (_view, actor, target) => target ? [
        attack(actor, row, 'basic', [target], { stat: 'hp', split: isEnhanced ? [0.2, 0.2, 0.2, 0.2, 0.2] : [1] }),
        { kind: 'compute', run: view => entity(view, target)?.hp ? [taunt(view, actor, target)] : [] },
        { kind: 'points', actor, amount: 1 }, ...grantEnergy(actor, row),
      ] : [],
    };
  }

  function bladeSkill(automatic: boolean): Skill {
    const id = automatic ? extra : 'skill';
    const row = skill(data, id);
    const label = row.name!;
    return {
      id, name: label, category: 'skill', insertOnly: automatic, legal: automatic ? ready : legalSkill,
      plan(view, actor) {
        const multiplier = automatic && rank6 ? rank(data, '150706', 0) : 1;
        const hits: Hit[] = [{ targets: options(view, 'enemy').map(o => o.id), scaling: { stat: 'hp', ratio: param(standard, 0) * multiplier },
          toughness: need(row.toughness?.[1], id) }];
        for (let i = 0; i < param(standard, 1); i++) {
          hits.push({ targets: [], randomTarget: { label: label + ' · ' + (i + 1), options: v => options(v, 'enemy') },
            scaling: { stat: 'hp', ratio: param(standard, 2) * multiplier }, toughness: need(row.toughness?.[0], id) });
        }
        const costs: Step[] = [{ kind: 'loseHp', source: actor, target: actor,
          amount: view.stat(actor, 'hp') * param(standard, 3), floor: 1 }];
        if (automatic) costs.push(
          { kind: 'counter', entity: actor, key: charge, amount: -threshold, resource: { source: actor } },
          { kind: 'compute', run: v => energyGain(v, { origin: 'talent', source: actor, affected: actor,
            amount: param(talent, 1), scaling: 'base' }) },
        );
        return [...costs, { kind: 'attack', attack: {
          actor, label, category: automatic ? 'followUp' : 'skill',
          damageCategory: automatic ? 'followUp' : 'skill', element: data.element, hits,
        } }, ...grantEnergy(actor, row)];
      },
    };
  }

  return [{
    id: owner,
    skills: [basic(false), basic(true), bladeSkill(false), bladeSkill(true), {
      id: 'ultimate', name: ultimate.name!, category: 'ultimate', energyCost: energyMax(data),
      legal: view => !ward(view), plan: openDomain,
    }, {
      id: 'enhancedUltimate', name: enhanced.name!, category: 'ultimate', energyCost: energyMax(data),
      legal: view => !!ward(view),
      plan: view => [attack(owner, enhanced, 'ultimate', options(view, 'enemy').map(o => o.id), { stat: 'hp', aoe: true }),
        ...grantEnergy(owner, enhanced)],
    }],
    attackCategoryAliases({ attack, use }, view) {
      if (!rank2 || attack.category !== 'ultimate' || use?.category !== 'ultimate') return [];
      const actor = entity(view, attack.actor)?.definition;
      if (actor?.team !== 'ally' || actor.avatarId === undefined || actor.battleEvent || actor.summoner) return [];
      const targets = use.target === undefined ? attack.hits.flatMap(hit => hit.targets) : [use.target];
      return targets.some(target => entity(view, target)?.definition.team === 'enemy') ? ['followUp'] : [];
    },
    hit({ attack }, view) {
      const aura = findModifier(view, owner, 'wrath-aura', attack.actor);
      const actor = entity(view, attack.actor)?.definition;
      const ultimateBoost = hasDamageCategory(attack, 'ultimate') ? aura?.values?.ultimateBoost ?? 0 : 0;
      const followUpBoost = rank2 && actor?.team === 'ally' && !actor.battleEvent && hasDamageCategory(attack, 'followUp')
        ? rank(data, '150702', 0) : 0;
      return ultimateBoost || followUpBoost ? { boosts: ultimateBoost + followUpBoost } : {};
    },
    inspection(_source, subject, view) {
      if (owner !== subject) return {};
      return { resources: [
        { id: charge, holder: owner, name: '充能', value: counter(view, owner, charge),
          description: '结界期间达到 ' + threshold + ' 点且生命值大于 1 时触发额外战技。' },
        ...(capacity > 0 ? [{ id: stock, holder: owner, name: '溢出能量', value: counter(view, owner, stock), max: capacity }] : []),
      ] };
    },
    skillUse: [
      { id: 'return-overflow', after(view, use) {
        const amount = counter(view, owner, stock);
        if (!amount || use.actor !== owner || use.category !== 'ultimate') return [];
        return [{ kind: 'counter', entity: owner, key: stock, amount: 0, set: true, resource: { source: owner } },
          ...energyGain(view, { origin: 'talent', amount, scaling: 'fixed', affected: owner, source: owner })];
      } },
      { id: 'wrath-countdown-delay', after(view, use) {
        if (!rank1 || use.actor !== owner || use.skill !== extra || !ward(view)) return [];
        const clock = view.entities.find(e => e.hp > 0 && e.definition.profile === timer);
        return clock ? [{ kind: 'advanceBatch', targets: [{ entity: clock.definition.id, ratio: -rank(data, '150701', 1) }] }] : [];
      } },
    ],
    listeners: () => [
      { kind: 'attackEnded', run: afterAttack },
      { kind: 'resourceChanged', run: (event, view) =>
        event.target === owner && event.resource?.key === charge ? tryExtra(view) : [] },
      { kind: 'waveStarted', run: (_event, view) => tryExtra(view) },
      { kind: 'phaseStarted', run(event, view) {
        const field = ward(view);
        return [...(event.target && field ? resistanceAura(view, event.target, field.id) : []), ...tryExtra(view)];
      } },
      { kind: 'hpChanged', run(event, view) {
        const { hp, target } = event;
        if (target !== owner || !hp) return [];
        if (hp.before <= 1 && hp.after > 1) return tryExtra(view);
        const field = rank6 && ward(view);
        if (!field || hp.after >= hp.before || !['damage', 'fixedDamage', 'damageTransfer', 'cost'].includes(hp.kind) ||
          findModifier(view, owner, bloodChargeCooldown, owner)) return [];
        return [
          buff(view, owner, bloodChargeCooldown, '无量忿怒·受伤充能间隔', owner, [], { parent: field.id, visible: false }),
          { kind: 'counter', entity: owner, key: charge, amount: 1, resource: { source: event.actor ?? owner } },
        ];
      } },
      ...(['turnEnded', 'extraTurnEnded'] as const).map(kind => ({ kind, run(_event: Fact, view: BattleView): Effect[] {
        const cooldown = rank6 && findModifier(view, owner, bloodChargeCooldown, owner);
        return cooldown ? [{ kind: 'removeModifier', id: cooldown.id, reason: 'turnEnded' }] : [];
      } })),
      { kind: 'modifierRemoved', run: (event, view) =>
        event.target === owner && event.modifier?.blocksAction ? tryExtra(view) : [] },
      { kind: 'entitySpawned', run(event, view) {
        const field = ward(view);
        return event.target && field ? [
          ...aura(view, event.target, field.id), ...resistanceAura(view, event.target, field.id),
        ] : [];
      } },
      { kind: 'energyChanged', run: (event, view) =>
        capacity && event.target === owner && (event.amount ?? 0) > 0 && entity(view, owner)?.energy === energyMax(data)
          ? cleanDebuffs(view, owner, 'debuff', view.modifiers.length) : [] },
      { kind: 'energyOverflow', run: event => capacity && event.target === owner && event.amount
        ? [{ kind: 'counter', entity: owner, key: stock, amount: event.amount, max: capacity,
          resource: { source: event.actor ?? owner } }] : [] },
    ],
  }, {
    id: timer, autoSelectSkill: true, skills: [{
      id: 'expire', name: '无量忿怒结束', category: 'basic', plan(view) {
        const field = ward(view);
        return field ? [{ kind: 'removeModifier', id: field.id, reason: 'countdown' }] : [];
      },
    }],
  }];
}

export const mortenaxBladeDefinition: CharacterDefinition = {
  avatarId: 1507, form: 0, maxSupportedEidolon: 6, profiles, trackEnergyOverflow: true,
  openingRules: { initiates: true },
  entryParts: (choice, data) => {
    if (choice.kind === 'passive') return [{ phase: 'enter', priority: -80,
      steps: [{ kind: 'compute', run: view => minimumEnergy(data, view) }] }];
    return choice.kind === 'technique' ? [{ phase: 'enter', priority: -80, steps: technique(data) }] : undefined;
  },
};
