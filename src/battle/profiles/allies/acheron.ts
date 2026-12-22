import { hasDamageCategory } from '../../attack-category.js';
import type { CharacterDefinition } from '../../composition.js';
import { formationNeighbors } from '../../formation.js';
import type { PlayerData } from '../../scene-types.js';
import type { BattleView, Effect, EntityProfile, Fact, Hit, Listener, Modifier, Option, Step } from '../../types.js';
import { activeTrace, buff, counter, duration, entity, findModifier, need, options, param, rank, skill, trace } from '../queries.js';
import { basic } from '../skill-steps.js';

const dream = 'slashed-dream';
const spare = 'quadrivalent-ascendance';
const crimson = 'crimson-knot';
const special = 'rainblade-active';
const redirection = 'pending-crimson-knot';
const used = 'ex-rank-attacks';
const debuffLock = 'debuff-triggered';
// Attached requests keep the same action. A standalone interruption gets its own lock.
function actionLock(event: Fact) {
  const context = event.context;
  return context?.parentAction && context.actionKind !== 'system' ? debuffLock + '/' + context.action : debuffLock;
}
const resistance = 'rainblade-resistance';
const ultimateVulnerability = 'acheron-ultimate-vulnerability';
const exRank = '130801';
const all = (view: BattleView) => options(view, 'enemy').map(target => target.id);
const maxDream = (data: PlayerData) => param(skill(data, 'talent'), 0);
const maxSpare = (data: PlayerData) => trace(data, '1308101', 1) || 1;

function set(actor: string, key: string, amount: number): Effect {
  return { kind: 'counter', entity: actor, key, amount, set: true };
}

function resource(actor: string, key: string, amount: number, max: number, source: string): Effect {
  return { kind: 'counter', entity: actor, key, amount, max, resource: { source } };
}

function knots(view: BattleView, actor: string, target: string): number {
  return findModifier(view, actor, crimson, target)?.stacks ?? 0;
}

function debuff(m: Modifier): boolean {
  return m.values?.debuff === 1 || m.implant !== undefined;
}

// AcheronPassiveModifierTarget shuffles before stable sorting. Leave tied targets to the Runtime.
function ranked(view: BattleView, actor: string, within?: readonly string[]): Option[] {
  let candidates = options(view, 'enemy');
  if (within?.some(id => candidates.some(o => o.id === id))) candidates = candidates.filter(o => within.includes(o.id));
  for (const read of [
    (id: string) => knots(view, actor, id),
    (id: string) => Number(entity(view, id)?.definition.elite === true),
    (id: string) => view.modifiers.filter(m => m.holder === id && debuff(m)).length,
  ]) {
    if (candidates.length <= 1) break;
    const best = Math.max(...candidates.map(o => read(o.id)));
    candidates = candidates.filter(o => read(o.id) === best);
  }
  return candidates;
}

function mark(view: BattleView, actor: string, target: string, stacks: number): Effect {
  return buff(view, actor, crimson, '集真赤', target, [], {
    stacks, dispellable: false, inspection: { kind: 'other', recipients: [target] },
    onRemove(event) {
      return event.reason === 'holderDied' || event.reason === 'holderDeparted'
        ? [{ kind: 'counter', entity: actor, key: redirection, amount: stacks }] : [];
    },
  });
}

function transfer(data: PlayerData, within?: readonly string[]): Step {
  const actor = data.id;
  return { kind: 'compute', run(view) {
    const amount = counter(view, actor, redirection);
    if (!amount || !all(view).length) return [];
    const candidates = (v: BattleView) => ranked(v, actor, within);
    const place = (id: string, v: BattleView): Step[] => [
      set(actor, redirection, 0), mark(v, actor, id, knots(v, actor, id) + amount),
    ];
    const targets = candidates(view);
    return targets.length === 1 ? place(targets[0]!.id, view) : [{
      kind: 'choose', label: '集真赤·同优先级目标', input: 'random', options: candidates, select: place,
    }];
  } };
}

function gain(data: PlayerData, view: BattleView, amount: number, source: string, target?: string): Effect[] {
  const actor = data.id;
  const limit = maxDream(data);
  const added = Math.min(amount, limit - counter(view, actor, dream));
  const effects: Effect[] = [resource(actor, dream, amount, limit, source)];
  if (added > 0) {
    effects.push(target ? mark(view, actor, target, knots(view, actor, target) + added)
      : { kind: 'counter', entity: actor, key: redirection, amount: added });
  }
  if (amount > added && activeTrace(data, '1308101')) {
    effects.push(resource(actor, spare, amount - added, maxSpare(data), source));
  }
  return effects;
}

function bounces(label: string, count: number, ratio: number, fallback: string[] = []): Hit[] {
  return Array.from({ length: count }, (_, index) => ({
    targets: [], randomTarget: { label: label + '·弹射 ' + (index + 1), options: v => {
      const alive = options(v, 'enemy');
      return alive.length ? alive : fallback.map(id => ({ id, label: entity(v, id)!.definition.name }));
    } },
    scaling: { stat: 'atk', ratio },
  }));
}

function exAttack(data: PlayerData): Step {
  const actor = data.id;
  const label = '黄泉·奇缘星魂';
  const value = (index: number) => need(data.exRanks?.[exRank]?.[index], exRank);
  return { kind: 'compute', run: view => all(view).length ? [
    { kind: 'attack', attack: {
      actor, label, category: 'followUp', damageCategory: 'ultimate', element: data.element,
      hits: [{ targets: all(view), presentation: { pattern: 'aoe' }, scaling: { stat: 'atk', ratio: value(0) }, toughness: 30 },
        ...bounces(label, 6, value(3), all(view))],
      deferDefeat: 'chain', allowDepletedTarget: true,
    } },
    { kind: 'compute', run: next => gain(data, next, value(1), actor) }, transfer(data),
  ] : [] };
}

function reactions(data: PlayerData): Listener[] {
  const actor = data.id;
  const limit = data.exRanks?.[exRank]?.[2] ?? 0;
  const onStack = (event: Fact, view: BattleView): Effect[] => {
    const m = event.modifier;
    if (!m || event.reason || m.values?.beforeSkillUse || !debuff(m) || entity(view, m.holder)?.definition.team !== 'enemy' ||
        !event.context?.action || counter(view, actor, special) || counter(view, actor, actionLock(event))) return [];
    return [set(actor, actionLock(event), 1), ...gain(data, view, 1, m.source)];
  };
  const redirect = (view: BattleView): Effect[] => {
    if (!counter(view, actor, redirection) || !all(view).length) return [];
    return [{ kind: 'enqueue', request: { actor, label: '集真赤·转移', kind: 'ability', actorPolicy: 'living',
      priority: 'reaction', steps: [transfer(data)] } }];
  };
  const turnDream: Listener['run'] = (event, view) => {
    if (event.actor !== actor || data.eidolon < 2) return [];
    const targets = ranked(view, actor);
    const effects = gain(data, view, 1, actor, targets.length === 1 ? targets[0]!.id : undefined);
    if (targets.length > 1 && counter(view, actor, dream) < maxDream(data)) {
      effects.push({ kind: 'enqueue', request: { actor, label: '集真赤·回合开始', kind: 'ability',
        actorPolicy: 'living', priority: 'reaction', steps: [transfer(data)] } });
    }
    return effects;
  };
  return [
    { kind: 'modifierAdded', run: onStack }, { kind: 'modifierChanged', run: onStack },
    { kind: 'actionStarted', run: event => actionLock(event) === debuffLock ? [set(actor, debuffLock, 0)] : [] },
    { kind: 'actionCompleted', run: (event, view) => {
      const key = actionLock(event);
      return key === debuffLock || !counter(view, actor, key) ? redirect(view) : [{ kind: 'clearCounter', entity: actor, key }, ...redirect(view)];
    } },
    { kind: 'waveStarted', run: (_, view) => [set(actor, debuffLock, 0), ...redirect(view)] },
    { kind: 'turnStarted', run: event => event.actor === actor && limit ? [set(actor, used, 0)] : [] },
    { kind: 'turnStarted', run: turnDream },
    { kind: 'entitySpawned', run: ({ target }, view) => data.eidolon >= 4 && target &&
      entity(view, target)?.definition.team === 'enemy' ? [
        buff(view, actor, ultimateVulnerability, '终结技伤害易伤', target, [], {
          damageTaken: { damageCategory: 'ultimate', vulnerabilities: rank(data, '130804', 0) }, dispellable: false,
        }),
      ] : [] },
    { kind: 'attackEnded', run(event, view) {
      if (!event.actor || event.actor === actor || entity(view, event.actor)?.definition.team !== 'ally' ||
          counter(view, actor, used) >= limit || !event.targets?.some(id => knots(view, actor, id))) return [];
      return [
        { kind: 'counter', entity: actor, key: used, amount: 1 },
        { kind: 'enqueue', request: { actor, label: '黄泉·奇缘星魂', kind: 'followUp', exclusive: true,
          steps: [exAttack(data)] } },
      ];
    } },
  ];
}

function rain(data: PlayerData, view: BattleView, target: string, index: number, group: string[]): Step[] {
  const actor = data.id;
  const row = skill(data, ['rain', '130815', '130816'][index]!);
  const split = [[0.5, 0.5], [0.3, 0.3, 0.4], [1]][index]!;
  const markHere = findModifier(view, actor, crimson, target);
  const steps: Step[] = [];
  const hits: Hit[] = split.map(part => ({
    targets: [target], scaling: { stat: 'atk', ratio: param(row, 0) * part },
    toughness: need(row.toughness?.[0], String(row.id)) * part, ignoreWeakness: 1,
  }));
  if (markHere?.stacks) {
    if (activeTrace(data, '1308103')) {
      const stacks = Math.min(trace(data, '1308103', 1), (findModifier(view, actor, 'thunder-core', actor)?.stacks ?? 0) + 1);
      steps.push(buff(view, actor, 'thunder-core', '雷心', actor,
        [{ stat: 'all_dmg', amount: stacks * trace(data, '1308103', 0) }],
        { lifetime: duration(view, actor, trace(data, '1308103', 2)), stacks }));
    }
    const lost = Math.min(3, markHere.stacks);
    const remaining = markHere.stacks - lost;
    const change: Effect = remaining ? mark(view, actor, target, remaining)
      : { kind: 'removeModifier', id: markHere.id, reason: 'rainblade' };
    // Consume before committing the segment. A lethal first hit can leave the
    // holder pending defeat and therefore ineligible for modifier replacement.
    steps.push(change);
    hits.push({ targets: group, scaling: { stat: 'atk', ratio: param(row, 1) * (1 + lost) },
      toughness: need(row.toughness?.[1], String(row.id)), ignoreWeakness: 1 });
  }
  steps.push({ kind: 'attack', attack: {
    actor, label: row.name!, element: data.element, category: 'ultimate', hits, followUpTarget: target,
    presentation: { pattern: 'aoe', primary: target },
    deferDefeat: 'chain', completion: 'action',
  } }, transfer(data));
  return steps;
}

function finale(data: PlayerData, targets: string[]): Step {
  const actor = data.id;
  const row = skill(data, 'final');
  return { kind: 'compute', run(view) {
    const hits: Hit[] = [0.1, 0.9].map(part => ({
      targets, presentation: { pattern: 'aoe' as const }, scaling: { stat: 'atk', ratio: param(row, 0) * part },
      toughness: need(row.toughness?.[1], String(row.id)) * part, ignoreWeakness: 1,
    }));
    if (activeTrace(data, '1308103')) {
      hits.push(...bounces('雷心', trace(data, '1308103', 3), trace(data, '1308103', 4), targets));
    }
    return [
      ...view.modifiers.filter(m => m.key === crimson && m.source === actor)
        .map(m => ({ kind: 'removeModifier' as const, id: m.id, reason: 'rainblade' })),
      set(actor, redirection, 0),
      { kind: 'attack', attack: { actor, label: row.name!, element: data.element, category: 'ultimate',
        hits, completion: 'chainEnd', deferDefeat: 'chain', allowDepletedTarget: true } },
    ];
  } };
}

function ultimate(data: PlayerData, view: BattleView, target: string): Step[] {
  const actor = data.id;
  // Skill31–34 share DamagePerformFinish. Keep the area roster through limbo.
  const group = all(view);
  const chooseRain = (index: number): Step => ({
    kind: 'choose', input: 'player', label: '啼泽雨斩 · ' + (index + 1),
    options: v => options(v, 'enemy'), select: (selected, v) => rain(data, v, selected, index, group),
    onEmpty: () => [],
  });
  return [{ kind: 'call', label: skill(data, 'ultimate').name!, exclusive: true, steps: [
    ...all(view).map(holder => buff(view, actor, resistance, '全属性抗性降低', holder, [], {
      damageTaken: { resistanceReduction: param(skill(data, 'talent'), 1) },
      values: { debuff: 1 }, dispellable: false,
    })),
    ...rain(data, view, target, 0, group), chooseRain(1), chooseRain(2), finale(data, group),
    { kind: 'compute', run(next) {
      const stored = counter(next, actor, spare);
      return [
        ...next.modifiers.filter(m => m.source === actor && m.key === resistance)
          .map(m => ({ kind: 'removeModifier' as const, id: m.id, reason: 'ultimateFinished' })),
        set(actor, special, 0),
        ...(stored ? [resource(actor, spare, -stored, maxSpare(data), actor), ...gain(data, next, stored, actor),
          transfer(data)] : []),
      ];
    } },
  ] }];
}

export function acheronProfile(data: PlayerData): EntityProfile {
  const actor = data.id;
  const row = skill(data, 'skill');
  const cost = need(row.cost, String(row.id));
  const limit = maxDream(data);
  const exLimit = data.exRanks?.[exRank]?.[2];
  const basicSkill = basic(data);
  const bypass = data.eidolon >= 6 ? { ignoreWeakness: 1 } : {};
  return {
    id: actor, listeners: () => reactions(data),
    skills: [
      data.eidolon < 6 ? basicSkill : { ...basicSkill, plan: (view, owner, target) =>
        basicSkill.plan(view, owner, target).map(step => step.kind === 'attack' ? {
          ...step, attack: { ...step.attack, hits: step.attack.hits.map(hit => ({ ...hit, ...bypass })) },
        } : step) },
      { id: 'skill', category: 'skill', name: row.name!, copyable: true,
        legal: view => view.points >= cost, targets: view => options(view, 'enemy'),
        pay: () => [{ kind: 'points', actor, amount: -cost }],
        plan(view, owner, target) {
          if (!target) return [];
          const adjacent = formationNeighbors(view.entities, 'enemy', target).map(e => e.definition.id);
          const hits: Hit[] = [];
          for (const part of [0.1, 0.1, 0.1, 0.7]) {
            hits.push({ targets: [target], scaling: { stat: 'atk', ratio: param(row, 0) * part },
              toughness: need(row.toughness?.[0], String(row.id)) * part, ...bypass });
            if (adjacent.length) hits.push({ targets: adjacent, scaling: { stat: 'atk', ratio: param(row, 1) * part },
              toughness: need(row.toughness?.[2], String(row.id)) * part, ...bypass });
          }
          return [...gain(data, view, param(row, 2), owner, target), { kind: 'attack', attack: {
            actor, label: row.name!, category: 'skill', element: data.element, hits, followUpTarget: target, deferDefeat: true,
            presentation: { pattern: 'blast', primary: target },
          } }];
        },
      },
      { id: 'ultimate', category: 'ultimate', name: skill(data, 'ultimate').name!,
        targets: view => options(view, 'enemy'),
        legal: view => counter(view, actor, dream) >= limit && !counter(view, actor, special),
        pay: () => [resource(actor, dream, -limit, limit, actor), set(actor, special, 1)],
        plan: (view, _, target) => target ? ultimate(data, view, target) : [],
      },
    ],
    activateUltimate(view, _, source) {
      const missing = limit - counter(view, actor, dream);
      return missing && !counter(view, actor, special) ? [...gain(data, view, missing, source), transfer(data)] : [];
    },
    skillUse: [{
      id: 'acheron-passive',
      after: (_, use) => [transfer(data, use.target ? [use.target] : undefined)],
    }],
    afterAttack(view, attack, targets) {
      return counter(view, actor, redirection) && !counter(view, actor, special) ?
        [transfer(data, attack.followUpTarget ? [attack.followUpTarget, ...targets] : targets)] : [];
    },
    attackCategoryAliases: ({ attack }) => data.eidolon >= 6 && attack.actor === actor &&
      (attack.category === 'basic' || attack.category === 'skill') ? ['ultimate'] : [],
    hit({ attack, target }, view) {
      if (attack.actor !== actor) return {};
      const critRate = data.eidolon >= 1 && view.modifiers.some(modifier => modifier.holder === target && debuff(modifier))
        ? rank(data, '130801', 0) : 0;
      const penetration = data.eidolon >= 6 && hasDamageCategory(attack, 'ultimate') ? rank(data, '130806', 0) : 0;
      const adjustment = { critRate, penetration };
      if (attack.category === 'technique' || attack.damageKind === 'additional' ||
          attack.damageKind === 'dot' || !activeTrace(data, '1308102')) return adjustment;
      const allies = view.entities.filter(e => e.definition.id !== actor && e.definition.team === 'ally' &&
        e.definition.path === data.path && !e.departed).length;
      const effectiveAllies = Math.min(2, allies + Number(data.eidolon >= 2 && allies >= 1));
      return effectiveAllies ? { ...adjustment, original: [trace(data, '1308102', effectiveAllies - 1)] } : adjustment;
    },
    inspection(owner, subject, view) {
      if (subject !== owner) {
        const knot = findModifier(view, owner, crimson, subject);
        const ult = skill(data, 'ultimate');
        return knot ? {
          resources: [{ id: crimson, holder: subject, name: '集真赤', value: knot.stacks!, max: limit, display: 'integer' }],
          parameters: [{ modifier: knot.id, values: { baseRatio: param(ult, 1), stackRatio: param(ult, 4) } }],
        } : {};
      }
      const core = findModifier(view, owner, 'thunder-core', owner);
      return { parameters: core ? [{ modifier: core.id, values: {
        perStack: trace(data, '1308103', 0), maxStacks: trace(data, '1308103', 1),
      } }] : [], resources: [
        { id: dream, holder: actor, name: '残梦', value: counter(view, actor, dream), max: limit, display: 'integer' },
        ...(activeTrace(data, '1308101') ? [{ id: spare, holder: actor, name: '四相断我',
          value: counter(view, actor, spare), max: maxSpare(data), display: 'integer' as const }] : []),
        ...(exLimit ? [{ id: used, holder: actor, name: '奇缘追击剩余次数',
          value: exLimit - counter(view, actor, used), max: exLimit, display: 'integer' as const }] : []),
      ] };
    },
  };
}

export function acheronPassive(data: PlayerData): Step[] {
  if (!activeTrace(data, '1308101')) return [];
  return [{ kind: 'compute', run: view => gain(data, view, trace(data, '1308101', 0), data.id) }, transfer(data)];
}

export function acheronOpening(data: PlayerData): Step[] {
  const actor = data.id;
  const row = skill(data, 'technique');
  const attack: Step = { kind: 'compute', run(view) {
    return [
      resource(actor, spare, param(row, 1), maxSpare(data), actor),
      { kind: 'attack', attack: { actor, label: row.name!, category: 'technique', element: data.element,
        hits: [{ targets: all(view), scaling: { stat: 'atk', ratio: param(row, 0) },
          toughness: need(row.toughness?.[0], String(row.id)), ignoreWeakness: 1 }] } },
    ];
  } };
  return [{ kind: 'compute', run: view => [buff(view, actor, 'technique-active', row.name!, actor, [], {
    visible: false, listeners: [{ kind: 'waveStarted', run: () => [{ kind: 'enqueue', request: {
      actor, kind: 'ability', priority: 'reaction', label: row.name!, steps: [attack],
    } }] }],
  })] }, attack];
}

export const acheronDefinition: CharacterDefinition = {
  avatarId: 1308, form: 0, maxSupportedEidolon: 6, openingRules: { initiates: true },
  profiles: data => [acheronProfile(data)], passive: acheronPassive,
  entryParts(choice, data) {
    if (choice.kind === 'passive') return [{ phase: 'enter', priority: -80, steps: acheronPassive(data) }];
    if (choice.kind === 'technique') return [{ phase: 'enter', priority: -60, steps: acheronOpening(data) }];
    return undefined;
  },
};
