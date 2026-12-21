import { effectProbability } from '../break.js';
import { energyGain } from '../energy.js';
import { formationOccupants, formationPosition } from '../formation.js';
import { inputFingerprint } from '../replay-identity.js';
import type { EnemyData, SkillData } from '../scene-types.js';
import { isBroken } from '../toughness.js';
import type { BattleView, Effect, EntityProfile, Hit, Skill, Step } from '../types.js';
import { aggroTargets } from './aggro.js';
import { punchline } from './elation.js';
import { enemyDefinition, repeatEnemyAction } from './enemies.js';
import { buff, counter, duration, entity, findModifier, living, options, param } from './queries.js';

function row(data: EnemyData, n: number) {
  const skill = data.skills[data.monsterId * 100 + n];
  if (!skill?.name) throw new Error('缺失技能 ' + data.id + '/' + n);
  return { ...skill, name: skill.name };
}

const flag = 'AIFlag';
const charge = 'chargingAction';
const bliss = 'Modifier_Monster_XP_Elite02_03_ElationControl';
function set(actor: string, amount: number, key = flag): Effect {
  return { kind: 'counter', entity: actor, key, amount, set: true };
}

function split(v: BattleView, actor: string, child: EnemyData, p: SkillData, stage: number): Effect[] {
  const center = formationPosition(entity(v, actor)!.definition);
  const occupied = formationOccupants(v.entities, 'enemy');
  const slots = Array.from({ length: v.enemyCapacity ?? 5 }, (_, i) => i + 1)
    .filter(slot => !occupied.some(e => e.definition.slot === slot));
  const effects: Effect[] = [{ kind: 'fieldResource', key: punchline, amount: param(p, 6), source: actor, reason: '邪愿裂变' }];
  for (const [i, slot] of slots.slice(0, 2).entries()) {
    const id = actor + '/' + i;
    const sign = i ? 1 : -1;
    const gap = Math.min(2, ...occupied.map(e => sign * (formationPosition(e.definition) - center)).filter(x => x > 0));
    effects.push({ kind: 'spawn', entity: {
      ...enemyDefinition(child, slot, id, undefined, stage + 1, actor), position: center + sign * gap / 2,
      initialAgRatio: param(p, stage * 3 + i + 1), initialToughness: child.toughness * param(p, 7 + stage),
    } }, { kind: 'loseHp', source: actor, target: id, amount: child.hp * (1 - param(p, stage * 3)) }, set(id, 7));
  }
  return effects;
}

function mark(v: BattleView, actor: string, target: string, skill: SkillData): Effect[] {
  if (!entity(v, target)?.hp) return [];
  const old = v.modifiers.find(m => m.key === bliss && m.holder === target);
  if (old) return [];
  return [buff(v, actor, bliss, '极乐', target, [], { values: { debuff: 1 },
    listeners: [{ kind: 'skillEnded', run(e, current) {
      const m = findModifier(current, actor, bliss, target);
      if (!m || e.actor !== target || e.category !== 'basic') return [];
      return [{ kind: 'removeModifier', id: m.id, reason: 'basic' },
        { kind: 'enqueue', request: { actor: target, kind: 'ability', label: '极乐', scope: 'attached',
          steps: [{ kind: 'chance', label: '极乐·战技点', probability: () => param(skill, 3),
            success: () => [{ kind: 'points', amount: 1, actor: target }] }] } }];
    } }],
  })];
}

function celestialLaugh(view: BattleView, actor: string, skill: SkillData & { readonly name: string }): Step[] {
  // The family member executes the assist animation; the current caster's damage task uses Skill02[0] * Skill02[2].
  const assists = Math.min(4, living(view, 'enemy').filter(e => {
    const { id, monsterId } = e.definition;
    return id !== actor && monsterId !== undefined && monsterId >= 5023010 && monsterId <= 5023012 &&
      !isBroken(e) && !view.modifiers.some(m => m.holder === id && (m.blocksAction || m.values?.control));
  }).length);
  const assistRatio = param(skill, 2);
  const hit = (ratio: number, targets: readonly string[], randomTarget?: Hit['randomTarget']): Hit => ({
    targets, ...(randomTarget ? { randomTarget } : {}), scaling: { stat: 'atk', ratio: param(skill, 0) * ratio },
    crit: false, energyOnHit: (skill.energy ?? 0) * ratio,
    after: (_current, target) => [{ kind: 'chance', label: '极乐', probability: () => param(skill, 1) * ratio,
      success: latest => mark(latest, actor, target, skill) }],
  });
  return Array.from({ length: 4 }, (_, index): Step => ({
    kind: 'choose', input: 'random', label: skill.name,
    options(current) {
      const candidates = options(current, 'ally');
      if (index === 3) return candidates;
      if (index === 0) {
        const taunt = current.modifiers.findLast(m => m.holder === actor && m.values?.taunt &&
          candidates.some(target => target.id === m.source));
        if (taunt) return candidates.filter(target => target.id === taunt.source);
      }
      const unmarked = candidates.filter(target => !current.modifiers.some(m => m.key === bliss && m.holder === target.id));
      return unmarked.length ? unmarked : candidates;
    },
    onEmpty: () => [],
    select(target) {
      const extra = Array.from({ length: assists }, () => hit(assistRatio, [], {
        label: `${skill.name}·协攻`,
        options(current) {
          const candidates = options(current, 'ally');
          const secondary = candidates.filter(candidate => candidate.id !== target);
          return secondary.length ? secondary : candidates;
        },
      }));
      return [{ kind: 'attack', attack: { actor, label: skill.name, category: 'skill', element: 'wind',
        presentation: { pattern: 'bounce' }, completion: 'action', hits: [hit(1, [target]), ...extra] } }];
    },
  }));
}

function celestial(data: EnemyData, stage: number, child?: EnemyData): EntityProfile {
  function decision(v: BattleView, actor: string): [number, number] {
    const second = entity(v, actor)?.counters.extraActionTurn === entity(v, actor)?.turns;
    switch (counter(v, actor, flag) || 1) {
      case 1: return [1, 2];
      case 2: return second ? [2, 3] : [1, 2];
      case 3: return [2, 4];
      case 4: return second ? [3, 5] : [1, 4];
      case 5: return [4, 6];
      case 6: return second ? [1, 7] : [2, 8];
      case 7: return [2, 8];
      default: return second ? [3, 5] : [2, 8];
    }
  }
  const skills = [1, 2, 3, 4].map((n): Skill => {
    const s = row(data, n);
    return { id: String(s.id), name: s.name, category: 'skill',
      enemyAi: (v, actor) => decision(v, actor)[0] === n,
      legal: (v, actor) => !!counter(v, actor, charge) === (n === 4),
      plan(v, actor) {
        const steps: Step[] = [set(actor, decision(v, actor)[1])];
        if (n === 3) return [...steps, set(actor, 1, charge), buff(v, actor, charge, '含苞', actor, [])];
        if (n === 4) {
          const m = findModifier(v, actor, charge, actor);
          if (m) steps.push({ kind: 'removeModifier', id: m.id, reason: 'release' });
          const targets = options(v, 'ally').map(t => t.id);
          steps.push(set(actor, 0, charge), { kind: 'attack', attack: { actor, label: s.name, category: 'skill', element: 'wind',
            hits: [{ targets, scaling: { stat: 'atk', ratio: param(s, 0) }, crit: false, energyOnHit: s.energy ?? 0,
              after(next, t) {
                const mark = next.modifiers.find(m => m.holder === t && m.key === bliss);
                if (!mark || !entity(next, t)?.hp) return [];
                return [{ kind: 'removeModifier', id: mark.id, reason: 'release' },
                  { kind: 'advanceBatch', targets: [{ entity: t, ratio: -param(s, 1) }] },
                  { kind: 'points', amount: -Math.min(next.points, param(s, 2)), actor }];
              } }] } });
          return steps;
        }
        if (n === 2) return [...steps, ...celestialLaugh(v, actor, s)];
        return [...steps, {
          kind: 'choose', input: 'random', label: s.name, options: next => aggroTargets(next, actor),
          onEmpty: () => [], select: target => [{ kind: 'attack', attack: {
            actor, label: s.name, category: 'skill', element: 'wind',
            hits: [{ targets: [target], scaling: { stat: 'atk', ratio: param(s, 0) }, crit: false, energyOnHit: s.energy ?? 0 }],
          } }],
        }];
      } };
  });
  return { id: data.id, autoSelectSkill: true, inputKey: inputFingerprint({ data, child, stage }), skills,
    listeners: actor => [repeatEnemyAction(actor), {
      kind: 'entityDied', run: (e, v) => child && e.target === actor ? [{ kind: 'enqueue', request: {
        kind: 'ability', actor, actorPolicy: 'present', priority: 'reaction', phase: living(v, 'enemy').length ? 'actionEnd' : 'waveEnd',
        label: '邪愿裂变', steps: [{ kind: 'compute', run: v => split(v, actor, child, row(data, 5), stage) }],
      } }] : [],
    }, { kind: 'toughnessBroken', run(e, v) {
      const m = findModifier(v, actor, charge, actor);
      return m && e.target === actor && e.breakLayer !== 'extra' ? [set(actor, 1), set(actor, 0, charge),
        { kind: 'removeModifier', id: m.id, reason: 'break' }] : [];
    } }] };
}

function dot(actor: string, target: string, wind: boolean, amount: number): Step {
  return { kind: 'attack', attack: { actor, label: wind ? '荒宴醉' : '欢宴罪', element: wind ? 'wind' : 'thunder',
    category: 'extra', damageKind: 'dot', allowDefeatedSource: true, hits: [{ targets: [target], flat: amount, crit: false }] } };
}

function reveler(data: EnemyData): EntityProfile {
  const basic = row(data, 1);
  function apply(actor: string, target: string, skill: SkillData, wind: boolean): Step {
    const key = 'MMonster_W3_Figure_01_' + (wind ? 'Poison' : 'Electric');
    return { kind: 'chance', label: wind ? '荒宴醉' : '欢宴罪', probability: v => effectProbability(param(skill, 0),
      v.stat(actor, 'effect_hit'), entity(v, target)?.definition.stats.effect_res ? v.stat(target, 'effect_res') : 0),
    success(v) {
      const stacks = Math.min(param(basic, wind ? 3 : 4), (findModifier(v, actor, key, target)?.stacks ?? 0) + 1);
      const amount = stacks * param(skill, 2) * v.stat(actor, 'atk');
      return [{ kind: 'modifier', modifier: { key, source: actor, holder: target, name: wind ? '荒宴醉' : '欢宴罪',
        id: findModifier(v, actor, key, target)?.id ?? [actor, target, key, v.revision].join('/'),
        dot: true, values: { debuff: 1, amount, wind: Number(wind) }, stacks, lifetime: duration(v, target, param(skill, 1)),
        listeners: [{ kind: 'turnStarted', run: e => e.actor === target ? [{ kind: 'enqueue', request: {
          actor: target, kind: 'ability', scope: 'attached', actorPolicy: 'living', label: '持续伤害',
          steps: [dot(actor, target, wind, amount)],
        } }] : [] }],
      } }];
    } };
  }
  function decision(v: BattleView, actor: string): [number, number] {
    switch (counter(v, actor, flag) || 1) {
      case 1: return [2, 2];
      case 2: return v.modifiers.some(m => m.dot && entity(v, m.holder)?.definition.team === 'ally') ? [4, 3] : [1, 2];
      case 3: return [5, 4];
      case 7: return [2, 6];
      default: return [1, 1];
    }
  }
  const skills = [1, 2, 4, 5].map((n): Skill => {
    const s = row(data, n);
    return { id: String(s.id), name: s.name, category: 'skill',
      enemyAi: (v, actor) => decision(v, actor)[0] === n,
      legal: (v, actor) => (counter(v, actor, flag) === 3) === (n === 5),
      plan(v, actor) {
        const steps: Step[] = [set(actor, decision(v, actor)[1])];
        const select = (target: string): Step[] => {
          const effects: Step[] = energyGain(v, { origin: 'hit', affected: target, source: actor, amount: s.energy ?? 0, scaling: 'base' });
          if (n === 5) {
            for (const m of v.modifiers.filter(m => m.holder === target && m.dot)) {
              if (m.values?.amount && m.key.startsWith('MMonster_W3_Figure_01_'))
                effects.push(dot(m.source, target, !!m.values.wind, m.values.amount * param(s, 0)));
              effects.push({ kind: 'removeModifier', id: m.id, reason: 'detonate' });
            }
          } else if (n === 4) effects.push(apply(actor, target, s, true), apply(actor, target, s, false));
          else effects.push({ kind: 'chance', label: s.name, probability: () => 0.5,
            success: () => [apply(actor, target, s, true)], failure: () => [apply(actor, target, s, false)] });
          return effects;
        };
        if (n === 1) steps.push({ kind: 'choose', input: 'random', label: s.name, options: next => aggroTargets(next, actor),
          onEmpty: () => [], select });
        else steps.push(...options(v, 'ally').flatMap(t => select(t.id)));
        if (n === 4) steps.push(buff(v, actor, charge, '蓄力', actor, []));
        const m = findModifier(v, actor, charge, actor);
        if (n === 5 && m) steps.push({ kind: 'removeModifier', id: m.id, reason: 'release' });
        return steps;
      } };
  });
  return { id: data.id, autoSelectSkill: true, inputKey: inputFingerprint(data), skills,
    listeners: actor => [{ kind: 'toughnessBroken', run(e, v) {
      const m = findModifier(v, actor, charge, actor);
      return m && e.target === actor && e.breakLayer !== 'extra' ? [set(actor, 7),
        { kind: 'removeModifier', id: m.id, reason: 'break' }] : [];
    } }] };
}

export function elationEnemyProfile(data: EnemyData, child?: EnemyData): EntityProfile {
  if (data.monsterId === 3003050) return reveler(data);
  const stage = data.monsterId - 5023010;
  if (stage >= 0 && stage <= 2 && (stage === 2 || child)) return celestial(data, stage, child);
  throw new Error(`欠缺天人分裂绑定 ${data.id}`);
}

export function elationWaveOne(enemies: readonly EnemyData[], summons: readonly EnemyData[]): EntityProfile[] {
  const find = (id: number) => {
    const data = [...enemies, ...summons].find(e => e.monsterId === id);
    if (!data) throw new Error('缺少天人或盛会数据 ' + id);
    return data;
  };
  return [elationEnemyProfile(find(5023010), find(5023011)), elationEnemyProfile(find(5023011), find(5023012)),
    elationEnemyProfile(find(5023012)), elationEnemyProfile(find(3003050))];
}
