import { formationOccupants } from '../formation.js';
import { inputFingerprint } from '../replay-identity.js';
import type { EnemyData, SkillData } from '../scene-types.js';
import type { BattleView, Effect, EntityDefinition, EntityProfile, Skill, Step } from '../types.js';
import { aggroTargets } from './aggro.js';
import { punchline } from './elation.js';
import { enemyDefinition, nextSummonGeneration, repeatEnemyAction, type BoundEnemyData } from './enemies.js';
import { buff, counter, duration, entity, findModifier, options, param } from './queries.js';

export interface EventData { id: number; hp: number; speed: number }
export interface EventSkill { id: number; name: string; params: readonly number[] }
export interface PamEvents {
  order: EventData; helper: EventData;
  basic: EventSkill; enhanced: EventSkill; talent: EventSkill;
}

function eventId(boss: BoundEnemyData, kind: 'order' | 'helper') {
  return boss.occurrenceId ? `${boss.id}/pam-${kind}` : `pam-${kind}`;
}
const shield = 'Modifier_Monster_W5_Pam_00_DefenceUp';
const labor = 'MCommon_Pam_ElationControl';
const flag = 'AIFlag';
const charge = 'pam-charge';
const lock = 'chargingAction';

function row(data: EnemyData, n: number) {
  const skill = data.skills[data.monsterId * 100 + n];
  if (!skill?.name) throw new Error('未找到帕姆王技能 ' + n);
  return { ...skill, name: skill.name };
}

function give(actor: string, amount: number): Effect {
  return { kind: 'fieldResource', key: punchline, source: actor, reason: '帕姆王遭遇', amount };
}

function set(actor: string, amount: number, key = flag): Effect {
  return { kind: 'counter', entity: actor, key, amount, set: true };
}

function steam(v: BattleView, boss: string, s: SkillData, layers?: number): Effect {
  const second = entity(v, boss)?.phase === 2;
  const stacks = layers ?? param(s, second ? 4 : 1);
  return buff(v, boss, shield, '长效抗菌', boss, [{ stat: 'all_dmg', amount: param(s, 0) }], {
    stacks, dispellable: false, damageTaken: { reductions: stacks * param(s, second ? 5 : 2) },
  });
}

function event(data: EventData, boss: EnemyData, friend: boolean): EntityDefinition {
  const id = eventId(boss, friend ? 'helper' : 'order');
  const stat = (white: number) => ({ mode: 'split' as const, ...(white ? { white } : {}), convertible: white, converted: 0 });
  return { id, profile: id, name: friend ? '合金保姆' : '会场秩序维持', level: boss.level,
    slot: friend ? 3 : 2, team: friend ? 'ally' : 'neutral', battleEvent: true, occupiesFormation: false,
    selectable: false, initialAgRatio: friend ? 1 : param(row(boss, 8), 1),
    stats: { hp: stat(data.hp), spd: stat(data.speed), crit_rate: stat(0), crit_dmg: stat(0), break_dmg: stat(0),
      break_efficiency: stat(0), effect_hit: stat(0), effect_res: stat(0) } };
}

function scheduler(boss: EnemyData, nanny: EnemyData, events: PamEvents): EntityProfile {
  const order = eventId(boss, 'order');
  const helper = eventId(boss, 'helper');
  return { id: order, autoSelectSkill: true, inputKey: inputFingerprint({ boss, nanny, events }), skills: [{
    id: String(events.order.id), category: 'skill', name: '会场秩序维持', plan(v) {
      const occupied = formationOccupants(v.entities, 'enemy');
      const generation = nextSummonGeneration(v, nanny, boss.id);
      const slots = Array.from({ length: v.enemyCapacity ?? 5 }, (_, i) => i + 1)
        .filter(n => !occupied.some(e => e.definition.slot === n));
      const steps: Step[] = slots.slice(0, 2).map((slot, i) => ({ kind: 'spawn', entity: {
        ...enemyDefinition(nanny, slot, nanny.id + '/' + v.revision + '/' + i, boss.id, generation),
        initialAgRatio: i ? 0.75 : 0.25,
      } }));
      if (!entity(v, helper)) steps.push({ kind: 'spawn', entity: event(events.helper, boss, true) });
      return steps;
    },
  }] };
}

function friend(boss: EnemyData, events: PamEvents): EntityProfile {
  const helper = eventId(boss, 'helper');
  const cost = param(events.enhanced, 1);
  if (cost !== param(events.talent, 0) || cost !== param(row(boss, 8), 0)) throw new Error('合金保姆充能阈值不一致');
  const empowered = (v: BattleView) => counter(v, helper, charge) >= cost;
  const skills = [events.basic, events.enhanced].map((s, index): Skill => ({
    id: String(s.id), category: 'basic', name: s.name, legal: v => empowered(v) === !!index,
    targets: v => options(v, 'enemy'),
    plan(v, actor, target) {
      if (!target) return [];
      const steps: Step[] = [];
      if (index) steps.push({ kind: 'counter', entity: actor, key: charge, amount: -cost, min: 0, resource: { source: actor } });
      const parts = index ? [0.2, 0.1, 0.1, 0.1, 0.5] : [0.2, 0.2, 0.2, 0.2, 0.2];
      const bonus = param(s, index ? 2 : 0) * v.stat(actor, 'hp');
      const extra = index ? v.stat(target, 'hp') * param(s, 0) : 0;
      steps.push({ kind: 'attack', attack: { actor, category: 'basic', label: s.name, element: 'quantum',
        hits: parts.map(p => ({ targets: [target], flat: bonus * p, crit: false,
          toughness: param(s, index ? 3 : 2) * p, after: () => extra ? [{
            kind: 'attack', attack: { actor, label: s.name, category: 'basic', element: 'quantum', trueDamage: true,
              damageKind: 'additional', hits: [{ targets: [target], flat: extra * p, crit: false }] },
          }] : [] })) } });
      if (!index) steps.push(give(actor, param(s, 1)));
      else steps.push({ kind: 'compute', run(next) {
        const m = findModifier(next, boss.id, shield, target);
        if (!m?.stacks || !entity(next, target)?.hp) return [];
        const steamSkill = row(boss, 3);
        if (m.stacks > 1) return [steam(next, boss.id, steamSkill, m.stacks - 1)];
        return [{ kind: 'removeModifier', id: m.id, reason: 'antibacterialDepleted' },
          { kind: 'fixedDamage', source: actor, target, amount: next.stat(target, 'hp') * param(steamSkill, 3) }];
      } });
      return steps;
    },
  }));
  return { id: helper, inputKey: inputFingerprint({ events, boss }), autoSelectSkill: true, skills,
    listeners: actor => [{ kind: 'resourceChanged', run(e, v) {
      if (e.resource?.key !== punchline || !e.amount || e.amount <= 0) return [];
      const before = counter(v, actor, charge);
      const after = before + e.amount;
      const effects: Effect[] = [{ kind: 'counter', entity: actor, key: charge, amount: e.amount, resource: { source: actor } }];
      for (let n = Math.floor(before / cost); n < Math.floor(after / cost); n++) {
        effects.push({ kind: 'enqueue', request: { actor, kind: 'extra', label: events.talent.name, priority: 'standard',
          skill: String(events.enhanced.id), eligible: empowered } });
      }
      return effects;
    } }] };
}

function strike(s: SkillData & { name: string }, actor: string, targets: string[], parts: number[]): Step {
  return { kind: 'attack', attack: { actor, category: 'skill', element: 'quantum', label: s.name,
    hits: parts.map(p => ({ targets, crit: false, scaling: { stat: 'atk', ratio: p * param(s, 0) }, energyOnHit: (s.energy ?? 0) * p })) } };
}

function single(actor: string, s: SkillData & { name: string }, parts: number[], debuff = false): Step {
  return { kind: 'choose', label: s.name, input: 'random', options: v => aggroTargets(v, actor), onEmpty: () => [],
    select: target => [strike(s, actor, [target], parts), { kind: 'compute', run: v =>
      debuff && entity(v, target)?.hp ? [buff(v, actor, 'pam-def', '防御降低', target,
        [{ stat: 'def', operation: 'whiteRatio', amount: -param(s, 1) }],
        { lifetime: duration(v, target, param(s, 2)), values: { debuff: 1 } })] : [] }] };
}

function laborCallbacks(owner: string, data: EnemyData) {
  const skill04 = row(data, 4);
  return [{ kind: 'skillStarted' as const, run(e: import('../types.js').Fact, v: BattleView): Effect[] {
    if (!e.actor || !e.category || (e.category !== 'basic' && e.category !== 'skill')) return [];
    const status = v.modifiers.find(m => m.key === labor && m.holder === e.actor);
    if (!status) return [];
    const affected = e.actor;
    const clear: Effect = { kind: 'removeModifier', id: status.id, reason: 'laborTriggered' };
    if (e.category === 'skill') return [clear, buff(v, owner, 'pam-labor-sp', '劳动最快乐！', affected, [], {
      listeners: [{ kind: 'skillEnded', run: (ended, current): Effect[] => {
        if (ended.actor !== affected || ended.category !== 'skill') return [];
        const marker = current.modifiers.find(m => m.key === 'pam-labor-sp' && m.holder === affected);
        return [...(marker ? [{ kind: 'removeModifier' as const, id: marker.id, reason: 'laborTriggered' }] : []),
          { kind: 'points', amount: param(skill04, 5), actor: affected }];
      } }],
    })];
    const armed = buff(v, owner, 'pam-labor-true-damage', '劳动最快乐！', affected, [], {
      listeners: [{ kind: 'attackEnded', run: (ended, current) => {
        if (ended.actor !== affected || ended.category !== 'basic') return [];
        const candidates = (ended.targets ?? []).filter(target => entity(current, target)?.hp);
        const steps: Step[] = candidates.map(target => ({ kind: 'attack', attack: { actor: affected,
          label: '劳动最快乐！', category: 'extra', element: 'quantum', trueDamage: true, damageKind: 'additional',
          hits: [{ targets: [target], flat: current.stat(target, 'hp') * param(skill04, 2), crit: false }] } }));
        if (candidates.length) steps.push({ kind: 'fieldResource', key: punchline, source: owner,
          reason: '劳动最快乐！', amount: param(skill04, 3) });
        const marker = current.modifiers.find(m => m.key === 'pam-labor-true-damage' && m.holder === affected);
        return [...(marker ? [{ kind: 'removeModifier' as const, id: marker.id, reason: 'laborTriggered' }] : []),
          ...(steps.length ? [{ kind: 'enqueue' as const, request: { actor: affected, kind: 'ability' as const,
            scope: 'attached' as const, label: '劳动最快乐！', ...(ended.attack ? { phase: { afterAttack: ended.attack } } : {}), steps } }] : [])];
      } }],
    });
    return [clear, armed];
  } }];
}

export function pamKingDecision(phase: number, ai: number, second: boolean): [number, number] {
  if (phase === 1) {
      switch (ai) {
        case 1: return [1, 2];
        case 2: return second ? [1, 2] : [3, 3];
        case 3: return [1, 4];
        default: return second ? [1, 4] : [2, 3];
      }
  }
  switch (ai) {
    case 1: return [4, 2];
    case 2: return second ? [1, 2] : [2, 3];
    case 3: return [2, 4];
    case 4: return second ? [2, 4] : [5, 5];
    case 5: return [6, 6];
    case 6: return [1, second ? 8 : 7];
    case 7: return [4, 8];
    default: return [2, 3];
  }
}

export function pamKingProfile(data: EnemyData): EntityProfile {
  const events = [eventId(data, 'order'), eventId(data, 'helper')];
  function decision(v: BattleView, actor: string): [number, number] {
    const second = counter(v, actor, 'extraActionTurn') === entity(v, actor)?.turns;
    return pamKingDecision(entity(v, actor)?.phase ?? 1, counter(v, actor, flag) || 1, second);
  }
  const skills = [1, 2, 3, 4, 5, 6].map((n): Skill => {
    const s = row(data, n);
    return { id: String(s.id), name: s.name, category: 'skill',
      enemyAi: (v, actor) => decision(v, actor)[0] === n,
      legal: (v, actor) => (counter(v, actor, lock) > 0) === (n === 6) &&
        ((entity(v, actor)?.phase ?? 1) === 2 || n < 5),
      plan(v, actor) {
        const steps: Step[] = [set(actor, decision(v, actor)[1])];
        if (n === 1) return [...steps, single(actor, s, [1])];
        if (n === 2 || n === 6) {
          const targets = options(v, 'ally').map(target => target.id);
          if (n === 2) return [...steps, strike(s, actor, targets, [0.18, 0.18, 0.18, 0.18, 0.28]), give(actor, param(s, 1))];
          // Skill06 removes Charge before damage and Protect_Weakness after DamagePerformFinish.
          const marker = findModifier(v, actor, charge, actor);
          if (marker) steps.push({ kind: 'removeModifier', id: marker.id, reason: 'release' });
          return [...steps, set(actor, 0, lock), strike(s, actor, targets, [...Array<number>(10).fill(0.05), 0.5]),
            { kind: 'lockToughness', entity: actor, locked: false }, give(actor, param(s, 1))];
        }
        if (n === 3) return [...steps, steam(v, actor, s)];
        if (n === 4) {
          const targets = options(v, 'ally').map(target => target.id);
          return [...steps, strike(s, actor, targets, [0.2, 0.2, 0.2, 0.4]),
            { kind: 'compute', run: next => options(next, 'ally').map(t => buff(next, actor, labor, '劳动最快乐！', t.id, [])) },
            give(actor, param(s, 3))];
        }
        steps.push(set(actor, 1, lock), { kind: 'lockToughness', entity: actor, locked: true },
          buff(v, actor, charge, '摩拳擦掌', actor, [], { dispellable: false }));
        return steps;
      } };
  });
  return { id: data.id, autoSelectSkill: true, inputKey: inputFingerprint(data), skills,
    listeners: actor => [repeatEnemyAction(actor), ...laborCallbacks(actor, data),
      { kind: 'entityDied', run: (e, v) => e.target === actor ? events
        .filter(id => entity(v, id)?.hp).map(id => ({ kind: 'depart', entity: id, reason: 'encounterEnded' })) : [] },
      { kind: 'phaseStarted', run: (e, v) => e.target === actor ? [set(actor, 1), set(actor, 0, lock),
        { kind: 'lockToughness', entity: actor, locked: false }, steam(v, actor, row(data, 3))] : [] }] };
}

function hostile(data: EnemyData): EntityProfile {
  return { id: data.id, inputKey: inputFingerprint(data), autoSelectSkill: true,
    skills: [1, 2].map((n): Skill => {
      const s = row(data, n);
      return { id: String(s.id), name: s.name, category: 'skill',
        enemyAi: (v, actor) => (counter(v, actor, flag) || 1) === n,
        plan: (_, actor) => [set(actor, 3 - n), single(actor, s,
          n === 1 ? [0.2, 0.2, 0.2, 0.2, 0.2] : [0.2, 0.1, 0.1, 0.1, 0.5], n === 2)] };
    }),
    listeners: actor => [{ kind: 'entityDied', run: e => e.target === actor && e.reason !== 'summonerDied' ?
      [give(actor, param(row(data, 3), 0))] : [] }] };
}

export function pamKingProfiles(boss: EnemyData, nanny: EnemyData, events: PamEvents): EntityProfile[] {
  return [pamKingProfile(boss), hostile(nanny), scheduler(boss, nanny, events), friend(boss, events)];
}

export function pamKingWave(boss: EnemyData, nanny: EnemyData, events: PamEvents, slot = 1) {
  const entity = enemyDefinition(boss, slot);
  return { entities: [{ ...entity, ...(boss.phases?.length ? { phaseHp: boss.phases.slice(1).map(phase => phase.hp) } : {}) }],
    opening: [{ kind: 'spawn' as const, entity: event(events.order, boss, false) }],
    profiles: pamKingProfiles(boss, nanny, events) };
}
