import { energyGain } from '../../energy.js';
import { inputFingerprint } from '../../replay-identity.js';
import type { PlayerData, SkillData } from '../../scene-types.js';
import type { BattleView, Effect, EntityProfile, Listener, Step } from '../../types.js';
import { certifiedBanger, permanentEcho, punchline } from '../elation.js';
import { activeTrace, buff, counter, entity, findModifier, living, modifierId, options, param, rank, skill, trace } from '../queries.js';
import { attack, basic, grantEnergy } from '../skill-steps.js';

type Build = PlayerData & { readonly ascension?: readonly SkillData[] };
const mark = 'pearl/model';
const trigger = 'pearl/next';
const rescue = 'pearl/rescue';
const extra = '美学底本·额外回合';
const temporary = 'elation/temporary';
const echo = 'elation/echo';
const limit = 'pearl/limit';
const model = (v: BattleView, owner: string) => v.modifiers.find(m => m.key === mark && m.source === owner);
const allies = (v: BattleView) => living(v, 'ally');
const cast = (v: BattleView) => allies(v).filter(e => e.definition.path === 'Elation' && !e.definition.summoner);
const elated = (v: BattleView, target: string) => entity(v, target)?.definition.path === 'Elation';
function ascended(v: BattleView, data: Build) {
  const level = v.modifiers.find(m => m.values?.ascension)?.values?.ascension;
  return level ? data.ascension?.find(row => row.level === level) : undefined;
}

export function pearlCaps(data: Build): Readonly<Record<number, number>> {
  return { 0: param(skill(data, 'talent'), 2),
    ...Object.fromEntries((data.ascension ?? []).map(row => [row.level, param(row, 0)])) };
}

function award(v: BattleView, data: Build, amount: number): Effect {
  return permanentEcho(v, data.id, amount, pearlCaps(data));
}

// PointB2 tracks the sum of all echo sources. A single caster-owned parent
// removes every recipient when the last point is consumed or Pearl departs.
function resistance(data: Build): Listener[] {
  if (!activeTrace(data, '1503102')) return [];
  const owner = data.id;
  const key = 'pearl/resistance';
  const amount = trace(data, '1503102', 2);
  function sync(v: BattleView): Effect[] {
    const parent = findModifier(v, owner, key, owner);
    if (!certifiedBanger(v, owner)) {
      return parent ? [{ kind: 'removeModifier', id: parent.id, reason: 'completed' }] : [];
    }
    const root = modifierId(v, owner, key, owner);
    const add = (target: string) => buff(v, owner, key, '感知容差', target,
      [{ stat: 'effect_res', amount }], target === owner ? {} : { parent: root });
    return [
      ...(!parent ? [add(owner)] : []),
      ...allies(v).filter(({ definition: d }) => d.id !== owner && !findModifier(v, owner, key, d.id))
        .map(({ definition: d }) => add(d.id)),
    ];
  }
  return [
    { kind: 'battleStarted', run: (_, v) => sync(v) },
    { kind: 'entitySpawned', run: ({ target }, v) =>
      target && entity(v, target)?.definition.team === 'ally' ? sync(v) : [] },
    ...(['modifierAdded', 'modifierChanged', 'modifierRemoved'] as const).map((kind): Listener => ({
      kind, run: ({ modifier }, v) => modifier?.holder === owner && modifier.key === echo ? sync(v) : [],
    })),
  ];
}

function learn(v: BattleView, data: Build, target: string, stacks: number): Effect[] {
  const actor = data.id;
  const old = model(v, actor);
  return [...old && old.holder !== target ? [{ kind: 'removeModifier' as const, id: old.id, reason: 'retarget' }] : [],
    buff(v, actor, mark, '美学底本', target, [], { stacks }),
    ...elated(v, target) && activeTrace(data, '1503103')
      ? [buff(v, actor, 'pearl/charge', '艺术壁垒', target, [], { parent: modifierId(v, actor, mark, target) })] : []];
}

export function pearlTechnique(data: Build, target?: string): Step[] {
  const row = skill(data, 'technique');
  return [{ kind: 'compute', run(v) {
    if (target && (target === data.id || !options(v, 'ally').some(o => o.id === target) ||
      entity(v, target)?.definition.summoner)) throw new Error('非法美学底本');
    return [award(v, data, param(row, 1)), ...(target ? learn(v, data, target, param(row, 0)) : [])];
  } }];
}

function restore(data: Build, row: SkillData, flat: number): Step[] {
  const heal = (view: BattleView, target: string): Effect => ({
    kind: 'heal', source: data.id, target, amount: view.stat(data.id, 'def') * param(row, 1) + param(row, flat),
    scaling: 'base', bonus: view.stat(data.id, 'elation_dmg') * trace(data, '1503101', 5),
  });
  return [
    { kind: 'compute', run: v => allies(v).flatMap(({ definition }) => v.modifiers.filter(m =>
      m.holder === definition.id && m.dispellable !== false && (m.values?.debuff || m.blocksAction || m.inspection?.kind === 'debuff'))
      .toReversed().slice(0, trace(data, '1503102', 3)).map((m): Effect => ({ kind: 'removeModifier', id: m.id, reason: 'dispelled' }))) },
    { kind: 'compute', run: v => allies(v).map(({ definition }) => heal(v, definition.id)) },
    { kind: 'compute', run(v) {
      const lowest = allies(v).toSorted((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      return lowest ? [heal(v, lowest.definition.id)] : [];
    } },
  ];
}

export function pearlProfile(data: Build): EntityProfile {
  const actor = data.id;
  const talent = skill(data, 'talent');
  const ultimate = skill(data, 'ultimate');
  const heal = skill(data, 'skill');
  const performance = skill(data, 'elation');
  const e1 = (i: number) => data.eidolon >= 1 ? rank(data, '150301', i) : 0;
  const e2 = (i: number) => data.eidolon >= 2 ? rank(data, '150302', i) : 0;
  const e6 = (i: number) => data.eidolon >= 6 ? rank(data, '150306', i) : 0;
  const r = (i: number) => trace(data, '1503101', i);
  const normal = basic(data, undefined, 'def');
  const aura = 'pearl/aura';
  function syncBoost(v: BattleView): Effect[] {
    if (!data.eidolon) return [];
    const roster = Math.min(4, cast(v).length);
    const parent = modifierId(v, actor, aura, actor);
    return allies(v).flatMap(({ definition: { id } }) => {
      if (findModifier(v, actor, aura, id)?.values?.roster === roster) return [];
      return [buff(v, actor, aura, '珍珠，藏在海的留白处', id,
        [{ stat: 'elation_dmg', amount: roster >= 2 ? e1(roster - 2) : 0 },
          { stat: 'merrymake', amount: e2(0) }], { ...(id === actor ? {} : { parent }), values: { roster } })];
    }).toSorted((a, b) => Number(b.modifier.holder === actor) - Number(a.modifier.holder === actor));
  }
  const protect = (v: BattleView, target: string): Effect => buff(v, actor, rescue, '珍珠，藏在海的留白处', target, [],
    { reviveRatio: e1(3), dispellable: false, sharedRevive: { counter: rescue, limit: e1(4) } });
  const add = (v: BattleView, owner: string, targets: readonly string[], ratio: number, label: string, ice = true,
    statSource = owner): Step =>
    ({ kind: 'attack', attack: { actor: owner, category: 'extra', label, damageKind: 'additional',
      element: ice ? data.element : entity(v, owner)?.definition.element ?? data.element,
      hits: [{ targets, elation: { skillMultiplier: ratio, effectivePunchline: certifiedBanger(v, statSource),
        ...(statSource === owner ? {} : { statSource }) } }] } });
  return { id: actor, inputKey: inputFingerprint(data), inspection: (owner, subject, v) => owner === subject ? {
      resources: [{ id: mark, name: '美学底本', value: model(v, owner)?.stacks ?? 0, holder: owner }],
    } : {},
    skills: [
    { ...normal, legal: v => !model(v, actor) },
    ...['enhancedBasic', '150310'].map(key => {
      const row = skill(data, key);
      return { id: key, category: 'basic' as const, name: row.name!,
        legal(v: BattleView) {
          const holder = model(v, actor)?.holder;
          return !!holder && elated(v, holder) === (key === 'enhancedBasic');
        }, plan(v: BattleView): Step[] {
          const targets = options(v, 'enemy').map(o => o.id);
          const current = model(v, actor)!;
          const left = (current.stacks ?? 1) - 1;
          return [attack(actor, row, 'basic', targets, { stat: 'def', aoe: true }),
            ...(key === 'enhancedBasic' && certifiedBanger(v, actor) ? [add(v, actor, targets, param(row, 4), row.name!)] : []),
            ...(e6(1) ? [{ kind: 'compute' as const, run: (next: BattleView) => {
              const holder = model(next, actor)?.holder;
              const currentTargets = options(next, 'enemy').map(e => e.id);
              return holder && currentTargets.length ? [add(next, actor, currentTargets, e6(1), '深度学习', true, holder)] : [];
            } }] : []),
            ...restore(data, row, 3), { kind: 'points', actor, amount: param(row, 2) }, ...grantEnergy(actor, row),
            left ? { kind: 'modifier', modifier: { ...current, stacks: left } }
              : { kind: 'removeModifier', id: current.id, reason: 'completed' }];
        } };
    }),
    { id: 'skill', category: 'skill', name: heal.name!, legal: v => v.points >= heal.cost!,
      pay: () => [{ kind: 'points', actor, amount: -heal.cost! }],
      plan: v => [award(v, data, param(heal, 0)), ...restore(data, heal, 2), ...grantEnergy(actor, heal)] },
    { id: 'ultimate', category: 'ultimate', name: ultimate.name!, energyCost: data.energyMax!,
      targets: v => options(v, 'ally').filter(o => o.id !== actor && !entity(v, o.id)?.definition.summoner),
      plan(v, _, target) {
        const members = cast(v);
        const ratio = param(ultimate, Math.min(3, members.length) + 2);
        const targets = [target!, ...members.map(e => e.definition.id).filter(id => e2(1) && id !== target && id !== actor)];
        return [award(v, data, param(ultimate, 2)), ...learn(v, data, target!, param(ultimate, 0)),
          { kind: 'advanceBatch', targets: targets.map(entity => ({ entity, ratio })) }, ...grantEnergy(actor, ultimate),
          ...(members.length >= 4 ? [{ kind: 'enqueue' as const, request: { kind: 'extra' as const,
            actor: target!, label: extra, priority: 'standard' as const, acrossWave: 'retain' as const } }] : [])];
      } },
    { id: 'elation', category: 'elation', name: performance.name!, insertOnly: true, plan(v) {
      const ratio = param(performance, Math.min(4, cast(v).length) - 1) *
        (1 + (data.eidolon >= 4 ? rank(data, '150304', 0) : 0));
      return [...allies(v).map(({ definition }) => buff(v, actor, trigger, performance.name!, definition.id, [],
        { values: { ratio } })), ...grantEnergy(actor, performance)];
    } },
  ], listeners: () => [
    ...resistance(data),
    { kind: 'battleStarted', run(_, v) {
      const instanceId = modifierId(v, actor, 'pearl/def', actor);
      return [...syncBoost(v), ...(e1(4) ? allies(v).map(({ definition }) => protect(v, definition.id)) : []),
        ...(activeTrace(data, '1503101') ? [buff(v, actor, 'pearl/def', '洞察万物', actor, [], { live: [{
        id: instanceId, source: { instanceId, effectId: 'pearl/def', entity: actor },
        target: { entity: actor, stat: 'elation_dmg' }, stage: 'conversion',
        reads: [{ entity: actor, stat: 'def', view: 'convertible' }],
        evaluate: ([def]) => def! < r(0) ? 0 : r(1) + Math.floor(Math.min(r(4), def! - r(0)) / r(2)) * r(3),
      }] })] : [])];
    } },
    { kind: 'entitySpawned', run({ target }, v) {
      if (!target || !data.eidolon || !allies(v).some(e => e.definition.id === target)) return [];
      return [...syncBoost(v), ...(counter(v, actor, rescue) < e1(4) && !findModifier(v, actor, rescue, target)
        ? [protect(v, target)] : [])];
    } },
    { kind: 'entityDied', run: (_, v) => syncBoost(v) },
    { kind: 'entityDeparted', run: (_, v) => syncBoost(v) },
    { kind: 'modifierRemoved', run({ modifier, reason }, v) {
      if (modifier?.source !== actor || modifier.key !== rescue || reason !== 'revived') return [];
      return counter(v, actor, rescue) < e1(4) ? [protect(v, modifier.holder)] :
        v.modifiers.filter(m => m.source === actor && m.key === rescue)
          .map((m): Effect => ({ kind: 'removeModifier', id: m.id, reason: 'completed' }));
    } },
    { kind: 'turnStarted', run({ actor: target }, v) {
      if (!target || !activeTrace(data, '1503102') || !allies(v).some(e => e.definition.id === target)) return [];
      const used = target === actor ? 0 : counter(v, actor, limit);
      const amount = Math.min(trace(data, '1503102', 0), trace(data, '1503102', 1) - used);
      return amount ? [award(v, data, amount), { kind: 'counter', entity: actor, key: limit, amount: used + amount, set: true }] : [];
    } },
    { kind: 'skillStarted', run({ actor: target, category }, v) {
      const charge = target && findModifier(v, actor, 'pearl/charge', target);
      return charge && category === 'ultimate' ? [{ kind: 'removeModifier', id: charge.id, reason: 'completed' },
        ...energyGain(v, { origin: 'talent', affected: actor, source: actor, amount: trace(data, '1503103', 0), scaling: 'fixed' })] : [];
    } },
    { kind: 'extraTurnStarted', run({ actor: target, request }, v) {
      if (!target || !request || !v.requests.some(r => r.id === request && r.label === extra)) return [];
      const scale = 1 + e2(1);
      return [{ kind: 'modifier', modifier: { id: request + '/temporary', key: temporary, source: actor, holder: target,
        stacks: param(ultimate, 6) * scale, name: '临时笑点' } },
      { kind: 'modifier', modifier: { id: request + '/echo', key: echo, source: actor, holder: target,
        stacks: param(ultimate, 7) * scale, name: '临时好活当赏' } }];
    } },
    { kind: 'extraTurnEnded', run({ actor: target, request }, v) {
      if (!request || !target) return [];
      const points = v.modifiers.find(m => m.source === actor && m.id === request + '/temporary');
      const bonus = v.modifiers.find(m => m.source === actor && m.id === request + '/echo');
      if (!points || !bonus) return [];
      const raised = ascended(v, data);
      const effects: Effect[] = [{ kind: 'removeModifier', id: points.id, reason: 'completed' },
        { kind: 'removeModifier', id: bonus.id, reason: 'completed' }];
      if (raised) effects.push({ kind: 'fieldResource', source: actor, key: punchline, reason: 'retained',
        amount: Math.floor(points.stacks! * param(raised, 2)) },
      { kind: 'modifier', modifier: { ...bonus, name: '好活当赏', id: request + '/retained', values: { retained: 1 },
        stacks: Math.floor(bonus.stacks! * param(raised, 1)), lifetime: { entity: target, turns: 2 } } });
      return effects;
    } },
  ],
  afterAttack(v, current, targets) {
    const steps: Step[] = [];
    const owner = current.actor;
    const pending = findModifier(v, actor, trigger, owner);
    const valid = targets.filter(t => (entity(v, t)?.hp ?? 0) > 0 && entity(v, t)?.definition.team === 'enemy');
    if (pending) {
      steps.push({ kind: 'removeModifier', id: pending.id, reason: 'completed' });
      if (valid.length) steps.push(add(v, owner, valid, pending.values!.ratio!, performance.name!, false));
    }
    const holder = model(v, actor)?.holder;
    if (valid.length && owner === actor && holder && elated(v, holder)) {
      steps.push(add(v, holder, valid, param(ultimate, 1), '深度学习'));
    }
    return steps;
  },
  hit({ attack, target }, v) {
    const ally = entity(v, target);
    const source = entity(v, attack.actor)?.definition;
    const penetration = source?.team === 'ally' && !source.battleEvent && model(v, actor) ? e6(0) : 0;
    if (!ally || ally.definition.team !== 'ally') return { penetration };
    const reduction = ally.hp <= ally.maxHp * param(talent, 0) ? param(talent, 3) : 0;
    const remaining = v.modifiers.find(m => m.id === echo + '/' + actor + '/permanent')?.stacks ?? 0;
    if (!remaining) return { reductions: reduction, penetration };
    const perPoint = param(talent, 4);
    return { reductions: reduction, penetration, damageBuffer: {
      fraction: param(talent, 1), capacity: remaining * perPoint,
      spend: amount => award(v, data, -amount / perPoint),
    } };
  },
  breakDamage({ actor: source }, v) {
    const applicant = entity(v, source)?.definition;
    return applicant?.team === 'ally' && !applicant.battleEvent && model(v, actor) ? { penetration: e6(0) } : {};
  },
  };
}
