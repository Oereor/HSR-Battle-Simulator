import { effectProbability } from '../break.js';
import { energyGain, resolveEnergyOwner } from '../energy.js';
import { availableEnemySlots, formationOccupants, formationPosition, isFormationTarget } from '../formation.js';
import { inputFingerprint } from '../replay-identity.js';
import type { EnemyData, SkillData } from '../scene-types.js';
import { isBroken } from '../toughness.js';
import type { BattleView, Effect, EntityProfile, Listener, Option, Skill, Step } from '../types.js';
import { aggroTargets } from './aggro.js';
import { buff, counter, duration, entity, findModifier, need, options, param } from './queries.js';
import { enemyDefinition, nextSummonGeneration, repeatEnemyAction } from './enemies.js';

const flag = 'AIFlag';
const charge = 'chargingAction';
const armor = 'MMonster_Heaven_StoneShield';
const ate = 'MMonster_W5_Eater_00_Skill02_Ate';
const full = 'MMonster_W5_Eater_00_Skill02_Eater';
const unstable = 'MCommon_Unstable';
const shake = 'MCommon_Shake';

function row(data: EnemyData, index: number) {
  const id = data.monsterId * 100 + index;
  const value = data.skills[id];
  if (!value?.name) throw new Error('缺少敌方技能 ' + id);
  return { ...value, name: value.name };
}

function set(actor: string, key: string, amount: number): Effect {
  return { kind: 'counter', entity: actor, key, amount, set: true };
}

function move(row: SkillData & { name: string }, plan: Skill['plan'], enemyAi?: Skill['enemyAi']): Skill {
  return { id: String(row.id), name: row.name, category: 'skill', plan, ...(enemyAi ? { enemyAi } : {}) };
}

function roll(row: SkillData, targets: (v: BattleView) => Option[], select: (target: string, v: BattleView) => Step[]): Step {
  return { kind: 'choose', label: row.name + '·目标', input: 'random', options: targets, select, onEmpty: () => [] };
}

function strike(skill: SkillData, owner: string, targets: string[], parts: number[] | 'sweep' = [1], ratio = param(skill, 0)): Step {
  if (!skill.element) throw new Error('缺少攻击属性 ' + skill.id);
  const hit = (group: string[], part: number) => ({
    targets: group, scaling: { stat: 'atk' as const, ratio: ratio * part }, crit: false,
    energyOnHit: need(skill.energy, String(skill.id)) * part,
  });
  return { kind: 'attack', attack: { actor: owner, category: 'skill', element: skill.element,
    label: skill.name!, hits: parts === 'sweep' ? targets.map(t => hit([t], 1)) : parts.map(part => hit(targets, part)) } };
}

function applyChance(row: SkillData, owner: string, target: string, success: (v: BattleView) => Step[]): Step {
  return { kind: 'chance', label: row.name + '·效果命中', probability: v => {
    const unit = entity(v, target);
    return unit?.hp && !unit.definition.immuneToDebuffs ? effectProbability(param(row, 1),
      v.stat(owner, 'effect_hit'), unit.definition.stats.effect_res ? v.stat(target, 'effect_res') : 0) : 0;
  }, success };
}

// One layer per completed attack, not per hit or additional damage segment.
export function armorBehavior(passive: SkillData): Required<Pick<EntityProfile, 'id' | 'listeners' | 'afterAttack' | 'afterAttackWhileDying'>> {
  const boss = passive.id === 401401211;
  const maximum = param(passive, 0);
  const cracked = param(passive, boss ? 2 : 5);
  const subsequent = param(passive, boss ? 5 : 3);
  const reward = (v: BattleView, owner: string, attacker: string) => {
    const recipient = resolveEnergyOwner(v, attacker);
    if (!recipient || entity(v, attacker)?.definition.team !== 'ally') return [];
    return energyGain(v, { origin: 'external', affected: attacker, source: owner, scaling: 'base',
      amount: (entity(v, recipient)?.definition.energyMax ?? 0) * param(passive, boss ? 3 : 4) });
  };
  const stack = (v: BattleView, owner: string, stacks: number) => buff(v, owner, armor, '战甲', owner, [], {
    stacks, dispellable: false, damageTaken: { reductions: stacks ? param(passive, boss ? 4 : 2) : 0 },
    ...(stacks === 1 ? { beforeLethalHit(next, attacker) {
      const mark = findModifier(next, owner, armor, owner);
      if (!mark || entity(next, attacker)?.definition.team !== 'ally') return [];
      return [{ kind: 'removeModifier', id: mark.id, reason: 'armorBroken' }, ...reward(next, owner, attacker)];
    } } : {}),
  });
  return {
    id: 'stone-shield', afterAttackWhileDying: boss,
    listeners: owner => [
      { kind: 'phaseStarted', run: (e, v) => boss && e.target === entity(v, owner)?.definition.hpOwner
        ? [stack(v, owner, maximum)] : [] },
      { kind: 'entitySpawned', run: (e, v) => e.target === owner ? [stack(v, owner, maximum)] : [] },
      { kind: 'turnEnded', run(e, v) {
        const unit = entity(v, owner);
        return e.actor === owner && unit && !(boss && findModifier(v, owner, 'nikadory-shield', owner)) && !isBroken(unit) && !v.modifiers.some(m => m.holder === owner && m.blocksAction)
          && findModifier(v, owner, armor, owner)?.stacks !== maximum ? [stack(v, owner, maximum)] : [];
      } },
    ],
    afterAttack(v, attack, targets, owner) {
      if (!targets.includes(owner) || entity(v, attack.actor)?.definition.team !== 'ally'
        || !findModifier(v, owner, armor, owner)) return [];
      // An earlier target's crack damage can remove the owner and its armor.
      return [{ kind: 'compute', run: current => {
        const count = findModifier(current, owner, armor, owner)?.stacks;
        if (count === undefined) return [];
        const effects: Step[] = [];
        if (count === 1) {
          effects.push(...reward(current, owner, attack.actor),
            { kind: 'advanceBatch', targets: [{ entity: owner, ratio: -param(passive, 1) }] });
        }
        if (count > 0 && entity(current, owner)?.hp) effects.push(stack(current, owner, count - 1));
        if (count <= 1) effects.push({ kind: 'fixedDamage', source: owner, target: owner,
          amount: current.stat(owner, 'hp') * (count ? cracked : subsequent), excludeFromTotal: !boss, includeOverkill: boss });
        return effects;
      } }];
    },
  };
}

function summon(v: BattleView, owner: string, soldier: EnemyData): Step[] {
  const generation = nextSummonGeneration(v, soldier, owner);
  const group = formationOccupants(v.entities, 'enemy');
  const center = group.findIndex(unit => unit.definition.id === owner);
  const position = formationPosition(group[center]!.definition);
  const occupied = group.map(u => u.definition.slot);
  const capacity = v.enemyCapacity ?? 5;
  const slots = Array.from({ length: capacity }, (_, i) => i + 1).filter(slot => !occupied.includes(slot));
  const spawn = (slot: number, i: number, side: number): Step => {
    const next = group[center + side];
    const p = next ? (position + formationPosition(next.definition)) / 2 : position + side;
    return { kind: 'spawn', entity: {
      ...enemyDefinition(soldier, slot, soldier.id + '/' + v.revision + '/' + i, owner, generation), position: p,
    } };
  };
  const free = availableEnemySlots(v.entities, capacity);
  if (free === 1) return [{ kind: 'choose', input: 'random', label: '先锋·召唤位置',
    options: () => [{ id: 'before', label: '先锋前' }, { id: 'after', label: '先锋后' }],
    select: choice => [spawn(slots[0]!, 0, choice === 'before' ? -1 : 1)] }];
  return slots.slice(0, Math.min(2, free)).map((slot, i) => spawn(slot, i, i === 0 ? -1 : 1));
}

function sweepTargets(v: BattleView, fromLeft: boolean) {
  const group = formationOccupants(v.entities, 'ally');
  const ordered = fromLeft ? group : group.toReversed();
  const live = ordered.filter(isFormationTarget);
  const center = ordered.indexOf(live[1] ?? live[0]!);
  return ordered.slice(Math.max(center - 1, 0), center + 2).filter(isFormationTarget).map(u => u.definition.id);
}

function claymore(data: EnemyData, soldier: EnemyData): EntityProfile {
  const actor = data.id;
  const protection = armorBehavior(row(data, 6));
  const sequence = (v: BattleView) => counter(v, actor, flag) || 1;
  const clear = (v: BattleView): Effect[] => {
    const mark = findModifier(v, actor, charge, actor);
    return [set(actor, charge, 0), set(actor, flag, 1),
      ...(mark ? [{ kind: 'removeModifier' as const, id: mark.id, reason: 'chargeEnd' }] : [])];
  };
  const intended = (v: BattleView) => {
    const phase = sequence(v);
    return phase === 3 && counter(v, actor, 'extraActionTurn') !== entity(v, actor)?.turns ? 1 : phase;
  };
  const skills = [1, 2, 3, 4, 5].map(n => {
    const skill = row(data, n);
    return {
      ...move(skill, v => {
        if (n === 5) return [set(actor, flag, 2), ...summon(v, actor, soldier)];
        if (n === 3) return [set(actor, flag, 4), set(actor, charge, 1), buff(v, actor, charge, skill.name, actor, [])];
        if (n === 4) {
          const summons = v.entities.filter(t => t.definition.summoner === actor && isFormationTarget(t)).slice(0, 2);
          const targets = options(v, 'ally').map(t => t.id);
          const ratio = (param(skill, 0) + param(skill, 2) * summons.length) / targets.length;
          return [strike(skill, actor, targets, [1], ratio), ...clear(v),
            { kind: 'compute', run: next => targets.filter(t => entity(next, t)?.hp).map(t =>
              buff(next, actor, 'claymore-vulnerable', '易伤', t, [], { values: { debuff: 1 },
                damageTaken: { vulnerabilities: param(skill, 1) / targets.length },
                lifetime: duration(next, t, param(skill, 3)) })) },
            ...summons.map((t): Effect => ({ kind: 'adjustHp', source: actor, target: t.definition.id, amount: -t.hp }))];
        }
        const next = sequence(v) === 3 ? 3 : n === 1 ? 5 : 3;
        const targets = sweepTargets(v, n === 1);
        return [set(actor, flag, next), strike(skill, actor, targets, 'sweep')];
      }, v => intended(v) === n),
      legal: (v: BattleView) => (n === 4) === !!counter(v, actor, charge),
    };
  });
  return {
    behaviors: [protection], id: actor, inputKey: inputFingerprint({ data, soldier }), autoSelectSkill: true, skills,
    listeners: owner => [repeatEnemyAction(owner), {
      kind: 'toughnessBroken', run: (event, v) => event.target === actor && event.breakLayer !== 'extra'
        && counter(v, actor, charge) ? clear(v) : [],
    }],
  };
}

function strongman(data: EnemyData): EntityProfile {
  const skill = row(data, 1);
  const install = (v: BattleView, actor: string, target: string): Effect[] => {
    if (!entity(v, target)?.hp || v.modifiers.some(m => m.holder === target && [unstable, shake].includes(m.key))) return [];
    return [buff(v, actor, unstable, '震荡', target, [], {
      values: { debuff: 1 }, lifetime: duration(v, target, param(skill, 2)),
      listeners: [{ kind: 'attackEnded', run(e, next) {
        const unit = entity(next, target);
        if (!unit?.hp || !e.targets?.includes(target)) return [];
        const mark = findModifier(next, actor, unstable, target);
        if (!mark) return [];
        const remove: Effect = { kind: 'removeModifier', id: mark.id, reason: 'shock' };
        if (unit.definition.immuneToControl || next.modifiers.some(m => m.holder === target && m.immuneToControl)) return [remove];
        return [remove, { kind: 'modifier', modifier: {
          id: [actor, shake, target, next.revision].join('/'), source: actor, holder: target, name: '强烈震荡', key: shake,
          values: { debuff: 1, control: 1 }, blocksAction: true, lifetime: duration(next, target, 1),
        } }, { kind: 'advanceBatch', targets: [{ entity: target, ratio: -param(skill, 3) }] }];
      } }],
    })];
  };
  return { id: data.id, inputKey: inputFingerprint(data), autoSelectSkill: true, behaviors: [armorBehavior(row(data, 2))],
    skills: [move(skill, (_, actor) => [roll(skill, v => aggroTargets(v, actor), target => [
      strike(skill, actor, [target]),
      { kind: 'compute', run: v => findModifier(v, actor, armor, actor)?.stacks
        ? [applyChance(skill, actor, target, next => install(next, actor, target))] : install(v, actor, actor) },
    ])])] };
}

function eater(data: EnemyData): EntityProfile {
  const owner = data.id;
  const bite = row(data, 1);
  const devour = row(data, 2);
  const reward = row(data, 3);
  const feast = row(data, 4);
  const maximum = param(devour, 3);
  if (!Number.isSafeInteger(maximum) || maximum < 1) throw new Error('吞噬层数上限无效');
  const hpRatio = param(devour, 0);
  const state = (v: BattleView) => findModifier(v, owner, full, owner);
  const swallowed = (v: BattleView) => v.modifiers.find(m => m.source === owner && m.key === ate);
  const candidates = (v: BattleView) => aggroTargets(v, owner, true)
    .filter(t => !v.modifiers.some(m => m.holder === t.id && m.key === ate));
  const intended = (v: BattleView) => counter(v, owner, flag) !== 2 ? 1 : state(v) || !candidates(v).length ? 4 : 2;

  function penalty(v: BattleView, target: string, amount: number, fraction: number, blocked: number): Effect {
    return buff(v, owner, ate, '吞噬', target, [
      { stat: 'atk', operation: 'whiteRatio', amount: -amount * fraction / v.stat(target, 'atk', 'white') },
    ], { dispellable: false, hpRecoveryBlockedRatio: blocked, inspection: { kind: 'other', recipients: [target] } });
  }

  function satiated(v: BattleView, target: string, amount: number, count: number): Effect {
    const fraction = count / maximum;
    return buff(v, owner, full, '饱腹', owner, [
      { stat: 'atk', operation: 'whiteRatio', amount: param(devour, 4) * fraction },
    ], {
      stacks: count, values: { stolen: amount }, dispellable: false, inspection: { kind: 'other', recipients: [owner] },
      onRemove(_, next) {
        const mark = swallowed(next);
        const reset = [set(owner, flag, 1), set(owner, 'stolen-attack', 0)];
        if (!mark || !entity(next, mark.holder)?.hp) return reset;
        return [...reset, { kind: 'removeModifier', id: mark.id, reason: 'release' },
          { kind: 'heal', source: owner, target, scaling: 'base', amount: next.stat(target, 'hp') * hpRatio * fraction }];
      },
    });
  }

  // Skill02 applies LoseAttack once. Ate_Sub updates BlackBlood from the
  // current layer, then the final stack request fills the remaining capacity.
  function swallow(v: BattleView, target: string): Step[] {
    const amount = Math.min(v.stat(target, 'atk', 'white') * param(devour, 1), param(devour, 2));
    const mark = penalty(v, target, amount, 1, 0);
    if (mark.kind !== 'modifier') throw new Error('缺少吞噬状态');
    const active = (next: BattleView) => entity(next, owner)?.hp && swallowed(next)?.id === mark.modifier.id;
    const steps: Step[] = [mark];
    for (let layer = 1; layer <= maximum; layer++) {
      steps.push({ kind: 'compute', run: next => active(next) ? [{
        kind: 'modifier', modifier: { ...mark.modifier, hpRecoveryBlockedRatio: hpRatio * layer / maximum },
      }] : [] });
    }
    steps.push({ kind: 'compute', run: next => active(next) ?
      [set(owner, 'stolen-attack', amount), satiated(next, target, amount, maximum)] : [] });
    return steps;
  }

  function release(v: BattleView, attacker: string | undefined, reason: string, stolen?: number): Effect[] {
    const mark = state(v);
    const amount = stolen ?? mark?.values?.stolen;
    const clear: Effect[] = mark ? [{ kind: 'removeModifier', id: mark.id, reason }] : [];
    const recipient = attacker && entity(v, attacker);
    if (!attacker || !recipient || recipient.definition.team !== 'ally' || !recipient.hp || amount === undefined) return clear;
    return [...clear, { kind: 'enqueue', request: {
      kind: 'ability', label: reward.name, actor: owner, actorPolicy: 'present', priority: 'chain',
      eligible: next => !!entity(next, attacker)?.hp,
      steps: [{ kind: 'compute', run: next => [buff(next, attacker, 'eater-reward', '攻击提高', attacker, [{
        stat: 'atk', amount: amount * param(reward, 0), converted: true,
      }], { lifetime: duration(next, attacker, param(reward, 1)) })] }],
    } }];
  }

  const listeners: Listener[] = [
    repeatEnemyAction(owner),
    { kind: 'attackEnded', run(event, v) {
      const mark = state(v);
      const victim = swallowed(v)?.holder;
      if (!event.actor || !mark || !victim || !event.targets?.includes(owner) ||
          entity(v, event.actor)?.definition.team !== 'ally') return [];
      const count = need(mark.stacks, full) - 1;
      if (!count) return release(v, event.actor, 'releasedByAttack');
      const amount = need(mark.values?.stolen, full);
      return [penalty(v, victim, amount, count / maximum, hpRatio * count / maximum), satiated(v, victim, amount, count),
        { kind: 'heal', source: owner, target: victim, scaling: 'base', amount: v.stat(victim, 'hp') * hpRatio / maximum }];
    } },
    { kind: 'toughnessBroken', run: (event, v) => event.target === owner && event.breakLayer !== 'extra'
      ? release(v, event.actor, 'releasedByBreak') : [] },
    { kind: 'entityDied', run: (event, v) => event.target === owner && counter(v, owner, 'stolen-attack')
      ? release(v, event.actor, 'releasedByDeath', counter(v, owner, 'stolen-attack')) : [] },
    { kind: 'modifierRemoved', run(event, v) {
      if (event.modifier?.source !== owner || event.reason !== 'holderDied') return [];
      return event.modifier.key === ate ? release(v, undefined, 'victimDied') : [];
    } },
  ];
  return {
    id: owner, autoSelectSkill: true, inputKey: inputFingerprint(data), listeners: () => listeners,
    skills: [
      move(bite, () => [set(owner, flag, 2), roll(bite, v => aggroTargets(v, owner), target => [
        strike(bite, owner, [target], [0.3, 0.7]),
        applyChance(bite, owner, target, next => [buff(next, owner, 'MCommon_DefenceRatioDown', '防御降低', target, [
          { stat: 'def', amount: -param(bite, 2), operation: 'whiteRatio' },
        ], { lifetime: duration(next, target, param(bite, 3)), values: { debuff: 1 } })]),
      ])], v => intended(v) === 1),
      { ...move(devour, () => [set(owner, flag, 1), roll(devour, candidates, (target, v) => swallow(v, target))],
      v => intended(v) === 2), legal: (v: BattleView) => !state(v) && candidates(v).length > 0 },
      move(feast, v => [set(owner, flag, 1), strike(feast, owner, options(v, 'ally').map(t => t.id),
        Array.from({ length: 8 }, () => 1 / 8))], v => intended(v) === 4),
    ],
  };
}

export function acheronEnemyProfile(data: EnemyData, soldier?: EnemyData): EntityProfile {
  if (data.monsterId === 4013010 && soldier) return claymore(data, soldier);
  if (data.monsterId === 5023020) return eater(data);
  if (data.monsterId === 4012010) return strongman(data);
  throw new Error(`缺少天谴先锋绑定 ${data.id}`);
}

export function acheronFirstWave(enemies: readonly EnemyData[], summons: readonly EnemyData[]) {
  const [vanguard, devourer] = enemies;
  const [soldier] = summons;
  if (vanguard?.monsterId !== 4013010 || devourer?.monsterId !== 5023020 || soldier?.monsterId !== 4012010 ||
      enemies.length !== 2 || summons.length !== 1) throw new Error('漆黑残响节点二第一波配置不匹配');
  return { entities: enemies.map((e, i) => enemyDefinition(e, i + 1)),
    profiles: [acheronEnemyProfile(vanguard, soldier), acheronEnemyProfile(devourer), acheronEnemyProfile(soldier)] };
}
