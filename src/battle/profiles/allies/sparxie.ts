import { formationNeighbors } from '../../formation.js';
import { quotePayment } from '../../payment.js';
import { inputFingerprint } from '../../replay-identity.js';
import type { PlayerData, SkillData } from '../../scene-types.js';
import type { BattleView, Effect, EntityProfile, Hit, Step } from '../../types.js';
import { certifiedBanger, pointsFor, punchline } from '../elation.js';
import { activeTrace, buff, counter, duration, energyMax, entity, findModifier, living, options, param, rank, skill, trace } from '../queries.js';
import { attack, basic, grantEnergy } from '../skill-steps.js';

const token = 'sparxie/explosion';
const prizes = 'sparxie/grand';
const remaining = 'sparxie/gifts';
const streak = 'sparxie/minor-streak';
const targets = (view: BattleView) => options(view, 'enemy').map(o => o.id);

function gain(source: string, amount: number): Effect {
  return { kind: 'fieldResource', key: punchline, amount, source, reason: 'gain' };
}

function grant(entity: string, amount: number): Effect {
  return { kind: 'counter', entity, key: token, amount, resource: { source: entity } };
}

export function sparxieOpening(data: PlayerData): Step[] {
  const row = skill(data, 'technique');
  return [{ kind: 'compute', run: view => [
    attack(data.id, row, 'technique', targets(view), { ratio: param(row, 1) }),
    { kind: 'points', actor: data.id, amount: param(row, 0) },
  ] }];
}

type Build = PlayerData & { readonly ascension?: readonly SkillData[] };

function raised(data: Build, view: BattleView) {
  const level = view.modifiers.find(m => m.key === 'aha-arrival')?.values?.ascension;
  return level ? data.ascension?.find(row => row.level === level) : undefined;
}

function draw(data: Build, view: BattleView): Step {
  const actor = data.id;
  const row = skill(data, 'skill');
  const gift = skill(data, 'enhancedSkill');
  const left = counter(view, actor, remaining);
  const total = left || param(row, 1);
  const grand = left ? counter(view, actor, prizes) : param(row, 2);
  const minor = counter(view, actor, streak);
  const result = (won: boolean): Step[] => {
    const set = (key: string, amount: number): Effect => ({ kind: 'counter', entity: actor, key, amount, set: true });
    const row = won && raised(data, view);
    const extra = row ? Math.min(param(row, 3), Math.floor(certifiedBanger(view, actor) / param(row, 1)) * param(row, 2)) : 0;
    return [{ kind: 'batch', effects: [
      set(remaining, total - 1), set(prizes, grand - Number(won)), set(streak, won ? 0 : minor + 1),
      ...(won ? [{ kind: 'points' as const, actor, amount: param(gift, 0) }] : []),
      gain(actor, param(gift, won ? 2 : 1) + extra),
    ] }];
  };
  if (!grand || grand === total || minor >= param(row, 3) - 1) {
    return { kind: 'call', label: '互动陷阱·确定礼物', steps: result(grand > 0) };
  }
  return { kind: 'chance', label: '互动陷阱·红红火火', probability: () => grand / total,
    success: () => result(true), failure: () => result(false) };
}

function finish(data: PlayerData, target: string, count: number): Step {
  return { kind: 'skillUse', use: { actor: data.id, skill: 'enhancedBasic', category: 'basic', target,
    execute(view, { actor }) {
      const row = skill(data, 'enhancedBasic');
      const gift = skill(data, 'enhancedSkill');
      const talent = skill(data, 'talent');
      const echo = certifiedBanger(view, actor);
      const sides = formationNeighbors(view.entities, 'enemy', target).map(e => e.definition.id);
      const groups = sides.length ? [[target], sides] : [[target]];
      const hits: Hit[] = groups.map((targets, index) => ({ targets, toughness: row.toughness?.[index * 2] ?? 0,
        scaling: { stat: 'atk', ratio: param(row, index) + count * param(gift, 3 + index) } }));
      if (echo) {
        groups.forEach((targets, i) => hits.push({ targets,
          elation: { effectivePunchline: echo, skillMultiplier: param(talent, 2 + i) } }));
        const allowed = new Set(groups.flat());
        for (let i = 0; i < count; i++) hits.push({ targets: [], toughness: talent.toughness?.[0] ?? 0,
          randomTarget: { label: '幕后花手', options: v => options(v, 'enemy').filter(o => allowed.has(o.id)) },
          elation: { effectivePunchline: echo, skillMultiplier: param(talent, 0) } });
      }
      // AvatarSkillConfig 150108 BPAdd=1, once when the enhanced basic starts.
      return [{ kind: 'points', actor, amount: 1 },
        { kind: 'attack', attack: { actor, label: row.name!, category: 'basic', element: data.element, hits } },
        ...grantEnergy(actor, row)];
    },
  } };
}

function trap(data: Build, view: BattleView, count: number): Step[] {
  const actor = data.id;
  const cost = (v: BattleView, first: boolean) =>
    quotePayment(v, actor, skill(data, first ? 'skill' : 'enhancedSkill').cost!, token, 'first');
  const payment = cost(view, count === 1);
  if (!payment) throw new Error('互动陷阱支付不足');
  return [payment, draw(data, view), {
    kind: 'choose', input: 'player', label: '互动陷阱·继续或选择强化普攻目标',
    onEmpty: () => [],
    options(v) {
      const enemies = options(v, 'enemy');
      return enemies.length && count < param(skill(data, 'skill'), 0) && cost(v, false)
        ? [...enemies, { id: 'continue', label: '继续互动陷阱' }] : enemies;
    },
    select: (id, next) => id === 'continue' ? trap(data, next, count + 1) : [finish(data, id, count)],
  }];
}

export function sparxieProfile(data: Build): EntityProfile {
  const actor = data.id;
  const standard = skill(data, 'skill');
  const ultra = skill(data, 'ultimate');
  const elation = skill(data, 'elation');
  const bonus = (v: BattleView) => data.eidolon >= 1 ?
    Math.min(pointsFor(v) * rank(data, '150101', 1), rank(data, '150101', 2)) : 0;
  const penetration = (v: BattleView, source: string) => bonus(v) +
    (data.eidolon >= 6 && source === actor ? rank(data, '150106', 2) : 0);
  const ignore = (view: BattleView) => {
    const row = raised(data, view);
    return row ? param(row, 0) : 0;
  };
  return { id: actor, inputKey: inputFingerprint(data), inspection: (owner, subject, v) => owner === subject ? {
      resources: [{ id: token, name: '爆点', value: counter(v, owner, token), holder: owner }],
    } : {},
    skillUse: [{ id: 'sparxie-rank04', before(view, use) {
      return data.eidolon >= 4 && use.actor === actor && use.category === 'ultimate' ? [
        buff(view, actor, 'sparxie-rank04', '欢愉度提高', actor,
          [{ stat: 'elation_dmg', amount: rank(data, '150104', 1) }], { lifetime: duration(view, actor, rank(data, '150104', 2)) }),
      ] : [];
    } }],
    skills: [
    basic(data),
    { id: 'skill', name: standard.name!, category: 'skill', managesUses: true,
      legal: v => !!quotePayment(v, actor, standard.cost!, token, 'first'), plan: v => trap(data, v, 1) },
    { id: 'ultimate', name: ultra.name!, category: 'ultimate', energyCost: energyMax(data),
      plan(view) {
        const index = Math.min(3, living(view, 'ally').filter(e => e.definition.path === 'Elation').length) - 1;
        const extra = (offset: number) => index < 0 ? 0 : trace(data, '1501102', index + offset);
        const echo = certifiedBanger(view, actor);
        const all = targets(view);
        const hits: Hit[] = [{ targets: all, toughness: ultra.toughness?.[1] ?? 0,
          scaling: { stat: 'atk', ratio: param(ultra, 1) + param(ultra, 2) * view.stat(actor, 'elation_dmg') } }];
        if (echo) hits.push({ targets: all,
          elation: { effectivePunchline: echo, skillMultiplier: param(skill(data, 'talent'), 1) } });
        const rankPoints = data.eidolon >= 4 ? rank(data, '150104', 0) : 0;
        return [gain(actor, param(ultra, 0) + extra(0) + rankPoints), ...(activeTrace(data, '1501102') ? [grant(actor, extra(3))] : []),
          { kind: 'attack', attack: { actor, category: 'ultimate', label: ultra.name!, element: data.element, hits } },
          ...grantEnergy(actor, ultra)];
      } },
    { id: 'elation', name: elation.name!, category: 'elation', insertOnly: true,
      plan(view, _, _target, progress) {
        const effectivePunchline = pointsFor(view, progress);
        const row = raised(data, view);
        const scale = row ? 1 + param(row, 4) : 1;
        const hits: Hit[] = [{ targets: targets(view), toughness: elation.toughness?.[1] ?? 0,
          elation: { effectivePunchline, skillMultiplier: scale * param(elation, 1) } }];
        const baseBounces = param(elation, 2);
        const bounces = data.eidolon >= 6 ? Math.min(rank(data, '150106', 1),
          baseBounces + Math.floor(effectivePunchline * rank(data, '150106', 0))) : baseBounces;
        for (let i = 0; i < bounces; i++) hits.push({ targets: [], toughness: elation.toughness?.[0] ?? 0,
          randomTarget: { label: elation.name!, options: v => options(v, 'enemy') },
          elation: { effectivePunchline, skillMultiplier: scale * param(elation, 0) } });
        return [{ kind: 'attack', attack: { actor, category: 'elation', label: elation.name!, element: data.element, hits } },
          grant(actor, param(elation, 3)), ...grantEnergy(actor, elation)];
      } },
  ], listeners: () => [
    { kind: 'battleStarted', run(_, view) {
      if (!activeTrace(data, '1501101')) return [];
      const id = actor + '/sweet';
      return [buff(view, actor, 'sweet', '甜蜜！笑点签售会', actor, [], { live: [{
        id, source: { effectId: id, instanceId: id }, target: { entity: actor, stat: 'elation_dmg' },
        stage: 'conversion', reads: [{ entity: actor, stat: 'atk', view: 'convertible' }],
        evaluate: ([atk]) => Math.min(trace(data, '1501101', 3), Math.max(0,
          Math.floor((atk! - trace(data, '1501101', 0)) / trace(data, '1501101', 1))) * trace(data, '1501101', 2)),
      }] })];
    } },
    { kind: 'compoundEnded', run(event) {
      if (event.reason !== '阿哈时刻' || !data.eidolon) return [];
      const steps: Effect[] = [gain(actor, rank(data, '150101', 0))];
      if (data.eidolon >= 2) steps.push(grant(actor, rank(data, '150102', 0)), { kind: 'enqueue',
        request: { actor, kind: 'extra', label: '观众的眼睛是雪亮的', acrossWave: 'retain' } });
      return steps;
    } },
    { kind: 'pointsSpent', run(event, view) {
      if (data.eidolon < 2 || event.actor !== actor || event.payment?.key !== token || !event.payment.substituted) return [];
      const current = findModifier(view, actor, 'explosion-crit', actor)?.stacks ?? 0;
      const stacks = Math.min(rank(data, '150102', 3), current + event.payment.substituted);
      return [buff(view, actor, 'explosion-crit', '观众的眼睛是雪亮的', actor,
        [{ stat: 'crit_dmg', amount: stacks * rank(data, '150102', 1) }],
        { stacks, lifetime: duration(view, actor, rank(data, '150102', 2)) })];
    } },
  ],
  hit: ({ attack }, view) => entity(view, attack.actor)?.definition.team === 'ally' ? {
    defenseIgnore: ignore(view), penetration: penetration(view, attack.actor),
    critDamage: Math.min(pointsFor(view) * trace(data, '1501103', 0), trace(data, '1501103', 1)),
  } : {},
  breakDamage: ({ actor }, view) => entity(view, actor)?.definition.team === 'ally'
    ? { defenseIgnore: ignore(view), penetration: penetration(view, actor) } : {},
  };
}
