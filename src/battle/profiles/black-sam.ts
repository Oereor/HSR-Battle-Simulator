import { effectProbability } from '../break.js';
import { availableEnemySlots, formationNeighbors, formationOccupants } from '../formation.js';
import { inputFingerprint } from '../replay-identity.js';
import type { EnemyData, SkillData } from '../scene-types.js';
import type { BattleView, Effect, EntityDefinition, EntityProfile, Hit, Skill, Step } from '../types.js';
import { buff, counter, duration, entity, findModifier, living, options, param } from './queries.js';
import { enemyDefinition, nextSummonGeneration, type BoundEnemyData } from './enemies.js';

const state = 'sam-ai';
const clone = 'gene-replication';
const hunter = 'natural-enemy';
const evolve = 'rapid-evolution';
const instinct = 'death-instinct';
const erosion = 'rally-hp';
const exposure = 'chitin-cracked';
const flag = (id: string, key: string, amount: number): Effect => ({ kind: 'counter', entity: id, key, amount, set: true });
const row = (data: EnemyData, index: number): SkillData => {
  const id = data.monsterId * 100 + index;
  const result = data.skills[id];
  if (!result) throw new Error('缺少敌方技能 ' + id);
  return result;
};
const label = (skill: SkillData) => skill.name || String(skill.id);

function wingAttack(data: EnemyData, boss: string): EntityProfile {
  const wing = row(data, 1);
  return {
    id: data.id, inputKey: inputFingerprint({ data, boss }), autoSelectSkill: true,
    skills: [{
      id: String(wing.id), name: label(wing), category: 'basic',
      targets(view) {
        const candidates = options(view, 'ally');
        const marked = candidates.filter(t => findModifier(view, boss, hunter, t.id));
        return marked.length ? marked : candidates;
      },
      plan: (_view, actor, target) => target ? [{
        kind: 'attack', attack: { actor, label: label(wing), category: 'basic', element: 'wind',
          presentation: { pattern: 'single', primary: target },
          hits: [{ targets: [target], scaling: { stat: 'atk', ratio: param(wing, 0) }, crit: false, energyOnHit: wing.energy ?? 0 }] },
      }, {
        kind: 'compute', run: view => !entity(view, target)?.hp ? [] : [{
          kind: 'chance', label: '振翅·风化',
          probability: v => effectProbability(1, v.stat(actor, 'effect_hit'), v.stat(target, 'effect_res')),
          success: v => {
            const key = 'sting-wind-shear';
            const prior = v.modifiers.find(m => m.key === key && m.holder === target);
            const stacks = Math.min((prior?.stacks ?? 0) + param(wing, 1), param(wing, 4));
            return [buff(v, actor, key, '风化', target, [], {
              stacking: { policy: 'replace', group: key }, values: { debuff: 1 }, stacks,
              lifetime: duration(v, target, param(wing, 3)),
              listeners: [{ kind: 'turnStarted', run: event => event.actor !== target ? [] : [{
                kind: 'enqueue', request: { kind: 'ability', actor: target, scope: 'attached', actorPolicy: 'living',
                  label: '风化', steps: [{ kind: 'attack', attack: {
                    actor, category: 'extra', label: '风化', element: 'wind', damageKind: 'dot', allowDefeatedSource: true,
                    presentation: { pattern: 'single', primary: target },
                    hits: [{ targets: [target], scaling: { stat: 'atk', ratio: param(wing, 2) * stacks }, crit: false }],
                  } }] },
              }] }],
            })];
          },
        }],
      }] : [],
    }],
  };
}

function deathrattle(view: BattleView, source: string, row: SkillData): Step[] {
  // AllTeammate includes other insects awaiting their own MonsterDeathRattle.
  // This exception does not extend to player bounce targets.
  const pending = view.entities.filter(e => e.definition.id !== source && !e.hp &&
    !e.departed && e.counters['deathrattle-pending']).map(e => e.definition.id);
  const targets = [...options(view, 'enemy').map(t => t.id), ...pending];
  if (!targets.length) return [];
  return [{ kind: 'attack', attack: {
    actor: source, label: label(row), element: 'wind', category: 'extra', allowDefeatedSource: true, allowDepletedTarget: true,
    presentation: { pattern: 'aoe' },
    hits: [{ targets, scaling: { stat: 'hp', ratio: param(row, 0) }, toughness: param(row, 5), crit: false }],
  } }, { kind: 'compute', run(v) {
    return targets.filter(t => entity(v, t)?.hp).map(holder => {
      const key = 'sting-vulnerability';
      const prior = v.modifiers.find(m => m.key === key && m.holder === holder);
      const stacks = Math.min((prior?.stacks ?? 0) + param(row, 1), param(row, 4));
      return buff(v, source, key, '蛰亡语', holder, [], {
        stacking: { policy: 'replace', group: key }, stacks, lifetime: duration(v, holder, param(row, 3)),
        damageTaken: { vulnerabilities: stacks * param(row, 2) },
      });
    });
  } }];
}

function profile(data: BoundEnemyData, sting: EnemyData): EntityProfile {
  const owner = data.id;
  const gene = row(data, 4);
  const speed = row(data, 6);
  const shell = row(data, 7);
  const swarm = row(data, 9);
  const minions = (v: BattleView) => living(v, 'enemy').filter(e => e.definition.summoner === owner);
  const current = (v: BattleView) => counter(v, owner, state) || 1;
  const isHunter = (v: BattleView, actor: string) => !!findModifier(v, owner, hunter, actor);
  const transforms = (view: BattleView): Step[] => {
    if (availableEnemySlots(view.entities, view.enemyCapacity) < 4)
      return [{ kind: 'unsupported', reason: '基因复制需要四个空位，当前召唤布局未验证' }];
    const center = entity(view, owner)?.definition.slot ?? 3;
    const occupied = new Set(formationOccupants(view.entities, 'enemy').map(e => e.definition.slot));
    const slots = data.occurrenceId === undefined ? [2, 4, 1, 5] :
      Array.from({ length: view.enemyCapacity ?? 5 }, (_, i) => i + 1)
        .filter(slot => !occupied.has(slot))
        .sort((a, b) => Math.abs(a - center) - Math.abs(b - center) || a - b)
        .slice(0, 4);
    if (slots.length < 4) return [{ kind: 'unsupported', reason: '基因复制需要四个可用站位' }];
    const generation = nextSummonGeneration(view, sting, owner);
    const units = slots.map((slot, i) => ({
      ...enemyDefinition(sting, slot, sting.id + '/' + view.revision + '/' + slot, owner, generation),
      initialAgRatio: param(swarm, 2) + i * param(swarm, 3),
    }));
    return [
      buff(view, owner, clone, '基因复制', owner, [{ stat: 'spd', operation: 'whiteRatio', amount: param(gene, 0) }],
        { autoTargetPriority: 'lower' }),
      ...units.map((unit): Step => ({ kind: 'spawn', entity: unit })),
      ...units.map(unit => buff(view, owner, evolve, '速效进化', unit.id, [])),
      { kind: 'choose', label: '选择天敌', input: 'player',
        options: v => options(v, 'ally').filter(o => !entity(v, o.id)?.definition.summoner),
        select(id, v) {
          const targets = living(v, 'ally').filter(e => e.definition.id === id || e.definition.summoner === id);
          return [...targets.map(e => buff(v, owner, hunter, '天敌', e.definition.id,
            [{ stat: 'break_dmg', amount: param(gene, 3) }])),
          { kind: 'advanceBatch', targets: targets.map(e => ({ entity: e.definition.id, ratio: 1 })) }];
        } },
    ];
  };
  function action(sequence: number, index: number, next: number): Skill {
    const skill = row(data, index);
    return {
      id: sequence === 1 ? 'Skill01Pre' : 'Skill0' + index, name: label(skill), category: 'skill',
      legal: v => current(v) === sequence,
      ...([1, 2, 3].includes(index) ? { targets: (v: BattleView) => options(v, 'ally') } : {}),
      plan(view, actor, target) {
        const steps: Step[] = [flag(owner, state, next)];
        if (index === 4) return [...steps, ...transforms(view)];
        if (index === 6) return [...steps, ...minions(view).map(e => buff(view, actor, 'hunger', label(skill), e.definition.id,
          [{ stat: 'spd', amount: param(speed, 0) }], { lifetime: duration(view, e.definition.id, param(speed, 1)) }))];
        const targets = index === 5 ? options(view, 'ally').map(o => o.id) : target ? [target] : [];
        const adjacent = index === 2 && target ? formationNeighbors(view.entities, 'ally', target).map(e => e.definition.id) : [];
        const hit = (ids: string[], ratio: number, part: number): Hit => ({
          targets: ids, scaling: { stat: 'atk', ratio }, crit: false, energyOnHit: (skill.energy ?? 0) * part,
        });
        const hits = (index === 1 ? [1] : [0.4, 0.6]).map(p => hit(targets, param(skill, 0) * p, p));
        if (adjacent.length) hits.push(hit(adjacent, param(skill, 1), 1));
        for (let i = 0; i < minions(view).length; i++) hits.push(hit([...targets, ...adjacent], param(skill, index === 2 ? 2 : 1), 0));
        if (index === 5) {
          const amount = Math.min(counter(view, owner, erosion), data.hp * param(shell, 1));
          // Skill05 applies ShieldRecoverMark before the first damage task.
          steps.push({ kind: 'heal', source: owner, target: owner, amount });
        }
        steps.push({ kind: 'attack', attack: { actor, label: label(skill), element: 'fire', category: 'skill', hits } });
        if (index === 5) steps.push(flag(owner, instinct, 0));
        return steps;
      },
    };
  }

  function endReplication(view: BattleView): Step[] {
    const mode = findModifier(view, owner, clone, owner);
    if (!mode || minions(view).length) return [];
    return [
      ...view.modifiers.filter(m => m.source === owner && (m.key === clone || m.key === hunter))
        .map((m): Effect => ({ kind: 'removeModifier', id: m.id, reason: 'swarmDefeated' })),
      flag(owner, state, 1), flag(owner, instinct, 0), flag(owner, erosion, 0),
      buff(view, owner, exposure, '基因复制解除', owner, [], { damageTaken: { vulnerabilities: param(gene, 1) } }),
      { kind: 'selfBreak', target: owner, element: 'fire' },
      { kind: 'advanceBatch', targets: [{ entity: owner, ratio: -param(gene, 2) }] },
    ];
  }
  return {
    id: owner, inputKey: inputFingerprint({ data, sting }), autoSelectSkill: true,
    skills: [action(1, 1, 2), action(2, 4, 3), action(3, 3, 4), action(4, 6, 5),
      action(5, 1, 6), action(6, 2, 3), action(7, 5, 5)],
    preventCritical: (attack, target, view) => !!findModifier(view, owner, evolve, target) && !isHunter(view, attack.actor),
    inspection: (_, subject, v) => subject !== owner ? {} : { resources: [
      { id: instinct, name: '死灭本能', value: counter(v, owner, instinct), max: param(swarm, 1), holder: owner },
      { id: erosion, name: '侵蚀', value: counter(v, owner, erosion), max: data.hp * param(shell, 2), holder: owner },
    ] },
    listeners: () => [
      { kind: 'skillEnded', run(event, v) {
        const boss = entity(v, owner);
        if (event.actor !== owner || v.active !== owner || !boss?.hp || boss.weaknessBroken || event.skill === 'Skill05' ||
          counter(v, owner, 'sam-extra') === boss.turns) return [];
        return [flag(owner, 'sam-extra', boss.turns), { kind: 'enqueue', request: {
          actor: owner, kind: 'extraAction', label: '第二动', phase: 'actionEnd', priority: 'afterUltimate', interruptBeforeStart: true,
          eligible: next => next.active === owner && !entity(next, owner)?.weaknessBroken,
        } }];
      } },
      { kind: 'toughnessBroken', run(event, v) {
        if (!event.target || event.breakLayer === 'extra') return [];
        const mark = findModifier(v, owner, evolve, event.target);
        if (mark) return [{ kind: 'removeModifier', id: mark.id, reason: 'broken' }];
        return event.target === owner ? [flag(owner, state, minions(v).length ? 3 : 1)] : [];
      } },
      { kind: 'toughnessChanged', run(event, v) {
        const mark = findModifier(v, owner, exposure, owner);
        return mark && event.target === owner && event.reason === 'recovered'
          ? [{ kind: 'removeModifier', id: mark.id, reason: 'recovered' }] : [];
      } },
      { kind: 'attackEnded', run(event, v) {
        if (!event.actor || entity(v, event.actor)?.definition.summoner !== owner || !entity(v, event.actor)?.hp ||
          !findModifier(v, owner, clone, owner)) return [];
        const count = counter(v, owner, instinct) + param(swarm, 0);
        if (count < param(swarm, 1)) return [flag(owner, instinct, count)];
        return [flag(owner, instinct, count), flag(owner, state, 7),
          { kind: 'advanceBatch', targets: [{ entity: owner, ratio: 1 }] }];
      } },
      { kind: 'entityDied', run(event, v) {
        const corpse = event.target;
        if (!corpse || entity(v, corpse)?.definition.summoner !== owner || !entity(v, owner)?.hp) return [];
        return [flag(corpse, 'deathrattle-pending', 1),
          { kind: 'enqueue', request: { kind: 'ability', actor: owner, actorPolicy: 'living', priority: 'chain',
            label: '蛰亡语', steps: [flag(corpse, 'deathrattle-pending', 0), { kind: 'compute', run: endReplication },
              { kind: 'compute', run: next => deathrattle(next, corpse, row(sting, 4)) }] } }];
      } },
      { kind: 'hpChanged', run(event, v) {
        if (event.target !== owner || !event.hp || !entity(v, owner)?.hp) return [];
        const loss = event.hp.before - event.hp.after;
        const prior = counter(v, owner, erosion);
        if (loss <= 0) return [flag(owner, erosion, Math.max(0, prior + loss))];
        if (event.hp.kind !== 'damage' || !event.context?.attack) return [];
        const key = event.context.attack;
        const used = counter(v, owner, 'rally/' + key);
        const kept = Math.min(loss, Math.max(0, data.hp * param(shell, 0) - used));
        return [flag(owner, 'rally/' + key, used + kept), flag(owner, erosion, Math.min(data.hp * param(shell, 2), prior + kept))];
      } },
    ],
  };
}

export function blackSamProfiles(boss: EnemyData, sting: EnemyData): EntityProfile[] {
  return [profile(boss, sting), wingAttack(sting, boss.id)];
}

export function blackSamWave(enemies: readonly EnemyData[], summons: readonly EnemyData[]): {
  entities: EntityDefinition[]; profiles: EntityProfile[]; opening: Step[];
} {
  const [boss] = structuredClone(enemies);
  const [sting] = structuredClone(summons);
  if (!boss || !sting || enemies.length !== 1 || summons.length !== 1 ||
    boss.monsterId !== 3024030 || sting.monsterId !== 8022012) throw new Error('黑萨姆关卡配置不匹配');
  return { entities: [enemyDefinition(boss, 3)], profiles: blackSamProfiles(boss, sting), opening: [] };
}
