import { clearRally, rallyAmount, rallyListener } from './rally.js';
import { availableEnemySlots, formationOccupants, isFormationTarget } from '../formation.js';
import { isLiving } from '../lifecycle.js';
import { inputFingerprint } from '../replay-identity.js';
import type { EnemyData } from '../scene-types.js';
import { isBroken } from '../toughness.js';
import type { BattleView, Effect, EntityProfile, Skill, Step } from '../types.js';
import { buff, cleanDebuffs, counter, duration, entity, findModifier, need, options, param } from './queries.js';
import { enemyDefinition, nextSummonGeneration, repeatEnemyAction, type BoundEnemyData } from './enemies.js';

const sequence = 'AIFlag';
const charge = 'chargingAction';
const set = (entity: string, key: string, amount: number): Effect => ({ kind: 'counter', entity, key, amount, set: true });
const skill = (data: EnemyData, id: number) => {
  const row = data.skills[id];
  if (!row?.name) throw new Error('缺少敌方技能 ' + id);
  return { ...row, name: row.name };
};

// Ally formation positions already run from the leftmost (slot 4) to the rightmost (slot 1).
function sweepTargets(view: BattleView, fromLeft: boolean) {
  const group = formationOccupants(view.entities, 'ally');
  return (fromLeft ? group : group.toReversed()).slice(0, 3).filter(isFormationTarget);
}

function strike(v: BattleView, actor: string, data: EnemyData, id: number): Step {
  const row = skill(data, id);
  if (!row.element) throw new Error('缺少攻击属性 ' + id);
  const sweep = id === 501301001 || id === 501301002;
  const targets = (sweep ? sweepTargets(v, id === 501301001) : formationOccupants(v.entities, 'ally').filter(isFormationTarget))
    .map(e => e.definition.id);
  const parts = id === 403303004 ? [0.55, 0.15, 0.15, 0.15] : [1];
  return { kind: 'attack', attack: { actor, category: 'skill', label: row.name, element: row.element,
    hits: parts.flatMap((part, i) => (sweep || (id === 403303004 && !i) ? targets.map(t => [t]) : [targets]).map(ids => ({
      targets: ids, scaling: { stat: 'atk' as const, ratio: param(row, 0) * part }, crit: false,
      ...(id === 403303004 && !i ? { flat: rallyAmount(v, ids[0]!) * param(row, 1) * part } : {}),
      energyOnHit: need(row.energy, row.name) * part,
    }))) } };
}

function summon(v: BattleView, boss: BoundEnemyData, archer: EnemyData): Step[] {
  const row = skill(boss, 403303002);
  const generation = nextSummonGeneration(v, archer, boss.id);
  const occupied = formationOccupants(v.entities, 'enemy').map(e => e.definition.slot);
  const right = Math.max(...occupied);
  const left = Math.min(...occupied);
  const capacity = v.enemyCapacity ?? 5;
  const free = Array.from({ length: capacity }, (_, i) => i + 1).filter(slot => !occupied.includes(slot));
  const count = Math.min(2, availableEnemySlots(v.entities, v.enemyCapacity));
  const slots = boss.occurrenceId === undefined
    ? Array.from({ length: count }, (_, i) => right + i + 1 <= 5 ? right + i + 1 : left - (right + i + 1 - 5))
    : [...free.filter(slot => slot > right), ...free.filter(slot => slot < left).reverse(),
      ...free.filter(slot => slot > left && slot < right)].slice(0, count);
  return slots.map((slot, i) => {
    const shadow = { ...archer, atk: archer.atk * param(row, 1), hp: archer.hp * param(row, 0) };
    return { kind: 'spawn', entity: { ...enemyDefinition(shadow, slot, archer.id + '/' + v.revision + '/' + i, boss.id, generation),
      natural: false } };
  });
}

function archerCanAttack(view: BattleView, id: string): boolean {
  const actor = entity(view, id);
  return !!actor && isLiving(actor) && !isBroken(actor) && !view.modifiers.some(modifier =>
    modifier.holder === id && (modifier.blocksAction || modifier.values?.control === 1));
}

function elite(data: EnemyData, archer?: EnemyData): EntityProfile {
  const owner = data.id;
  const state = (v: BattleView) => counter(v, owner, sequence) || 1;
  const index = (v: BattleView) => {
    const phase = state(v);
    if (archer) {
      if (phase === 2 && availableEnemySlots(v.entities, v.enemyCapacity) < 2) return 1;
      return need([1, 2, 1, 3, 4][phase - 1], '狮鹫行动');
    }
    if (phase > 2) return phase;
    return sweepTargets(v, phase === 1).length ? phase : 3 - phase;
  };
  const clear = (v: BattleView): Effect[] => {
    const mark = findModifier(v, owner, charge, owner);
    return [set(owner, charge, 0), ...(mark ? [{ kind: 'removeModifier' as const, id: mark.id, reason: 'chargeEnd' }] : [])];
  };
  const skills = Array.from({ length: archer ? 4 : 5 }, (_, i): Skill => {
    const n = i + 1;
    const row = skill(data, data.monsterId * 100 + n);
    return {
      id: String(row.id), name: row.name, category: 'skill',
      legal: v => (n === 4) === !!counter(v, owner, charge) &&
        (!archer || n !== 2 || availableEnemySlots(v.entities, v.enemyCapacity) >= 2),
      enemyAi: v => index(v) === n,
      plan(v) {
        const next = archer ? (n === 1 ? (state(v) === 1 ? 2 : state(v) === 2 ? 3 : 4) : n === 2 ? 3 : n === 3 ? 5 : 1)
          : need([3, 5, 4, 2, 1][n - 1], '狂徒行动');
        const start = [set(owner, sequence, next)];
        if (n === 3) return [...start, set(owner, charge, 1), buff(v, owner, charge, row.name, owner, [])];
        if (archer && n === 2) return [...start, ...summon(v, data, archer)];
        if (n === 5) return [...start, ...options(v, 'enemy').filter(t => t.id !== owner).map(t =>
          buff(v, owner, 'rock-speed', row.name, t.id, [{ stat: 'spd', operation: 'whiteRatio', amount: param(row, 0) }],
            { lifetime: duration(v, t.id, param(row, 4)) }))];
        return [...start, ...(n === 4 ? clear(v) : []), strike(v, owner, data, row.id),
          ...(archer && n === 4 ? [{ kind: 'compute' as const, run: (current: BattleView) =>
            options(current, 'ally').flatMap(t => clearRally(current, t.id)) }] : [])];
      },
    };
  });
  return {
    id: owner, inputKey: inputFingerprint({ data, archer: archer ?? null }), skills, autoSelectSkill: true,
    inspection: (_, holder, v) => {
      const amount = archer ? rallyAmount(v, holder) : 0;
      return amount > 0 ? { resources: [{ id: 'rally', name: '侵蚀', holder, value: amount }] } : {};
    },
    listeners: () => [
      repeatEnemyAction(owner),
      ...(archer ? [rallyListener(owner, skill(data, 403303001), 1, '403303001')] : []),
      { kind: 'toughnessBroken', run(event, v) {
        if (event.target !== owner || event.breakLayer === 'extra') return [];
        if (!archer && !counter(v, owner, charge)) return [];
        return [...clear(v), set(owner, sequence, archer ? (state(v) <= 2 ? 1 : 3) : 2)];
      } },
      { kind: 'entityDied', run(event, v) {
        if (!archer || !event.target || entity(v, event.target)?.definition.summoner !== owner || !entity(v, owner)?.hp) return [];
        return [{ kind: 'loseHp', source: event.target, target: owner, amount: data.hp * param(skill(data, 403303002), 2) }];
      } },
      { kind: 'attackEnded', run(event, v) {
        if (!archer || event.actor !== owner) return [];
        return v.entities.filter(e => e.definition.summoner === owner && e.definition.monsterId === archer.monsterId
          && isLiving(e)).map(({ definition: { id } }): Effect => {
          if (archerCanAttack(v, id)) return { kind: 'enqueue', request: {
            kind: 'ability', actor: id, actorPolicy: 'living', eligible: current => archerCanAttack(current, id),
            label: skill(archer, 403205001).name, steps: [{ kind: 'compute', run: current =>
              [strike(current, id, archer, 403205001)] }],
          } };
          return { kind: 'enqueue', request: { kind: 'ability', actor: id, actorPolicy: 'living', priority: 'afterUltimate',
            label: archer.name + ' · 恢复行动', steps: [{ kind: 'compute', run: current => [
              ...cleanDebuffs(current, id, 'control', Infinity), { kind: 'exitBreak', target: id },
            ] }],
          } };
        });
      } },
    ],
  };
}

export function breakEnemyProfile(data: EnemyData, archer?: EnemyData): EntityProfile {
  if (data.monsterId === 5013010 || (data.monsterId === 4033030 && archer)) return elite(data, archer);
  if (data.monsterId === 403205002) return { id: data.id, skills: [],
    listeners: owner => [rallyListener(owner, skill(data, 403205002), 0)] };
  throw new Error(`缺少黑日狮鹫绑定 ${data.id}`);
}

export function breakFirstWave(enemies: readonly EnemyData[], summons: readonly EnemyData[]) {
  const [rocker, griffin] = enemies;
  const [archer] = summons;
  if (rocker?.monsterId !== 5013010 || griffin?.monsterId !== 4033030 || archer?.monsterId !== 403205002 ||
    enemies.length !== 2 || summons.length !== 1) throw new Error('漆黑残响第一波配置不匹配');
  return { entities: enemies.map((e, i) => enemyDefinition(e, i + 1)),
    profiles: [breakEnemyProfile(rocker), breakEnemyProfile(griffin, archer), breakEnemyProfile(archer)] };
}
