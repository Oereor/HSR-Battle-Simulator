import { effectProbability } from '../break.js';
import { formationNeighbors, formationOccupants } from '../formation.js';
import { isLiving } from '../lifecycle.js';
import { inputFingerprint } from '../replay-identity.js';
import type { EnemyData, SkillData } from '../scene-types.js';
import type { Attack, BattleView, Effect, EntityProfile, Hit, Skill, Step } from '../types.js';
import { aggroTargets } from './aggro.js';
import { enemyDefinition, nextSummonGeneration, type BoundEnemyData } from './enemies.js';
import { buff, counter, duration, entity, findModifier, living, options, param } from './queries.js';

export function enemySkill(data: EnemyData, id: number): SkillData {
  const skill = data.skills[id];
  if (!skill) throw new Error('缺少敌方技能 ' + id);
  return skill;
}

const ai = 'native-ai';
const secondAction = 'native-second-action';
const set = (entity: string, key: string, amount: number): Effect => ({ kind: 'counter', entity, key, amount, set: true });
const label = (row: SkillData) => row.name ?? String(row.id);

export function attack(actor: string, row: SkillData, element: Attack['element'], hits: readonly Hit[],
  presentation: NonNullable<Attack['presentation']>, options: Pick<Attack, 'allowDefeatedSource' | 'damageKind'> = {}): Step {
  return { kind: 'attack', attack: { actor, label: label(row), element, category: 'skill', hits, presentation, ...options } };
}

export function hit(row: SkillData, targets: readonly string[], ratio = param(row, 0), energyFraction = 1): Hit {
  return { targets, scaling: { stat: 'atk', ratio }, crit: false, energyOnHit: (row.energy ?? 0) * energyFraction };
}

const single = (target: string) => ({ pattern: 'single' as const, primary: target });
const area = { pattern: 'aoe' as const };
const party = (view: BattleView) => options(view, 'ally').map(({ id }) => id);
const normal = (view: BattleView, actor: string) => counter(view, actor, secondAction) !== entity(view, actor)?.turns;

export function queueSecond(view: BattleView, actor: string): Effect[] {
  const owner = entity(view, actor);
  if (!owner || !isLiving(owner) || owner.weaknessBroken || view.active !== actor || !normal(view, actor)) return [];
  return [set(actor, secondAction, owner.turns), { kind: 'enqueue', request: {
    actor, kind: 'extraAction', label: '第二动', phase: 'actionEnd', priority: 'afterUltimate', interruptBeforeStart: true,
    eligible: current => current.active === actor && !entity(current, actor)?.weaknessBroken,
  } }];
}

function debuff(source: string, target: string, key: string, name: string, chance: number, turns: number,
  changes: Parameters<typeof buff>[5], status: Pick<import('../types.js').Modifier, 'values' | 'blocksAction'> = {},
  delay = 0): Step {
  return { kind: 'compute', run: view => !entity(view, target)?.hp ? [] : [{
    kind: 'chance', label: name,
    probability: current => effectProbability(chance, current.stat(source, 'effect_hit'), current.stat(target, 'effect_res'),
      key === 'imprisonment' ? entity(current, target)?.definition.debuffRes?.Control ?? 0 : 0),
    success: current => [
      buff(current, source, key, name, target, changes, {
        ...status, lifetime: duration(current, target, turns), values: { ...status.values, debuff: 1 },
      }),
      ...(delay && !entity(current, target)?.definition.immuneToControl &&
        !current.modifiers.some(modifier => modifier.holder === target && modifier.immuneToControl)
        ? [{ kind: 'advanceBatch' as const, targets: [{ entity: target, ratio: -delay }] }] : []),
    ],
  }] };
}

export function dragonfishProfile(data: EnemyData): EntityProfile {
  const normal = enemySkill(data, 201201001);
  const burst = enemySkill(data, 201201002);
  return { id: data.id, inputKey: inputFingerprint(data), autoSelectSkill: true,
    skills: [{ id: String(normal.id), name: label(normal), category: 'skill', plan: (view, actor) => {
      const targets = party(view);
      return [attack(actor, normal, 'fire', [hit(normal, targets)], area),
        ...targets.map(target => debuff(actor, target, 'dragonfish-def-down', '防御降低', param(normal, 1), param(normal, 3),
          [{ stat: 'def', operation: 'whiteRatio', amount: -param(normal, 2) }]))];
    } }],
    listeners: actor => [{ kind: 'entityDied', run: (event, view) => {
      if (event.target !== actor) return [];
      if (!living(view, 'enemy').some(unit => unit.definition.id !== actor)) return [];
      return [{ kind: 'enqueue', request: {
        actor, kind: 'ability', label: label(burst), scope: 'attached', actorPolicy: 'present',
        phase: 'actionEnd', priority: 'chain',
        steps: [{ kind: 'compute', run: current => {
          const targets = living(current, 'enemy').map(unit => unit.definition.id);
          return [
            attack(actor, burst, 'fire', [{ targets, scaling: { stat: 'hp', ratio: param(burst, 0) },
              toughness: param(burst, 4), crit: false }], area, { allowDefeatedSource: true }),
            ...targets.map(target => debuff(actor, target, 'dragonfish-def-down', '防御降低', param(burst, 1), param(burst, 3),
              [{ stat: 'def', operation: 'whiteRatio', amount: -param(burst, 2) }])),
          ];
        } }],
      } }];
    } }],
  };
}

export function aurumatonProfile(data: EnemyData, child: BoundEnemyData): EntityProfile {
  const normalSkill = enemySkill(data, 201301002);
  const blade = enemySkill(data, 201301003);
  const fetter = enemySkill(data, 201301004);
  const entry = enemySkill(data, 201301001);
  const overdrive = 'aurumaton-overdrive';
  const heat = 'aurumaton-sanction';
  const pending = 'aurumaton-sanction-pending';
  const enabled = (view: BattleView, actor: string) => !!findModifier(view, actor, overdrive, actor);
  function gain(view: BattleView, actor: string): Effect[] {
    if (enabled(view, actor)) return [];
    const count = Math.min(3, counter(view, actor, heat) + 1);
    if (count < 3) return [set(actor, heat, count)];
    const owner = entity(view, actor);
    if (!owner || !isLiving(owner) || owner.weaknessBroken ||
      view.modifiers.some(modifier => modifier.holder === actor && modifier.blocksAction)) return [set(actor, heat, count)];
    const activation = label(entry);
    if (view.requests.some(request => request.actor === actor && request.kind === 'ability' && request.label === activation)) return [];
    return [set(actor, heat, count), { kind: 'enqueue', request: {
      kind: 'ability', actor, phase: 'actionEnd', label: activation, priority: 'reaction',
      eligible: current => !entity(current, actor)?.weaknessBroken,
      steps: [set(actor, heat, 0), { kind: 'compute', run: current => {
        const occupied = formationOccupants(current.entities, 'enemy').map(unit => unit.definition.slot);
        const free = Array.from({ length: current.enemyCapacity ?? 5 }, (_, index) => index + 1)
          .filter(slot => !occupied.includes(slot));
        const positions = free.length > 1 ? [free[0]!, free.at(-1)!] : free;
        const generation = nextSummonGeneration(current, child, actor);
        return [
          buff(current, actor, overdrive, label(entry), actor, [{ stat: 'spd', amount: param(entry, 0) }], {
            lifetime: duration(current, actor, 2), dispellable: false,
            onRemove: (_event, next) => entity(next, actor)?.hp ? [{ kind: 'lockToughness', entity: actor, locked: false }] : [],
          }),
          { kind: 'lockToughness', entity: actor, locked: true },
          { kind: 'setActionReady', targets: [{ entity: actor }] },
          ...positions.map((slot): Effect => ({ kind: 'spawn', entity: enemyDefinition(child, slot,
            child.id + '/' + generation + '/' + slot, undefined, generation, actor) })),
        ];
      } }],
    } }];
  }
  const skills: Skill[] = [{
    id: String(normalSkill.id), name: label(normalSkill), category: 'skill', legal: (view, actor) => !enabled(view, actor),
    plan: (view, actor) => {
      const targets = party(view);
      return [attack(actor, normalSkill, 'imaginary', [hit(normalSkill, targets)], area),
        ...targets.map(target => debuff(actor, target, 'aurumaton-fatigue', '虚弱', param(normalSkill, 1), param(normalSkill, 3), [],
          { values: { effectiveWeaken: param(normalSkill, 2) } })),
        { kind: 'compute', run: next => gain(next, actor) }];
    },
  }, {
    id: String(blade.id), name: label(blade), category: 'skill', legal: (view, actor) => enabled(view, actor) && !normal(view, actor),
    targets: aggroTargets, targetSelection: 'random', plan: (_view, actor, target) => target
      ? [attack(actor, blade, 'imaginary', [hit(blade, [target])], single(target))] : [],
  }, {
    id: String(fetter.id), name: label(fetter), category: 'skill', legal: (view, actor) => enabled(view, actor) && normal(view, actor),
    targets: (view, actor) => {
      const targets = aggroTargets(view, actor);
      const free = targets.filter(target => !view.modifiers.some(modifier =>
        modifier.holder === target.id && modifier.key === 'imprisonment'));
      return free.length ? free : targets;
    },
    targetSelection: 'random', plan: (_view, actor, target) => target ? [
      attack(actor, fetter, 'imaginary', [hit(fetter, [target], param(fetter, 0) * 0.2, 0.2),
        hit(fetter, [target], param(fetter, 0) * 0.8, 0.8)], single(target)),
      debuff(actor, target, 'imprisonment', '禁锢', param(fetter, 1), param(fetter, 2),
        [], { blocksAction: true, values: { control: 1 } }, param(fetter, 3)),
    ] : [],
  }];
  return { id: data.id, inputKey: inputFingerprint({ data, child }), autoSelectSkill: true, skills,
    listeners: actor => [
      { kind: 'attackEnded', run: (event, view) => event.actor && event.sourceTeam === 'ally' &&
          !entity(view, event.actor)?.definition.battleEvent &&
          (event.category === 'skill' || event.category === 'ultimate') && !enabled(view, actor)
        ? [set(actor, pending, 1)] : [] },
      { kind: 'skillEnded', run: (event, view) => {
        if (event.actor === actor && event.skill === String(fetter.id)) return queueSecond(view, actor);
        return event.sourceTeam === 'ally' && counter(view, actor, pending) ? [set(actor, pending, 0), ...gain(view, actor)] : [];
      } },
      { kind: 'toughnessChanged', run: (event, view) => event.target === actor && event.reason === 'recovered' &&
          counter(view, actor, heat) === 3 ? gain(view, actor) : [] },
    ],
  };
}

export function shellProfile(data: EnemyData): EntityProfile {
  const singleHit = enemySkill(data, 301301001);
  const grow = enemySkill(data, 301301002);
  const areaHit = enemySkill(data, 301301003);
  const volley = enemySkill(data, 301301004);
  const armor = enemySkill(data, 301301005);
  const shell = 'shell-super-armor';
  const growth = 'shell-growth';
  const layers = (view: BattleView, actor: string, amount: number) =>
    set(actor, growth, Math.min(5, counter(view, actor, growth) + amount));
  const protect = (view: BattleView, actor: string, broken: boolean) =>
    buff(view, actor, shell, label(armor), actor, [], { dispellable: false,
      damageTaken: broken ? { vulnerabilities: param(armor, 2) } : { reductions: param(armor, 0) } });
  const index = (view: BattleView, actor: string) => counter(view, actor, ai) || 1;
  return { id: data.id, inputKey: inputFingerprint(data), autoSelectSkill: true, skills: [{
    id: String(singleHit.id), name: label(singleHit), category: 'skill',
    legal: (view, actor) => normal(view, actor) && index(view, actor) === 1,
    targets: aggroTargets, targetSelection: 'random', plan: (view, actor, target) => target
      ? [set(actor, ai, 2), attack(actor, singleHit, 'quantum', [hit(singleHit, [target])], single(target)), layers(view, actor, 1)] : [],
  }, {
    id: String(areaHit.id), name: label(areaHit), category: 'skill',
    legal: (view, actor) => normal(view, actor) && index(view, actor) === 2,
    plan: (view, actor) => [set(actor, ai, 3), attack(actor, areaHit, 'quantum', [hit(areaHit, party(view))], area), layers(view, actor, 1)],
  }, {
    id: String(grow.id), name: label(grow), category: 'skill',
    legal: (view, actor) => normal(view, actor) && index(view, actor) === 3,
    plan: (view, actor) => [set(actor, ai, 1), layers(view, actor, 3)],
  }, {
    id: String(volley.id), name: label(volley), category: 'skill', legal: (view, actor) => !normal(view, actor),
    plan: (view, actor) => {
      const count = param(volley, 1) + counter(view, actor, growth);
      return [attack(actor, volley, 'quantum', Array.from({ length: count }, (_, i): Hit => ({
        ...hit(volley, []), randomTarget: { label: label(volley), options: (current, previous) => {
          const candidates = i === 0 ? aggroTargets(current, actor) : options(current, 'ally');
          return candidates.length > 1 ? candidates.filter(candidate => candidate.id !== previous) : candidates;
        } },
      })), { pattern: 'bounce' })];
    },
  }], listeners: actor => [
    { kind: 'entitySpawned', run: (event, view) => event.target === actor ? [protect(view, actor, false)] : [] },
    { kind: 'skillEnded', run: (event, view) => event.actor === actor ? queueSecond(view, actor) : [] },
    { kind: 'toughnessBroken', run: (event, view) => event.target === actor && event.breakLayer !== 'extra' && entity(view, actor)?.hp
      ? [set(actor, growth, 0), set(actor, ai, 1), protect(view, actor, true),
        { kind: 'breakDelay', reason: 'imaginary', targets: [{ entity: actor, ratio: -param(armor, 1) }] }] : [] },
    { kind: 'toughnessChanged', run: (event, view) => event.target === actor && event.reason === 'recovered'
      ? [protect(view, actor, false)] : [] },
  ] };
}

const combustion = 'sam-secondary-combustion';
const burningSpend = 'sam-burning-spend';
const burningHealing = 'sam-burning-healing';
const burningPayment = 'sam-burning-payment';

export function stellaronSamProfile(data: EnemyData): EntityProfile {
  const owner = data.id;
  const row = (index: number) => enemySkill(data, 302402000 + index);
  const enhanced = (view: BattleView) => findModifier(view, owner, combustion, owner);
  const index = (view: BattleView) => view.entities.find(unit => unit.definition.id === owner)?.counters[ai] ?? 1;
  const passive = row(6);
  const ignition = row(4);
  const loseHp = (view: BattleView, ratio: number): Effect => ({ kind: 'loseHp', source: owner, target: owner,
    amount: (entity(view, owner)?.maxHp ?? 0) * ratio, floor: 1 });
  const exert = (view: BattleView): Effect[] => enhanced(view) ? [loseHp(view, param(passive, 0))] : [];
  const blast = row(2);
  const flame = row(3);
  const thrust = row(1);
  const nova = row(5);
  const exit = row(7);
  const healingPenalty = (view: BattleView, holder: string): Effect => ({ kind: 'modifier', modifier: {
    ...buff(view, owner, burningHealing, label(ignition), holder, [], { dispellable: false }).modifier,
    externalHealingReduction: param(passive, 4),
  } });
  const credited = (actor: string) => 'sam-burning-credit/' + actor;
  function cool(view: BattleView): Effect[] {
    const active = enhanced(view);
    if (!active) return [];
    return [{ kind: 'removeModifier', id: active.id, reason: 'combustion-ended' }, set(owner, ai, 1), set(owner, burningSpend, 0),
      ...view.modifiers.filter(modifier => modifier.source === owner && modifier.key === burningHealing)
        .map((modifier): Effect => ({ kind: 'removeModifier', id: modifier.id, reason: 'combustion-ended' })),
      ...(entity(view, owner)?.weaknessBroken ? [] : [{ kind: 'lockToughness' as const, entity: owner, locked: true }])];
  }
  function spending(event: import('../types.js').Fact, view: BattleView): number {
    if (!event.actor || event.sourceTeam !== 'ally' || !enhanced(view)) return 0;
    return event.payment?.ordinary ?? event.amount ?? 0;
  }
  const skills: Skill[] = [{
    id: String(blast.id), name: label(blast), category: 'skill', targets: aggroTargets, targetSelection: 'random',
    legal: view => enhanced(view) ? index(view) === 0 || index(view) === 2 : index(view) === 1,
    plan: (view, actor, target) => {
      if (!target) return [];
      const parameter = enhanced(view) ? 2 : 0;
      const ratio = param(blast, parameter);
      const neighbors = formationNeighbors(view.entities, 'ally', target).map(unit => unit.definition.id);
      return [set(actor, ai, enhanced(view) ? 3 : 2), ...exert(view),
        attack(actor, blast, 'fire', [hit(blast, [target], ratio * 0.4), hit(blast, [target], ratio * 0.6),
          ...(neighbors.length ? [hit(blast, neighbors, param(blast, parameter + 1))] : [])], { pattern: 'blast', primary: target })];
    },
  }, {
    id: String(ignition.id), name: label(ignition), category: 'skill', legal: view => !enhanced(view) && index(view) === 2,
    plan: (view, actor) => [set(actor, ai, 0), loseHp(view, param(ignition, 1)),
      buff(view, actor, combustion, label(ignition), actor, [{ stat: 'spd', amount: param(ignition, 0), operation: 'whiteRatio' }],
        { dispellable: false, stacks: param(ignition, 5) }),
      { kind: 'lockToughness', entity: actor, locked: false },
      ...living(view, 'ally').map(({ definition }) => healingPenalty(view, definition.id))],
  }, {
    id: String(flame.id), name: label(flame), category: 'skill', legal: view => !!enhanced(view) && index(view) === 1,
    plan: (view, actor) => [set(actor, ai, 2), ...exert(view), attack(actor, flame, 'fire', [hit(flame, party(view))], area)],
  }, {
    id: String(thrust.id), name: label(thrust), category: 'skill', legal: view => !!enhanced(view) && index(view) === 3,
    targets: aggroTargets, targetSelection: 'random', plan: (view, actor, target) => target
      ? [set(actor, ai, 4), ...exert(view), attack(actor, thrust, 'fire', [hit(thrust, [target])], single(target))] : [],
  }, {
    id: String(nova.id), name: label(nova), category: 'skill', legal: view => !!enhanced(view) && index(view) === 4,
    plan: (view, actor) => {
      const ratio = param(nova, 0);
      const targets = party(view);
      return [set(actor, ai, 1), ...exert(view),
        attack(actor, nova, 'fire', [hit(nova, targets, ratio * 0.4), hit(nova, targets, ratio * 0.6)], area),
        { kind: 'compute', run: cool }];
    },
  }, {
    id: String(exit.id), name: label(exit), category: 'skill', insertOnly: true,
    plan: (view, actor) => [...cool(view), { kind: 'points', actor, amount: view.pointLimit - view.points },
      buff(view, actor, 'sam-exposed', label(exit), actor, [], { damageTaken: { vulnerabilities: param(ignition, 4) },
        dispellable: false }),
      ...(entity(view, actor)?.weaknessBroken ? [] : [{ kind: 'selfBreak' as const, target: actor, element: 'fire' as const }])],
  }];
  return { id: data.id, inputKey: inputFingerprint(data), autoSelectSkill: true, skills,
    afterDamage: (detail, _attack, view) => counter(view, detail.actor, burningPayment) &&
      entity(view, detail.target)?.definition.team === 'enemy' ? [{
        kind: 'counter', entity: detail.target, key: credited(detail.actor), amount: Math.min(detail.creditedDamage ?? detail.result.damage, Math.max(0, detail.hpBefore - detail.hpAfter)),
      }] : [],
    afterAttack: (view, original, targets) => !counter(view, original.actor, burningPayment) ? [] :
      targets.flatMap((target): Step[] => {
        const amount = counter(view, target, credited(original.actor));
        return amount ? [
          { kind: 'clearCounter', entity: target, key: credited(original.actor) },
          ...(entity(view, target)?.hp ? [{ kind: 'fixedDamage' as const, source: original.actor, target,
            amount: amount * param(passive, 2), element: 'fire' as const }] : []),
        ] : [];
      }),
    listeners: actor => [
      { kind: 'entitySpawned', run: event => event.target === actor ? [{ kind: 'lockToughness', entity: actor, locked: true }] : [] },
      { kind: 'entitySpawned', run: ({ target }, view) => target && enhanced(view) && entity(view, target)?.definition.team === 'ally'
        ? [healingPenalty(view, target)] : [] },
      { kind: 'skillEnded', run: (event, view) => {
        if (event.actor === actor && enhanced(view)) return queueSecond(view, actor);
        const payer = event.actor;
        if (!payer || event.sourceTeam !== 'ally' || !counter(view, payer, burningPayment)) return [];
        const key = credited(payer);
        return [set(actor, burningSpend, 0), { kind: 'clearCounter', entity: payer, key: burningPayment },
          ...view.entities.filter(unit => unit.counters[key]).map(({ definition }): Effect =>
            ({ kind: 'clearCounter', entity: definition.id, key }))];
      } },
      { kind: 'pointsSpent', run: (event, view) => {
        const paid = spending(event, view);
        return event.actor && paid > 0
          ? [set(actor, burningSpend, counter(view, actor, burningSpend) + paid), set(event.actor, burningPayment, 1)] : [];
      }, steps: (event, view) => event.actor && spending(event, view) > 0 && entity(view, event.actor)?.hp
        ? [attack(actor, passive, 'fire', [{ ...hit(passive, [event.actor], param(passive, 3), 0), nonlethal: true }],
          single(event.actor), { damageKind: 'additional' })] : [] },
      { kind: 'attackEnded', run: (event, view) => {
        const active = enhanced(view);
        const paid = counter(view, actor, burningSpend);
        if (!active || paid < 1 || event.sourceTeam !== 'ally' || !event.targets?.includes(actor) || !entity(view, actor)?.hp) return [];
        const remaining = (active.stacks ?? 0) - paid;
        return remaining > 0 ? [set(actor, burningSpend, 0), { kind: 'modifier', modifier: { ...active, stacks: remaining } }]
          : [set(actor, burningSpend, 0), { kind: 'enqueue', request: { kind: 'ability', actor, skill: String(exit.id),
            label: label(exit), scope: 'attached', actorPolicy: 'living', phase: 'actionEnd' } }];
      } },
      { kind: 'toughnessBroken', run: (event, view) => {
        if (event.target !== actor || event.breakLayer === 'extra' || !entity(view, actor)?.hp || !enhanced(view)) return [];
        return [{ kind: 'enqueue', request: { kind: 'ability', actor, skill: String(exit.id), label: label(exit),
          scope: 'attached', actorPolicy: 'living', phase: 'actionEnd' } }];
      } },
      { kind: 'entityDied', run: (event, view) => event.target === actor ? view.modifiers
        .filter(modifier => modifier.source === actor && modifier.key === burningHealing)
        .map(modifier => ({ kind: 'removeModifier', id: modifier.id, reason: 'source-died' })) : [] },
      { kind: 'toughnessChanged', run: (event, view) => {
        if (event.target !== actor || event.reason !== 'recovered') return [];
        const exposed = findModifier(view, actor, 'sam-exposed', actor);
        return [{ kind: 'lockToughness', entity: actor, locked: !enhanced(view) },
          ...(exposed ? [{ kind: 'removeModifier' as const, id: exposed.id, reason: 'recovered' }] : [])];
      } },
    ],
  };
}
