import { isImmediateBreak } from '../../../damage/special.js';
import { energyGain } from '../../energy.js';
import { formationPosition, isFormationTarget } from '../../formation.js';
import { isLiving } from '../../lifecycle.js';
import type { PlayerData, SkillData } from '../../scene-types.js';
import { hasWeakness } from '../../toughness.js';
import type { BattleView, Effect, EntityProfile, Hit, Listener, Option, Step } from '../../types.js';
import { activeTrace, buff, counter, duration, energyMax, entity, findModifier, living, modifierId, options, param, rank, skill, trace } from '../queries.js';
import { attack, basic, grantEnergy } from '../skill-steps.js';

const actions = 'fuyuan-actions';
const generation = 'fuyuan-generation';
const cooldown = 'MAvatar_Lingsha_00_PointB3_CD';
const befog = 'MAvatar_Lingsha_BreakDamageUp';
const e1Efficiency = 'MAvatar_Lingsha_00_Rank01_Listen';
const e1Defense = 'MAvatar_Lingsha_Rank01_PassiveStackProperty';
const e2BreakEffect = 'MAvatar_Lingsha_Rank02_BreakDamageAttackRatio';

function companion(view: BattleView, owner: string) {
  return view.entities.find(({ definition, hp, departed }) =>
    definition.profile === 'fuyuan' && definition.summoner === owner && hp > 0 && !departed);
}

export function lingshaPassive(data: PlayerData): Step[] {
  const owner = data.id;
  const steps: Step[] = data.eidolon >= 1 ? [{ kind: 'compute', run: view => [
    buff(view, owner, e1Efficiency, '灵砂·星魂一', owner,
      [{ stat: 'break_efficiency', amount: rank(data, '122201', 1) }]),
  ] }] : [];
  if (!activeTrace(data, '1222101')) return steps;
  const key = 'MAvatar_Lingsha_PointB1_OnListen';
  return [...steps, { kind: 'compute', run: view => {
    const instanceId = modifierId(view, owner, key, owner);
    const source = { instanceId, effectId: key, entity: owner };
    const effect = { entity: owner, stat: 'break_dmg', view: 'convertible' } as const;
    return [buff(view, owner, key, '朱燎', owner, [], { live: [
      { id: instanceId + '/atk', source, stage: 'conversion', target: { entity: owner, stat: 'atk' },
        reads: [effect, { entity: owner, stat: 'atk', view: 'white' }],
        evaluate: ([be, white]) => white! * Math.min(be! * trace(data, '1222101', 0), trace(data, '1222101', 2)) },
      { id: instanceId + '/heal', source, stage: 'conversion', target: { entity: owner, stat: 'heal_rate' },
        reads: [effect], evaluate: ([be]) => Math.min(be! * trace(data, '1222101', 1), trace(data, '1222101', 3)) },
    ] })];
  } }];
}

function summon(data: PlayerData): Step {
  const row = skill(data, 'talent');
  return { kind: 'compute', run: view => {
    const owner = entity(view, data.id);
    if (!owner?.hp || owner.departed) return [];
    const current = companion(view, data.id);
    const id = current?.definition.id ?? `fuyuan:${counter(view, data.id, generation) + 1}`;
    const effects: Effect[] = [];
    if (!current) effects.push(
      { kind: 'counter', entity: data.id, key: generation, amount: 1 },
      { kind: 'spawn', entity: {
        id, name: '浮元', profile: 'fuyuan', summoner: data.id, team: 'ally', slot: owner.definition.slot,
        level: data.level, element: 'fire', battleEvent: true, selectable: false, occupiesFormation: false,
        immuneToDebuffs: true, immuneToControl: true,
        stats: { hp: { mode: 'total', effective: 1 }, spd: { mode: 'total', effective: param(row, 0) } },
      } },
    );
    effects.push({ kind: 'counter', entity: id, key: actions, amount: param(row, 6),
      max: param(row, 4), resource: { source: data.id } });
    return [{ kind: 'batch', effects }];
  } };
}

function applyBefog(data: PlayerData, turns: number): Step {
  return { kind: 'compute', run: view => options(view, 'enemy').map(({ id }) =>
    buff(view, data.id, befog, '醇醉', id, [], { values: { debuff: 1 }, lifetime: duration(view, id, turns) })) };
}

export function lingshaOpening(data: PlayerData): Step[] {
  return [applyBefog(data, param(skill(data, 'technique'), 0)), summon(data)];
}

function heal(data: PlayerData, row: SkillData, index: number): Step {
  // A prior recipient can change the caster's speed and thus Giant Tree's healing bonus.
  return { kind: 'compute', run: view => living(view, 'ally').filter(isFormationTarget).map(({ definition }): Step => ({
    kind: 'compute', run: next => [{
      kind: 'heal', source: data.id, target: definition.id, scaling: 'base',
      amount: next.stat(data.id, 'atk') * param(row, index) + param(row, index + 1),
    }],
  })) };
}

function cast(data: PlayerData, view: BattleView, ultimate: boolean): Step[] {
  const type = ultimate ? 'ultimate' : 'skill';
  const row = skill(data, type);
  return [
    ...(ultimate && data.eidolon >= 2 ? [{ kind: 'compute' as const, run: (current: BattleView) =>
      options(current, 'ally').map(({ id }) => buff(current, data.id, e2BreakEffect, '灵砂·星魂二',
        id, [{ stat: 'break_dmg', amount: rank(data, '122202', 0) }],
        { lifetime: duration(current, id, rank(data, '122202', 1)) })) }] : []),
    ...(ultimate ? [applyBefog(data, param(row, 4))] : []),
    attack(data.id, row, type, options(view, 'enemy').map(t => t.id), { aoe: true }),
    ...(!ultimate ? [summon(data)] : []),
    heal(data, row, 1),
    { kind: 'compute', run: next => {
      const rabbit = companion(next, data.id);
      return rabbit ? [{ kind: 'advanceBatch', targets: [
        { entity: rabbit.definition.id, ratio: param(row, ultimate ? 5 : 3) },
      ] }] : [];
    } },
    ...grantEnergy(data.id, row),
  ];
}

// Re-evaluate CurrentStance and HP after the area hit. The last native fallback includes limbo.
function extraTargets(view: BattleView, original: readonly Option[]): readonly Option[] {
  const alive = options(view, 'enemy');
  const fire = alive.filter(t => hasWeakness(view, t.id, 'fire'));
  const intact = fire.filter(t => (entity(view, t.id)?.toughness ?? 0) > 0);
  return intact.length ? intact : fire.length ? fire : alive.length ? alive : original;
}

function bounce(original: readonly Option[], label: string, ratio: number, toughness: number): Hit {
  return {
    targets: [], presentation: { pattern: 'bounce' },
    randomTarget: { label, options: view => extraTargets(view, original) },
    scaling: { stat: 'atk', ratio }, toughness,
  };
}

function followUp(data: PlayerData, actor: string, emergency: boolean): Effect {
  const row = skill(data, 'talent');
  const label = emergency ? '浮元·遗爇' : '浮元·追加攻击';
  const steps: Step[] = [];
  if (emergency) steps.push({ kind: 'compute', run: view => [
    buff(view, data.id, cooldown, '遗爇', data.id, [], {
      lifetime: { ...duration(view, data.id, trace(data, '1222103', 1)), boundary: 'start' },
    }),
  ] });
  steps.push(
    { kind: 'compute', run: view => {
      const enemies = options(view, 'enemy');
      const toughness = row.toughness?.[1] ?? 0;
      const rankBounces = data.eidolon >= 6 ? Array.from({ length: rank(data, '122206', 1) }, () =>
        bounce(enemies, '浮元·星魂追加目标', rank(data, '122206', 2), rank(data, '122206', 3) * 3)) : [];
      return [{ kind: 'attack', attack: { actor: data.id, label, element: 'fire', category: 'followUp',
        deferDefeat: true, allowDepletedTarget: true, hits: [
          { targets: enemies.map(t => t.id), presentation: { pattern: 'aoe' }, scaling: { stat: 'atk', ratio: param(row, 1) }, toughness },
          bounce(enemies, '浮元·额外目标', param(row, 7), toughness),
          ...rankBounces,
        ] } }];
    } },
    { kind: 'compute', run: view => options(view, 'ally').flatMap(({ id }) =>
      view.modifiers.toReversed().filter(m => m.holder === id && m.values?.debuff === 1 && m.dispellable !== false)
        .slice(0, param(row, 5)).map((m): Effect => ({ kind: 'removeModifier', id: m.id, reason: 'dispelled' }))) },
    heal(data, row, 2),
    ...(data.eidolon >= 4 ? [{ kind: 'compute' as const, run: (view: BattleView): Effect[] => {
      const target = living(view, 'ally').filter(isFormationTarget).toSorted((a, b) => a.hp - b.hp ||
        formationPosition(a.definition) - formationPosition(b.definition))[0];
      return target ? [{ kind: 'heal', source: data.id, target: target.definition.id, scaling: 'base',
        amount: view.stat(data.id, 'atk') * rank(data, '122204', 0) }] : [];
    } }] : []),
    { kind: 'compute', run: view => counter(view, actor, actions) === 0
      ? [{ kind: 'depart', entity: actor, reason: '浮元行动次数耗尽' }] : [] },
  );
  return { kind: 'enqueue', request: {
    kind: 'followUp', actor, label, steps, acrossWave: 'retain',
    eligible: view => !!entity(view, data.id)?.hp && (!emergency || !controlled(view, data.id)),
  } };
}

function controlled(view: BattleView, owner: string): boolean {
  return view.modifiers.some(m => m.holder === owner && m.blocksAction);
}

function listeners(data: PlayerData): Listener[] {
  return [
    ...(data.eidolon >= 1 ? [{ kind: 'toughnessChanged', run(event, view) {
      const effect = event.reason === 'restored' && event.target && findModifier(view, data.id, e1Defense, event.target);
      return effect ? [{ kind: 'removeModifier', id: effect.id, reason: '韧性恢复' }] : [];
    } } satisfies Listener] : []),
    { kind: 'turnStarted', run(event, view) {
      const actor = companion(view, data.id)?.definition.id;
      if (!actor || actor !== event.actor) return [];
      return [
        { kind: 'counter', entity: actor, key: actions, amount: -1, resource: { source: actor } },
        followUp(data, actor, false),
      ];
    } },
    { kind: 'hpChanged', run(event, view) {
      if (!activeTrace(data, '1222103') || !event.target || (event.amount ?? 0) >= 0 ||
          entity(view, event.target)?.definition.team !== 'ally' || controlled(view, data.id) ||
          findModifier(view, data.id, cooldown, data.id)) return [];
      const actor = companion(view, data.id)?.definition.id;
      if (!actor || view.requests.some(r => r.actor === actor && r.stage !== 'executing')) return [];
      const threshold = trace(data, '1222103', 0);
      return living(view, 'ally').some(member => isFormationTarget(member) && member.hp <= member.maxHp * threshold)
        ? [followUp(data, actor, true)] : [];
    } },
  ];
}

export function lingshaProfiles(data: PlayerData): EntityProfile[] {
  const standard = skill(data, 'skill');
  const ultimate = skill(data, 'ultimate');
  const vulnerability = param(ultimate, 3);
  const resistance = (view: BattleView, target: string) =>
    data.eidolon >= 6 && entity(view, target)?.definition.team === 'enemy' && companion(view, data.id)
      ? rank(data, '122206', 0) : 0;
  return [{
    id: data.id, listeners: () => listeners(data),
    hit: ({ target }, view) => ({ resistanceReduction: resistance(view, target) }),
    beforeBreakDamage({ target, kind }, view) {
      const defender = entity(view, target);
      if (data.eidolon < 1 || kind !== 'direct' || !defender || defender.definition.team !== 'enemy' || !isLiving(defender))
        return [];
      const parent = findModifier(view, data.id, e1Efficiency, data.id);
      return parent ? [buff(view, data.id, e1Defense, '灵砂·星魂一', target,
        [{ stat: 'def', amount: -rank(data, '122201', 0), operation: 'whiteRatio' }],
        { parent: parent.id, values: { debuff: 1 } })] : [];
    },
    breakDamage({ target, kind }, view) {
      const defender = entity(view, target);
      // Chain settlement can calculate a direct break after the same hit depletes HP. Such a target cannot hold a new modifier.
      const depletedBreak = data.eidolon >= 1 && kind === 'direct' && defender?.definition.team === 'enemy' &&
        defender.lifecycle === 'depleted' && !findModifier(view, data.id, e1Defense, target);
      return {
        resistanceReduction: resistance(view, target),
        ...(isImmediateBreak(kind) && findModifier(view, data.id, befog, target) ? { vulnerabilities: vulnerability } : {}),
        ...(depletedBreak ? { defenseReduction: rank(data, '122201', 0) } : {}),
      };
    },
    inspection(owner, subject, view) {
      const rabbit = companion(view, owner)?.definition.id;
      const effect = findModifier(view, owner, befog, subject);
      return {
        parameters: effect ? [{ modifier: effect.id, values: { breakVulnerability: vulnerability } }] : [],
        resources: subject === owner || subject === rabbit ? [{
          id: actions, name: '浮元行动次数', holder: rabbit ?? owner, value: rabbit ? counter(view, rabbit, actions) : 0,
          max: param(skill(data, 'talent'), 4), display: 'integer',
        }] : [],
      };
    },
    skills: [
      basic(data, undefined, 'atk', 0, (view, actor) => energyGain(view, {
        origin: 'talent', affected: actor, amount: trace(data, '1222102', 0), scaling: 'base',
      })),
      { id: 'skill', category: 'skill', name: standard.name ?? '识烟飞彩',
        legal: view => view.points >= (standard.cost ?? 0),
        pay: (_view, actor) => [{ kind: 'points', actor, amount: -(standard.cost ?? 0) }],
        plan: view => cast(data, view, false) },
      { id: 'ultimate', category: 'ultimate', name: ultimate.name ?? '幔亭缭霞',
        energyCost: energyMax(data), plan: view => cast(data, view, true) },
    ],
  }, { id: 'fuyuan', naturalActionByRequest: true, skills: [] }];
}
