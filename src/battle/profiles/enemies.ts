import { isBroken } from '../toughness.js';
import { inputFingerprint } from '../replay-identity.js';
import type { StatSeed } from '../../stat/types.js';
import { effectProbability } from '../break.js';
import {
  availableEnemySlots, formationNeighbors, formationOccupants, formationPosition, formationTargets,
  isFormationOccupant, isFormationTarget,
} from '../formation.js';
import type { EnemyData, SkillData, WaveOneData } from '../scene-types.js';
import type {
  AttackPresentation, BattleView, Effect, Element, EntityDefinition, EntityProfile, EntityState, Hit, Listener,
  Modifier, Option, Skill, Step,
} from '../types.js';

const fireBrand = 'eagle-brand';
const moonBrand = 'oronyx-brand';
const charge = 'enemy-charge';
const wind = 'wind-action';
const entangled = 'enemy-entangle';
const ai = 'attackSequence';
const extraTurn = 'extraActionTurn';
const extraLocked = 'chargingAction';
const group = { griffin: 402301, unicorn: 402302, eagle: 402201 } as const;

function skillData(data: EnemyData, id: number): SkillData {
  const record = data.skills[String(id)];
  if (!record) throw new Error(`缺少敌方技能数据 ${data.monsterId}/${id}`);
  return record;
}

function param(skill: SkillData, index: number): number {
  const value = skill.params[index];
  if (value === undefined || !Number.isFinite(value)) {
    throw new Error(`缺少敌方技能参数 ${skill.id}/${index}`);
  }
  return value;
}

function seed(value: number, white = false): StatSeed {
  return white
    ? { mode: 'split', white: value, convertible: value, converted: 0 }
    : { mode: 'split', convertible: value, converted: 0 };
}

export interface BoundEnemyData extends EnemyData {
  readonly occurrenceId?: string;
  readonly profileId?: string;
}

export const enemyProfileId = (data: BoundEnemyData) => data.profileId ?? data.id;

export function nextSummonGeneration(view: BattleView, data: BoundEnemyData, source: string): number {
  if (data.occurrenceId === undefined) return 1;
  const profile = enemyProfileId(data);
  return view.entities.reduce((latest, { definition }) => definition.summonSource === source && definition.profile === profile
    ? Math.max(latest, definition.summonGeneration ?? 0) : latest, 0) + 1;
}

export function enemyDefinition(data: BoundEnemyData, slot: number, id = data.id, summoner?: string,
  generation?: number, summonSource = summoner): EntityDefinition {
  return {
    id, name: data.name, profile: enemyProfileId(data), team: 'enemy', slot, level: data.level, monsterId: data.monsterId,
    initialAgRatio: data.initialAgRatio ?? (data.occurrenceId === undefined && data.monsterId === 402301001 ? 0.5 : 1),
    toughness: data.toughness, weaknesses: data.weaknesses, resistances: data.resistances,
    ...(data.debuffRes ? { debuffRes: data.debuffRes } : {}),
    elite: data.rank === 'Elite' || data.rank === 'LittleBoss' || data.rank === 'BigBoss',
    stats: {
      hp: seed(data.hp, true), atk: seed(data.atk, true), def: seed(data.def, true), spd: seed(data.spd, true),
      crit_rate: seed(0), crit_dmg: seed(0.2), effect_hit: seed(data.effectHit ?? 0),
      effect_res: seed(data.effectRes), sp_rate: seed(0),
    },
    ...(summoner === undefined ? {} : { summoner }),
    ...(data.occurrenceId === undefined ? {} : { enemyOccurrence: data.occurrenceId,
      ...(summonSource === undefined ? {} : { summonSource }),
      ...(generation === undefined ? {} : { summonGeneration: generation }) }),
  };
}

function findEntity(view: BattleView, id: string): EntityState | undefined {
  return view.entities.find((entity) => entity.definition.id === id);
}

function living(view: BattleView, team: 'ally' | 'enemy'): readonly EntityState[] {
  return view.entities.filter((entity) => entity.definition.team === team && isFormationTarget(entity))
    .toSorted((a, b) => a.definition.slot - b.definition.slot);
}

function option(entity: EntityState): Option {
  return { id: entity.definition.id, label: entity.definition.name };
}

function status(view: BattleView, holder: string, key: string, source?: string): Modifier | undefined {
  return view.modifiers.find((modifier) => modifier.holder === holder && modifier.key === key &&
    (source === undefined || modifier.source === source));
}

function remove(modifier: Modifier, reason: string): Effect {
  return { kind: 'removeModifier', id: modifier.id, reason };
}

function counter(entity: string, key: string, amount: number): Effect {
  return { kind: 'counter', entity, key, amount, set: true };
}

function numericCounter(view: BattleView, entity: string, key: string, initial = 0): number {
  return findEntity(view, entity)?.counters[key] ?? initial;
}

function isAlive(view: BattleView, id: string): boolean {
  return (findEntity(view, id)?.hp ?? 0) > 0;
}

function hit(targets: readonly string[], ratio: number, receivedEnergy = 0): Hit {
  return { targets, scaling: { stat: 'atk', ratio }, crit: false, energyOnHit: receivedEnergy };
}

function attack(actor: string, label: string, element: Element, hits: readonly Hit[], additional = false,
  presentation?: AttackPresentation): Step {
  return { kind: 'attack', attack: {
    actor, label, category: 'skill', element, hits,
    ...(presentation ? { presentation } : {}),
    ...(additional ? { damageKind: 'additional' } : {}),
  } };
}

function oneTarget(data: SkillData, element: Element): Skill {
  const label = data.name ?? String(data.id);
  return {
    id: String(data.id), name: label, category: 'skill',
    targets: (view) => living(view, 'ally').map(option),
    plan: (_view, actor, target) => target === undefined ? [] : [
      attack(actor, label, element, [hit([target], param(data, 0), data.energy)], false, { pattern: 'single', primary: target }),
    ],
  };
}

function pendingLock(view: BattleView, actor: string): readonly Modifier[] {
  return view.modifiers.filter((modifier) => modifier.key === charge && modifier.source === actor);
}

function clearLocks(view: BattleView, actor: string, reason: string): Effect[] {
  return pendingLock(view, actor).map((modifier) => remove(modifier, reason));
}

function cancelSecondAction(view: BattleView, actor: string, reason: string): Effect[] {
  return view.requests.filter((request) => request.actor === actor && request.kind === 'extraAction' && request.stage !== 'executing')
    .map((request) => ({ kind: 'cancelRequest', id: request.id, reason }));
}

function unlockOnBreak(owner: string, kind: 'griffin' | 'unicorn'): Listener {
  const repeatFlags = kind === 'griffin' ? [2, 4] : [2, 5];
  const chargeFlag = kind === 'griffin' ? 5 : 3;
  const resetFlag = kind === 'griffin' ? 1 : 4;
  return {
    kind: 'toughnessBroken',
    run: (event, view) => {
      if (event.target !== owner || !isAlive(view, owner)) return [];
      const flag = numericCounter(view, owner, ai, 1);
      const next = repeatFlags.includes(flag) ? flag - 1 : flag === chargeFlag ? resetFlag : flag;
      return [counter(owner, ai, next), counter(owner, extraLocked, 0), ...clearLocks(view, owner, '弱点击破解除锁定'),
        ...cancelSecondAction(view, owner, '弱点击破取消第二动')];
    },
  };
}

function interruptSecondActionOnControl(owner: string, kind: 'modifierAdded' | 'modifierChanged'): Listener {
  return { kind, run: (event, view) => event.target === owner && event.modifier?.blocksAction
    ? cancelSecondAction(view, owner, '受控取消第二动') : [] };
}

export function repeatEnemyAction(owner: string): Listener {
  return {
    kind: 'skillEnded',
    run: (event, view) => {
      if (event.actor !== owner || view.active !== owner || !isAlive(view, owner)) return [];
      const entity = findEntity(view, owner);
      const turn = entity?.turns;
      if (turn === undefined || numericCounter(view, owner, extraLocked) ||
          numericCounter(view, owner, extraTurn, -1) === turn ||
          entity && isBroken(entity) ||
          view.modifiers.some(modifier => modifier.holder === owner && modifier.blocksAction)) return [];
      return [
        counter(owner, extraTurn, turn),
        { kind: 'enqueue', request: { kind: 'extraAction', actor: owner, label: '敌方额外行动', phase: 'actionEnd',
          priority: 'afterUltimate', interruptBeforeStart: true,
          eligible: latest => findEntity(latest, owner)?.turns === turn && latest.active === owner } },
      ];
    },
  };
}

function lockTarget(view: BattleView, actor: string, target: string, label: string): Effect {
  return { kind: 'modifier', modifier: {
    id: `${actor}:lock:${target}:${view.revision}`, source: actor, holder: target, key: charge, name: label,
  } };
}

function lockChoice(actor: string, label: string, mark: string, remaining: number,
  selected: readonly string[] = [], source?: string): readonly Step[] {
  if (remaining === 0) return [];
  return [{
    kind: 'compute',
    run: (view) => {
      const remainingUnits = living(view, 'ally').filter(({ definition }) => !selected.includes(definition.id));
      if (!remainingUnits.length) return [];
      const marked = remainingUnits.filter(({ definition }) => status(view, definition.id, mark, source));
      const candidates = marked.length ? marked : remainingUnits;
      return [{
        kind: 'choose', label, input: 'random', options: () => candidates.map(option),
        select: (id, latest) => [
          lockTarget(latest, actor, id, label), ...lockChoice(actor, label, mark, remaining - 1, [...selected, id], source),
        ],
      }];
    },
  }];
}

function lockSkill(data: SkillData, mark: string, count: number, source?: string): Skill {
  const label = data.name ?? String(data.id);
  return {
    id: String(data.id), name: label, category: 'skill',
    plan: (view, actor) => [
      ...clearLocks(view, actor, '重新蓄力'),
      counter(actor, extraLocked, 1),
      ...lockChoice(actor, label, mark, count, [], source),
    ],
  };
}

interface MarkParameters {
  readonly sources?: { readonly griffin?: string; readonly unicorn?: string };
  readonly drain: number;
  readonly fire: number;
  readonly mixedHp: number;
  readonly entangleChance: number;
  readonly entangleTurns: number;
  readonly entangleDelay: number;
  readonly entangleRatio: number;
  readonly moon: number;
}

function markParameters(griffin: EnemyData | undefined, unicorn: EnemyData | undefined, isolate = false): MarkParameters {
  const first = griffin && skillData(griffin, group.griffin * 1000 + 5);
  const second = unicorn && skillData(unicorn, group.unicorn * 1000 + 6);
  return {
    ...(isolate ? { sources: {
      ...(griffin ? { griffin: griffin.id } : {}), ...(unicorn ? { unicorn: unicorn.id } : {}),
    } } : {}),
    drain: first ? param(first, 0) : 0, fire: first ? param(first, 1) : 0, mixedHp: first ? param(first, 2) : 0,
    entangleChance: second ? param(second, 0) : 0, entangleTurns: second ? param(second, 1) : 0,
    entangleDelay: second ? param(second, 2) : 0, entangleRatio: second ? param(second, 3) : 0,
    moon: second ? param(second, 4) : 0,
  };
}

function entangleApplication(actor: string, target: string, rules: MarkParameters): Step {
  const chance: Step = {
    kind: 'chance', label: '印记纠缠',
    probability: (view) => effectProbability(rules.entangleChance,
      view.stat(actor, 'effect_hit'), view.stat(target, 'effect_res')),
    success: (view) => {
      if (!isAlive(view, target)) return [];
      const existing = status(view, target, entangled, actor);
      const id = existing?.id ?? `${actor}:entangle:${target}:${view.revision}`;
      const damageBase = view.stat(actor, 'atk') * rules.entangleRatio;
      const modifier: Modifier = {
        id, key: entangled, name: '印记纠缠', holder: target, source: actor, blocksAction: true,
        lifetime: { entity: target, turns: rules.entangleTurns }, stacks: 1,
        values: { attackBasedDamage: damageBase, debuff: 1, control: 1 },
        listeners: [
          {
            kind: 'attackEnded',
            run: (event, latest) => {
              if (!event.targets?.includes(target)) return [];
              const current = latest.modifiers.find((item) => item.id === id);
              if (!current || (current.stacks ?? 1) >= 5) return [];
              return [{ kind: 'modifier', modifier: { ...current, stacks: (current.stacks ?? 1) + 1 } }];
            },
          },
          {
            kind: 'turnStarted',
            run: (event, latest) => {
              if (event.actor !== target) return [];
              const current = latest.modifiers.find((item) => item.id === id);
              return [{ kind: 'enqueue', request: {
                kind: 'ability', scope: 'attached', actor: target, label: '印记纠缠结算', actorPolicy: 'living',
                steps: [{ kind: 'attack', attack: {
                  actor, label: '纠缠', category: 'skill', element: 'quantum', damageKind: 'additional', allowDefeatedSource: true,
                  hits: [{ targets: [target], flat: damageBase * (current?.stacks ?? 1), crit: false }],
                } }],
              } }];
            },
          },
        ],
      };
      return [{ kind: 'batch', effects: [
        { kind: 'modifier', modifier },
        { kind: 'advanceBatch', targets: [{ entity: target, ratio: -rules.entangleDelay }] },
      ] }];
    },
  };
  return { kind: 'compute', run: (view) => isAlive(view, target) ? [chance] : [] };
}

function applyBrand(view: BattleView, actor: string, target: string, key: string, rules: MarkParameters): readonly Step[] {
  if (!isAlive(view, target)) return [];
  const partner = key === fireBrand ? rules.sources?.unicorn : rules.sources?.griffin;
  const first = status(view, target, key, rules.sources ? actor : undefined);
  const second = !rules.sources || partner ? status(view, target, key === fireBrand ? moonBrand : fireBrand, partner) : undefined;
  if (second) {
    const holder = findEntity(view, target);
    if (!holder) return [];
    return [
      remove(second, '触发混合印记'),
      ...(first ? [remove(first, '触发混合印记')] : []),
      { kind: 'loseHp', source: actor, target, amount: holder.maxHp * rules.mixedHp },
      { kind: 'energy', entity: target, amount: -rules.drain },
      entangleApplication(actor, target, rules),
    ];
  }
  if (!first) {
    return [{ kind: 'modifier', modifier: {
      id: `${actor}:brand:${target}:${view.revision}`, key, holder: target, source: actor, stacks: 1,
      name: key === fireBrand ? '艾格勒印记' : '欧洛尼斯印记',
    } }];
  }
  if (key === fireBrand) {
    return [
      remove(first, '两层艾格勒印记'),
      { kind: 'energy', entity: target, amount: -rules.drain },
      attack(actor, '艾格勒印记', 'fire', [hit([target], rules.fire)], true),
    ];
  }
  return [
    remove(first, '两层欧洛尼斯印记'),
    attack(actor, '欧洛尼斯印记', 'quantum', [hit([target], rules.moon)], true),
    entangleApplication(actor, target, rules),
  ];
}

function applyBrands(actor: string, targets: readonly string[], key: string, rules: MarkParameters): Step[] {
  return targets.map((target) => ({ kind: 'compute', run: (view) => applyBrand(view, actor, target, key, rules) }));
}

function clearMoonBrand(source?: string): Listener {
  return {
    kind: 'skillStarted',
    run: (event, view) => {
      if (!event.actor || event.category !== 'ultimate') return [];
      const mark = status(view, event.actor, moonBrand, source);
      return mark ? [remove(mark, '施放终结技')] : [];
    },
  };
}

function clearFireBrand(source?: string): Listener {
  return {
    kind: 'entityDied',
    run: (event, view) => {
      if (!event.actor || !event.target || event.reason === 'summonerDied' ||
          findEntity(view, event.actor)?.definition.team !== 'ally' ||
          findEntity(view, event.target)?.definition.team !== 'enemy') return [];
      const attackerMark = status(view, event.actor, fireBrand, source);
      if (attackerMark) return [remove(attackerMark, '造成致命伤害')];
      const marked = (latest: BattleView) => living(latest, 'ally')
        .filter(({ definition }) => status(latest, definition.id, fireBrand, source)).map(option);
      if (!marked(view).length) return [];
      return [{ kind: 'enqueue', request: {
        kind: 'ability', actor: event.actor, label: '解除艾格勒印记', actorPolicy: 'present',
        steps: [{ kind: 'compute', run: (latest) => {
          if (!marked(latest).length) return [];
          return [{ kind: 'choose', label: '解除艾格勒印记', input: 'random',
            options: marked,
            select: (id, current) => {
              const mark = status(current, id, fireBrand, source);
              return mark ? [remove(mark, '我方消灭敌方目标')] : [];
            },
          }];
        },
        }],
      } }];
    },
  };
}

function clearEliteStatuses(owner: string, mark: string): Listener {
  return {
    kind: 'entityDied',
    run: (event, view) => event.target === owner
      ? view.modifiers.filter((modifier) => modifier.source === owner &&
          (modifier.key === mark || modifier.key === charge))
        .map((modifier) => remove(modifier, '施加者死亡'))
      : [],
  };
}

function eagleReinforcements(view: BattleView, actor: string, data: EnemyData, skill: SkillData): Effect[] {
  const prefix = `${actor}:eagle:`;
  const previous = view.entities.filter((entity) =>
    entity.definition.team === 'enemy' && entity.definition.summoner === actor &&
    entity.definition.profile === enemyProfileId(data) && entity.definition.id.startsWith(prefix) && isFormationOccupant(entity));
  const releasing = new Set(previous.map(({ definition }) => definition.id));
  const capacity = availableEnemySlots(view.entities, view.enemyCapacity, releasing);
  if (capacity === 0) return [];
  const remaining = formationOccupants(view.entities, 'enemy').filter(({ definition }) => !releasing.has(definition.id));
  const left = remaining[0];
  const right = remaining.at(-1);
  if (!left || !right) throw new Error(`召唤者 ${actor} 缺少站位`);
  const generation = numericCounter(view, actor, 'eagleGeneration') + 1;
  // The summon ability alternates SetTargetTeamLocation KeepOnFirst and KeepOnLast.
  const leftSlot = Math.min(...remaining.map(({ definition }) => definition.slot));
  const rightSlot = Math.max(...remaining.map(({ definition }) => definition.slot));
  const leftPosition = formationPosition(left.definition);
  const rightPosition = formationPosition(right.definition);
  const placements = [
    { slot: leftSlot - 1, position: leftPosition - 2 },
    { slot: rightSlot + 1, position: rightPosition + 2 },
    { slot: leftSlot - 2, position: leftPosition - 4 },
    { slot: rightSlot + 2, position: rightPosition + 4 },
  ];
  return [
    ...previous.map(({ definition, hp }): Effect => ({ kind: 'loseHp', source: actor, target: definition.id, amount: hp })),
    counter(actor, 'eagleGeneration', generation),
    ...placements.slice(0, capacity).map(({ slot, position }, index): Effect => ({
      kind: 'spawn', entity: {
        ...enemyDefinition(data, slot, `${prefix}${generation}:${index + 1}`, actor, generation),
        position,
      },
      ratio: param(skill, index + 1),
    })),
  ];
}

function sweep(
  data: SkillData,
  kind: 'griffin' | 'unicorn',
  rules: MarkParameters,
  summon?: EnemyData,
): Skill {
  const label = data.name ?? String(data.id);
  const griffin = kind === 'griffin';
  return {
    id: String(data.id), name: label, category: 'skill',
    plan: (view, actor) => {
      const targets = formationTargets(view.entities, 'ally', griffin ? 'leftToRight' : 'rightToLeft').slice(0, 3)
        .map(({ definition }) => definition.id);
      const reinforcement = summon ? eagleReinforcements(view, actor, summon, data) : [];
      const brand = griffin ? fireBrand : moonBrand;
      const hits = targets.map((target): Hit => ({
        ...hit([target], param(data, 0), data.energy),
        after: (latest, holder) => applyBrand(latest, actor, holder, brand, rules),
      }));
      return [
        ...(reinforcement.length ? [{ kind: 'batch' as const, effects: reinforcement }] : []),
        attack(actor, label, griffin ? 'fire' : 'quantum', hits),
      ];
    },
  };
}

function retainedLocks(view: BattleView, actor: string): string[] {
  const locks = new Set(pendingLock(view, actor).map((modifier) => modifier.holder));
  return living(view, 'ally').map((e) => e.definition.id).filter((id) => locks.has(id));
}

function completeCharge(view: BattleView, actor: string): Effect[] {
  // OneMorePerTurn is restored by the charged attack for later natural turns.
  return [
    ...clearLocks(view, actor, '完成蓄力技能'),
    counter(actor, extraTurn, findEntity(view, actor)?.turns ?? -1),
    counter(actor, extraLocked, 0),
  ];
}

function releaseWithLocks(
  view: BattleView,
  actor: string,
  label: string,
  count: number,
  release: (view: BattleView, targets: readonly string[]) => readonly Step[],
): readonly Step[] {
  const locked = retainedLocks(view, actor);
  // Preserve surviving locks. A missing lock is replaced from the current legal formation.
  if (locked.length >= count || living(view, 'ally').length === locked.length) return release(view, locked);
  return [{
    kind: 'choose', label: `${label}：重锁目标`, input: 'random',
    options: (latest) => living(latest, 'ally').filter(({ definition }) => !locked.includes(definition.id)).map(option),
    select: (id, latest) => [
      lockTarget(latest, actor, id, label),
      { kind: 'compute', run: (next) => releaseWithLocks(next, actor, label, count, release) },
    ],
  }];
}

function chargedAttack(data: SkillData, kind: 'griffin' | 'unicorn', rules: MarkParameters): Skill {
  const label = data.name ?? String(data.id);
  return {
    id: String(data.id), name: label, category: 'skill',
    plan: (view, actor) => releaseWithLocks(view, actor, label, kind === 'griffin' ? 1 : 2, (latest, locked) => {
      const first = locked[0];
      if (first === undefined) return completeCharge(latest, actor);
      if (kind === 'griffin') {
        const adjacent = formationNeighbors(latest.entities, 'ally', first).toReversed()
          .map(({ definition }) => definition.id);
        const splash = adjacent.length ? [hit(adjacent, param(data, 1) / 4, (data.energy ?? 0) / 4)] : [];
        const hits = Array.from({ length: 4 }, () => [hit([first], param(data, 0) / 4, (data.energy ?? 0) / 4), ...splash]).flat();
        return [
          attack(actor, label, 'fire', hits, false, { pattern: 'blast', primary: first }),
          ...applyBrands(actor, [first, ...adjacent], fireBrand, rules),
          ...completeCharge(latest, actor),
        ];
      }
      const last = locked[locked.length - 1] ?? first;
      const weight = locked.length / 6;
      const receivedEnergy = (data.energy ?? 0) * weight;
      const direct = (target: string): Hit => hit([target], param(data, 0) * weight, receivedEnergy);
      const middle = Array.from({ length: 2 / locked.length }, () => locked.map(direct)).flat();
      return [
        attack(actor, label, 'quantum', [direct(first), direct(last), ...middle, direct(first), direct(last)]),
        ...applyBrands(actor, locked, moonBrand, rules),
        ...completeCharge(latest, actor),
      ];
    }),
  };
}

function eliteProfile(
  data: EnemyData,
  kind: 'griffin' | 'unicorn',
  rules: MarkParameters,
  summon?: EnemyData,
): EntityProfile {
  const id = group[kind] * 1000;
  const griffin = kind === 'griffin';
  const transition = (skill: Skill, flags: readonly number[], next: (flag: number) => number): Skill => ({
    ...skill,
    legal: (view, actor) => flags.includes(numericCounter(view, actor, ai, 1)),
    plan: (view, actor, target) => [
      counter(actor, ai, next(numericCounter(view, actor, ai, 1))),
      ...skill.plan(view, actor, target),
    ],
  });
  return {
    id: data.id,
    skills: [
      transition(oneTarget(skillData(data, id + 1), griffin ? 'fire' : 'quantum'),
        griffin ? [1, 3] : [1, 4], (flag) => flag + 1),
      transition(sweep(skillData(data, id + 2), kind, rules, summon), griffin ? [2] : [5], () => griffin ? 3 : 1),
      transition(lockSkill(skillData(data, id + 3), griffin ? fireBrand : moonBrand, griffin ? 1 : 2,
        griffin ? rules.sources?.griffin : rules.sources?.unicorn),
        griffin ? [4] : [2], () => griffin ? 5 : 3),
      transition(chargedAttack(skillData(data, id + 4), kind, rules), griffin ? [5] : [3], () => griffin ? 1 : 4),
    ],
    listeners: (owner) => [
      repeatEnemyAction(owner), unlockOnBreak(owner, kind),
      interruptSecondActionOnControl(owner, 'modifierAdded'), interruptSecondActionOnControl(owner, 'modifierChanged'),
      clearEliteStatuses(owner, griffin ? fireBrand : moonBrand),
      griffin ? clearFireBrand(rules.sources?.griffin) : clearMoonBrand(rules.sources?.unicorn),
    ],
  };
}

function windGranted(view: BattleView, actor: string, target: string): Effect {
  const id = `wind:${target}:${view.revision}`;
  const backToBack = 'windActionTurn';
  return { kind: 'modifier', modifier: {
    id, key: wind, name: '风行', holder: target, source: actor,
    listeners: [
      {
        kind: 'turnEnded',
        run: (event, latest) => {
          if (event.actor !== target || !isAlive(latest, target)) return [];
          const turn = findEntity(latest, target)?.turns;
          if (turn === undefined || numericCounter(latest, target, backToBack, -1) === turn) return [];
          return [
            counter(target, backToBack, turn + 1),
            { kind: 'advanceBatch', targets: [{ entity: target, ratio: 1 }] },
          ];
        },
      },
      {
        kind: 'toughnessBroken',
        run: (event) => event.target === target ? [{ kind: 'removeModifier', id, reason: '弱点击破' }] : [],
      },
    ],
  } };
}

function eagleProfile(data: EnemyData): EntityProfile {
  const attackData = skillData(data, group.eagle * 1000 + 1);
  const supportData = skillData(data, group.eagle * 1000 + 2);
  const windTargets = (view: BattleView, actor: string): readonly Option[] => living(view, 'enemy')
    .filter(({ definition }) => definition.id !== actor && !status(view, definition.id, wind))
    .map(option);
  const windCooldown = 12;
  const enableWind = (view: BattleView, actor: string): boolean =>
    numericCounter(view, actor, 'harpySkillUsed') > 0 && windTargets(view, actor).length > 0 &&
    view.av - numericCounter(view, actor, 'harpyWindAV', -windCooldown) >= windCooldown;
  return {
    id: data.id,
    skills: [
      { ...oneTarget(attackData, 'wind'), enemyAi: (view, actor) => !enableWind(view, actor) },
      {
        id: String(supportData.id), name: supportData.name ?? '如流星闪耀', category: 'skill',
        enemyAi: enableWind, targets: windTargets,
        plan: (view, actor, target) => target === undefined ? [] : [
          counter(actor, 'harpyWindAV', view.av), windGranted(view, actor, target),
        ],
      },
    ],
    listeners: (owner) => [{
      kind: 'skillEnded',
      run: (event, view) => {
        if (!event.actor || findEntity(view, event.actor)?.definition.profile !== enemyProfileId(data) || !isAlive(view, owner)) return [];
        return [counter(owner, 'harpySkillUsed', 1)];
      },
    }],
  };
}

export function brandEnemyProfile(data: EnemyData, partner?: EnemyData, summon?: EnemyData): EntityProfile {
  const griffin = data.monsterId === 402301001;
  return data.monsterId === 402201001 ? eagleProfile(data) :
    eliteProfile(data, griffin ? 'griffin' : 'unicorn',
      markParameters(griffin ? data : partner, griffin ? partner : data, true), summon);
}

export function createEnemyProfiles(data: WaveOneData): readonly EntityProfile[] {
  data = { ...data, enemies: structuredClone(data.enemies), summon: structuredClone(data.summon) };
  const griffin = data.enemies.find((entry) => entry.monsterId === 402301001);
  const unicorn = data.enemies.find((entry) => entry.monsterId === 402302001);
  if (!griffin || !unicorn || data.summon.monsterId !== 402201001) {
    throw new Error('第一波敌方身份与关卡版本锁不符');
  }
  const rules = markParameters(griffin, unicorn);
  const inputKey = inputFingerprint({ unicorn, griffin, summon: data.summon });
  return [
    eliteProfile(unicorn, 'unicorn', rules),
    eliteProfile(griffin, 'griffin', rules, data.summon),
    eagleProfile(data.summon),
  ].map(profile => ({ ...profile, inputKey }));
}
