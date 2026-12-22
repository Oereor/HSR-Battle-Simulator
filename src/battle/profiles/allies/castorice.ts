import { lifePoem, poemValues } from './poems.js';
import type { EntityStatSeed } from '../../../stat/types.js';
import { formationNeighbors, formationOccupants, formationPosition, isFormationTarget } from '../../formation.js';
import { isLiving } from '../../lifecycle.js';
import type { PlayerData, ServantData, SkillData } from '../../scene-types.js';
import type { BattleView, Effect, EntityProfile, Fact, Hit, Listener, ModifierReference, Step } from '../../types.js';
import { activeTrace, buff, counter, duration, entity, findModifier, living, modifierId, options, param, rank, skill, trace } from '../queries.js';
import { basic } from '../skill-steps.js';

const newbud = 'newbud';
const overflow = 'newbud-overflow';
const techniqueReady = 'castorice-technique';
const generations = 'netherwing-generations';
const breaths = 'netherwing-breaths';
const breathDamage = 'netherwing-breath-damage';
const lifespan = 'netherwing-lifespan';
const field = 'netherworld';
const armedExplosion = 'netherwing-armed-explosion';
const exploding = 'netherwing-exploding';
const summonOverflow = 'netherwing-summon-overflow';
const explosionBonus = 'netherwing-explosion-bonus';
const protection = 'netherwing-protection';
const temper = 'netherwing-temper';
const budCredit = 'castorice-rank-2-bud-credit';
const recoveryAura = 'castorice-rank-4-aura';
const recoveryChild = 'castorice-rank-4-heal-taken';

function servantSkill(servant: ServantData, id: string): SkillData {
  const row = servant.skills[id];
  if (!row) throw new Error(`Missing Netherwing skill ${id}`);
  return row;
}

function dragon(view: BattleView, owner: string, servant: ServantData) {
  return living(view, 'ally').find(({ definition }) => definition.summoner === owner && definition.profile === servant.id);
}

function protect(view: BattleView, servant: ServantData, receiver: string, target: string, parent: string): Effect {
  const effect = buff(view, receiver, protection, '死龙护佑', target, [], { parent, dispellable: false });
  return { ...effect, modifier: {
    ...effect.modifier, lethalDamageTransfer: { receiver, floor: 1, multiplier: param(servantSkill(servant, '1140703'), 0) },
  } };
}

function newbudLimit(view: BattleView, worldLevel?: number): number | undefined {
  const highest = Math.max(0, ...living(view, 'ally')
    .filter(({ definition }) => definition.summoner === undefined)
    .map(({ definition }) => definition.level));
  if (worldLevel === undefined && highest < 80) return undefined;
  const level = worldLevel !== undefined && worldLevel < 5 ? highest : 80;
  return Math.max(2_000, Math.floor(level * level * 5.3125));
}

function gainNewbud(view: BattleView, owner: string, amount: number, limit: number, source: string): Effect[] {
  const poem = poemValues(view, owner, lifePoem);
  const maxOverflow = Math.max(0, (poem?.capRatio ?? 1) - 1) * limit;
  const excess = Math.max(0, Math.min(maxOverflow - counter(view, owner, overflow), counter(view, owner, newbud) + amount - limit));
  return [
    { kind: 'counter', entity: owner, key: newbud, amount, max: limit, resource: { source } },
    ...(excess > 0 ? [{ kind: 'counter' as const, entity: owner, key: overflow, amount: excess, resource: { source } }] : []),
  ];
}

function poemExplosionBonus(view: BattleView, owner: string): number {
  const poem = poemValues(view, owner, lifePoem);
  const percent = counter(view, owner, summonOverflow);
  if (!poem || percent === 0) return 0;
  const sparse = options(view, 'enemy').length <= poem.sparseThreshold;
  return percent * (poem.multiplierPerPercent + (sparse ? poem.sparseMultiplierPerPercent : 0));
}

function hpLoss(data: PlayerData, servant: ServantData, ratio: number): Step {
  return { kind: 'compute', run(view) {
    const except = dragon(view, data.id, servant)?.definition.id;
    return [{ kind: 'batch', effects: living(view, 'ally')
      .filter(member => member.definition.id !== except && isFormationTarget(member))
      .map(({ definition, hp }) => ({
        kind: 'loseHp', source: data.id, target: definition.id, amount: hp * ratio, floor: 1,
      })) }];
  } };
}

function hpCredit(data: PlayerData, servant: ServantData, view: BattleView, amount: number, source: string, worldLevel?: number): Effect[] {
  if (amount <= 0) return [];
  const spirit = dragon(view, data.id, servant);
  if (spirit) return counter(view, spirit.definition.id, exploding) === 0
    ? [{ kind: 'adjustHp', source, target: spirit.definition.id, amount }]
    : [];
  const limit = newbudLimit(view, worldLevel);
  return limit === undefined ? [] : gainNewbud(view, data.id, amount, limit, source);
}

function resistance(view: BattleView, data: PlayerData, target: string, parent: string): Effect {
  return buff(view, data.id, 'netherworld-resistance', '遗世冥域', target, [], {
    parent, damageTaken: { resistanceReduction: param(skill(data, 'ultimate'), 3) },
  });
}

function talentDamage(view: BattleView, data: PlayerData, holder: string, stacks: number): Effect {
  const row = skill(data, 'talent');
  return buff(view, data.id, 'desolation', '掌心淌过的荒芜', holder, [
    { stat: 'all_dmg', amount: stacks * param(row, 1) },
  ], { stacks, lifetime: duration(view, holder, param(row, 3)) });
}

function updateTorchSpeed(view: BattleView, data: PlayerData, holder: string, hp: number, maxHp: number): Effect[] {
  if (!activeTrace(data, '1407102')) return [];
  const effect = findModifier(view, data.id, 'castorice-torch-speed', holder);
  if (hp >= maxHp * trace(data, '1407102', 0)) {
    return effect ? [] : [buff(view, data.id, 'castorice-torch-speed', '倒置的火炬', holder, [
      { stat: 'spd', amount: trace(data, '1407102', 1), operation: 'whiteRatio' },
    ])];
  }
  return effect ? [{ kind: 'removeModifier', id: effect.id, reason: '生命值低于行迹条件' }] : [];
}

function recoveryBonus(view: BattleView, data: PlayerData, target: string, parent: string): Effect {
  return buff(view, data.id, recoveryChild, '遐蝶·星魂四', target,
    [{ stat: 'heal_taken', amount: rank(data, '140704', 0) }], { parent });
}

function summon(data: PlayerData, servant: ServantData, initialHp: number, worldLevel?: number, opening = false): Step {
  return { kind: 'compute', run(view) {
    const owner = entity(view, data.id);
    if (!owner?.hp || dragon(view, data.id, servant)) return [];
    const limit = newbudLimit(view, worldLevel);
    if (limit === undefined) return [{ kind: 'unsupported', reason: '新蕊上限需要均衡等级' }];
    const ultimate = skill(data, 'ultimate');
    const hp = limit * param(ultimate, 2);
    const id = `${servant.id}:${counter(view, data.id, generations) + 1}`;
    const ownerPosition = formationPosition(owner.definition);
    const right = formationOccupants(view.entities, 'ally').find(member => formationPosition(member.definition) > ownerPosition);
    const position = right ? (ownerPosition + formationPosition(right.definition)) / 2 : ownerPosition + 1;
    const zero = { mode: 'split', convertible: 0, converted: 0 } as const;
    const speed = param(ultimate, 0);
    const stats: EntityStatSeed['stats'] = {
      ...owner.definition.stats,
      hp: { ...zero, white: hp, convertible: hp, effectiveOverride: hp },
      spd: { ...zero, white: speed, convertible: speed },
      all_dmg: owner.definition.stats.all_dmg ?? zero,
    };
    const parent = modifierId(view, data.id, field, data.id);
    const stacks = findModifier(view, data.id, 'desolation', data.id)?.stacks ?? 0;
    const bonus = poemExplosionBonus(view, data.id);
    return [{ kind: 'batch', effects: [
      { kind: 'counter', entity: data.id, key: generations, amount: 1 },
      buff(view, data.id, field, '遗世冥域', data.id, []),
      ...living(view, 'enemy').map(({ definition }) => resistance(view, data, definition.id, parent)),
      { kind: 'spawn', entity: {
        id, profile: servant.id, team: 'ally', element: data.element, name: '死龙•玻吕刻斯', slot: owner.definition.slot,
        level: owner.definition.level, position, summoner: data.id, energyOwner: 'summoner', occupiesAfterDeath: false, stats,
      } },
      ...living(view, 'ally').filter(({ definition }) => !definition.summoner)
        .map(({ definition }) => protect(view, servant, id, definition.id, parent)),
      ...(data.eidolon >= 2 ? [
        { kind: 'counter' as const, entity: id, key: temper, amount: rank(data, '140702', 0), set: true, resource: { source: data.id } },
        { kind: 'counter' as const, entity: data.id, key: budCredit, amount: 1, set: true },
        { kind: 'advanceBatch' as const, targets: [{ entity: data.id, ratio: 1 }, { entity: id, ratio: 1 }],
          order: [{ before: data.id, after: id }] },
      ] : [{ kind: 'advanceBatch' as const, targets: [{ entity: id, ratio: 1 }] }]),
      ...(initialHp < 1 ? [{ kind: 'adjustHp' as const, source: data.id, target: id, amount: -hp * (1 - initialHp) }] : []),
      { kind: 'counter', entity: id, key: lifespan, amount: param(ultimate, 1), set: true },
      ...(bonus > 0 ? [
        { kind: 'counter' as const, entity: id, key: explosionBonus, amount: bonus, set: true },
        { kind: 'counter' as const, entity: data.id, key: summonOverflow, amount: 0, set: true },
      ] : []),
      ...(stacks > 0 ? [talentDamage(view, data, id, stacks)] : []),
      ...(opening ? [] : warCryEffects(view, data, servant, id)),
    ] }];
  } };
}

function warCryEffects(view: BattleView, data: PlayerData, servant: ServantData, id: string): Effect[] {
  const row = servantSkill(servant, '1140705');
  const holders = new Set([...living(view, 'ally').filter(isFormationTarget).map(member => member.definition.id), id]);
  return [...holders].map(holder => buff(view, data.id, 'netherwing-war-cry', row.name ?? '震彻寂壤的怒啸', holder,
    [{ stat: 'all_dmg', amount: param(row, 0) }], { lifetime: duration(view, holder, param(row, 1)) }));
}

function ownerListeners(data: PlayerData, servant: ServantData, worldLevel?: number): Listener[] {
  const source = data.id;
  const healingCredit = `newbud-healing-credit/${source}`;
  return [
    {
      kind: 'hpChanged', run(event, view) {
        const owner = event.target === source ? entity(view, source) : undefined;
        return owner ? updateTorchSpeed(view, data, source, owner.hp, owner.maxHp) : [];
      },
    },
    {
      kind: 'hpChanged', run(event, view) {
        const target = event.target ? entity(view, event.target) : undefined;
        if (target?.definition.team !== 'ally' || event.hp?.kind === 'adjustment' || event.hp?.kind === 'maxHp'
          || event.hp?.kind === 'summonerDeath' || event.reason === 'maxHpChanged' || (event.amount ?? 0) >= 0) return [];
        const spirit = dragon(view, source, servant)?.definition.id;
        const holders = spirit === undefined ? [source] : [source, spirit];
        const stacks = holders.map(holder => talentDamage(view, data, holder, Math.min(param(skill(data, 'talent'), 2),
          (findModifier(view, source, 'desolation', holder)?.stacks ?? 0) + 1)));
        return target.definition.summoner === source && target.definition.profile === servant.id ? stacks
          : [...stacks, ...hpCredit(data, servant, view, -(event.amount ?? 0), target.definition.id, worldLevel)];
      },
    },
    {
      kind: 'healed', run(event, view) {
        const target = event.target ? entity(view, event.target) : undefined;
        if (!activeTrace(data, '1407101') || target?.definition.team !== 'ally'
          || target.definition.id === dragon(view, source, servant)?.definition.id) return [];
        const limit = newbudLimit(view, worldLevel);
        if (limit === undefined) return [];
        const holder = target.definition.id;
        const amount = Math.min((event.nominalAmount ?? event.amount ?? 0) * trace(data, '1407101', 0),
          limit * trace(data, '1407101', 1) - counter(view, holder, healingCredit));
        if (amount <= 0) return [];
        return [{ kind: 'counter', entity: holder, key: healingCredit, amount },
          ...hpCredit(data, servant, view, amount, event.actor ?? holder, worldLevel)];
      },
    },
    ...(['skillEnded', 'actionCompleted'] as const).map(kind => ({
      kind, run: (_event: Fact, view: BattleView): Effect[] => view.entities.flatMap(({ definition, counters }) =>
        (counters[healingCredit] ?? 0) > 0 ? [{ kind: 'counter', entity: definition.id, key: healingCredit, amount: 0, set: true }] : []),
    })),
    {
      kind: 'entitySpawned', run(event, view) {
        const target = event.target;
        const parent = findModifier(view, source, field, source);
        const spawned = target === undefined ? undefined : entity(view, target);
        if (!spawned || !isLiving(spawned)) return [];
        const { definition } = spawned;
        if (definition.team === 'enemy') return parent ? [resistance(view, data, definition.id, parent.id)] : [];
        if (definition.team !== 'ally' || definition.battleEvent) return [];
        const aura = findModifier(view, source, recoveryAura, source);
        const spirit = dragon(view, source, servant);
        return [
          ...(aura ? [recoveryBonus(view, data, definition.id, aura.id)] : []),
          ...(parent && spirit && !definition.summoner ? [protect(view, servant, spirit.definition.id, definition.id, parent.id)] : []),
        ];
      },
    },
    {
      kind: 'entityDeparted', run(event, view) {
        const target = event.target ? entity(view, event.target)?.definition : undefined;
        const parent = findModifier(view, source, field, source);
        return parent && target?.summoner === source && target.profile === servant.id
          ? [{ kind: 'removeModifier', id: parent.id, reason: '死龙离场' }] : [];
      },
    },
  ];
}

function dragonStrike(data: PlayerData, actor: string, row: SkillData, hits: readonly Hit[],
  timing?: 'deferred' | 'chainEnd' | 'afterDefeat'): Step {
  return { kind: 'attack', attack: { actor, label: row.name ?? String(row.id), category: 'extra',
    element: data.element, hits: data.eidolon >= 6 ? hits.map(hit => ({ ...hit, ignoreWeakness: 1 })) : hits,
    ...(timing === 'deferred' ? { completion: 'action', deferDefeat: true } : {}),
    ...(timing === 'chainEnd' ? { completion: 'chainEnd' } : {}),
    ...(timing === 'afterDefeat' ? { allowDefeatedSource: true } : {}) } };
}

function explosion(data: PlayerData, servant: ServantData, actor: string, active: boolean): Step[] {
  const row = servantSkill(servant, active ? '1140712' : '1140706');
  const label = row.name ?? '灼掠幽墟的晦翼';
  return [{ kind: 'compute', run(view) {
    const spirit = entity(view, actor);
    if (!spirit || spirit.departed || counter(view, actor, exploding) > 0) return [];
    const hits = Array.from({ length: param(row, 1) + (data.eidolon >= 6 ? rank(data, '140706', 1) : 0) },
      (_, index): Hit => ({
        targets: [],
        randomTarget: { label: `${label}·弹射 ${index + 1}`, options: next => options(next, 'enemy') },
        scaling: { entity: data.id, stat: 'hp', ratio: param(row, 0) + counter(view, actor, explosionBonus) },
        toughness: row.toughness?.[0] ?? 0,
      }));
    return [
      { kind: 'counter', entity: actor, key: exploding, amount: 1, set: true },
      ...(active ? [{ kind: 'loseHp' as const, source: actor, target: actor, amount: spirit.hp - 1, floor: 1 }] : []),
      dragonStrike(data, actor, row, hits, active ? 'chainEnd' : 'afterDefeat'),
      { kind: 'compute', run(next) {
        const amount = next.stat(data.id, 'hp') * param(row, 2) + param(row, 3);
        return living(next, 'ally').filter(member => member.definition.id !== actor && isFormationTarget(member)).map(({ definition }) => ({
          kind: 'heal', source: actor, target: definition.id, scaling: 'base', amount,
        }));
      } },
      { kind: 'compute', run(next) {
        const parent = findModifier(next, data.id, field, data.id);
        return parent ? [{ kind: 'removeModifier', id: parent.id, reason: '死龙消散' }] : [];
      } },
      { kind: 'depart', entity: actor, reason: active ? '主动引爆' : '死龙消散' },
    ];
  } }];
}

function enqueueExplosion(data: PlayerData, servant: ServantData, actor: string, marks?: readonly ModifierReference[]): Effect {
  return { kind: 'enqueue', request: {
    kind: 'ability', actor, actorPolicy: 'present', priority: 'reaction', label: '死龙消散', exclusive: true,
    steps: explosion(data, servant, actor, false), observeAbilityStart: true,
    ...(marks ? { holderModifiers: marks } : {}),
  } };
}

function dragonListeners(data: PlayerData, servant: ServantData, actor: string): Listener[] {
  return [
    {
      kind: 'hpChanged', run(event, view) {
        const spirit = event.target === actor ? entity(view, actor) : undefined;
        if (!spirit || (event.hp?.after ?? spirit.hp) <= breathThreshold(servant, spirit.maxHp)
          || counter(view, actor, armedExplosion) === 0) return [];
        return [clearArmedExplosion(actor)];
      },
    },
    {
      kind: 'turnStarted', run(event) {
        return event.actor === actor ? [{ kind: 'counter', entity: actor, key: lifespan, amount: -1, min: 0 }] : [];
      },
    },
    {
      kind: 'turnEnded', run(event, view) {
        return event.actor === actor && entity(view, actor)?.hp && counter(view, actor, lifespan) === 0
          ? [enqueueExplosion(data, servant, actor)] : [];
      },
    },
    {
      kind: 'entityDied', run(event) {
        return event.target === actor && event.reason !== 'summonerDied'
          ? [enqueueExplosion(data, servant, actor, event.holderModifiers)] : [];
      },
    },
  ];
}

function breathThreshold(servant: ServantData, maxHp: number): number {
  return maxHp * param(servantSkill(servant, '1140702'), 4);
}

function clearArmedExplosion(actor: string): Effect {
  return { kind: 'counter', entity: actor, key: armedExplosion, amount: 0, set: true };
}

function canBreath(view: BattleView, actor: string): boolean {
  const spirit = entity(view, actor);
  return spirit !== undefined && isLiving(spirit) && counter(view, actor, exploding) === 0
    && options(view, 'enemy').length > 0;
}

function canClaw(view: BattleView, actor: string): boolean {
  return counter(view, actor, lifespan) > 0 && canBreath(view, actor);
}

function claw(data: PlayerData, servant: ServantData, view: BattleView, actor: string, afterBreath = false): Step {
  const row = servantSkill(servant, '1140701');
  return dragonStrike(data, actor, row, [{
    targets: options(view, 'enemy').map(entry => entry.id), presentation: { pattern: 'aoe' },
    scaling: { entity: data.id, stat: 'hp', ratio: param(row, 0) }, toughness: row.toughness?.[1] ?? 0,
  }], afterBreath ? 'chainEnd' : undefined);
}

function breath(data: PlayerData, servant: ServantData, actor: string): Step[] {
  const row = servantSkill(servant, '1140702');
  return [{ kind: 'compute', run(view) {
    const spirit = entity(view, actor);
    if (!spirit || !isLiving(spirit)) return [];
    if (counter(view, actor, lifespan) > 0 && options(view, 'enemy').length === 0) return [];
    // BPCost_3 still maps to a breath. Its Phase02 arms Skill23 before paying HP and dealing the ten hits.
    const free = counter(view, actor, temper) > 0;
    const armed = !free && spirit.hp <= breathThreshold(servant, spirit.maxHp);
    const used = counter(view, actor, breaths);
    const stacks = Math.min(trace(data, '1407103', 1),
      (findModifier(view, data.id, breathDamage, actor)?.stacks ?? 0) + 1);
    return [
      ...(armed ? [{ kind: 'counter' as const, entity: actor, key: armedExplosion, amount: 1, set: true }] : []),
      { kind: 'counter', entity: actor, key: breaths, amount: 1, max: 2 },
      ...(stacks > 0 ? [buff(view, data.id, breathDamage, '燃过后的重量', actor, [
        { stat: 'all_dmg', amount: stacks * trace(data, '1407103', 0) },
      ], { stacks, lifetime: { entity: actor, turns: 1, firstTurn: spirit.turns, boundary: 'end' } })] : []),
      free ? { kind: 'counter', entity: actor, key: temper, amount: -1, resource: { source: actor } }
        : { kind: 'loseHp', source: actor, target: actor, amount: spirit.maxHp * param(row, 0), floor: 1 },
      { kind: 'compute', run(next) {
        const targets = options(next, 'enemy').map(entry => entry.id);
        const hit: Hit = {
          targets, presentation: { pattern: 'aoe' }, scaling: { entity: data.id, stat: 'hp', ratio: param(row, 1 + used) / 10 },
          toughness: (row.toughness?.[1] ?? 0) / 10,
        };
        return [dragonStrike(data, actor, row, Array<Hit>(10).fill(hit), 'deferred')];
      } },
      { kind: 'compute', run(next) {
        const spirit = entity(next, actor);
        if (!spirit) return [];
        const pendingExplosion = counter(next, actor, armedExplosion) > 0;
        const cleanup = pendingExplosion ? [clearArmedExplosion(actor)] : [];
        if (!isLiving(spirit)) return cleanup;
        const expired = counter(next, actor, lifespan) === 0;
        // Expiry forces UseSkillOneMore even if this breath cleared all damageable enemies.
        if (!expired && options(next, 'enemy').length === 0) return [
          ...cleanup,
          ...(activeTrace(data, '1407102') ? [buff(next, data.id, 'netherwing-torch-speed', '倒置的火炬', actor,
            [{ stat: 'spd', amount: trace(data, '1407102', 2), operation: 'whiteRatio' }],
            { lifetime: duration(next, actor, 1) })] : []),
        ];
        if (pendingExplosion) return [...cleanup, ...explosion(data, servant, actor, true)];
        if (expired) return breath(data, servant, actor);
        return [{ kind: 'choose', label: '死龙 · 选择后续技能', input: 'player', ultimateWindow: 'interrupt',
          options(latest) {
            if (!canClaw(latest, actor)) return [];
            return [{ id: 'continue', label: row.name ?? '继续' }, {
              id: 'claw', label: servantSkill(servant, '1140701').name ?? '擘裂冥茫的爪痕',
            }];
          },
          select: (choice, latest) => choice === 'claw' ? [claw(data, servant, latest, actor, true)]
            : breath(data, servant, actor),
          onEmpty: () => [],
        }];
      } },
    ];
  } }];
}

function breathUse(data: PlayerData, servant: ServantData, actor: string): Step {
  return { kind: 'skillUse', use: {
    actor, skill: 'skill', category: 'skill', gameplayType: 'servant', execute: () => breath(data, servant, actor),
  } };
}

function castoriceAttack(data: PlayerData, servant: ServantData, view: BattleView, worldLevel?: number, target?: string): Step[] {
  const spirit = dragon(view, data.id, servant);
  const row = skill(data, spirit ? 'enhancedSkill' : 'skill');
  const targets = options(view, 'enemy').map(entry => entry.id);
  const damage = (ids: readonly string[], ratio: number, toughness: number): Hit => ({
    targets: ids, scaling: { stat: 'hp', ratio }, toughness,
  });
  if (!spirit && target !== undefined) {
    const adjacent = formationNeighbors(view.entities, 'enemy', target).map(({ definition }) => definition.id);
    return [hpLoss(data, servant, param(row, 0)), { kind: 'attack', attack: {
      actor: data.id, label: row.name ?? '缄默，幽蝶之轻抚', category: 'skill', element: data.element, followUpTarget: target,
      presentation: { pattern: 'blast', primary: target },
      hits: [damage([target], param(row, 1), row.toughness?.[0] ?? 0),
        damage(adjacent, param(row, 2), row.toughness?.[2] ?? 0)],
    } }];
  }
  if (!spirit) return [];
  const toughness = (row.toughness?.[1] ?? 0) / 2;
  return [
    hpLoss(data, servant, param(row, 0)),
    { kind: 'jointAttack', label: row.name ?? '骸爪，冥龙之环拥', attacks: [
      { actor: data.id, label: row.name ?? '骸爪，冥龙之环拥', category: 'skill',
        element: data.element, presentation: { pattern: 'aoe' }, hits: [damage(targets, param(row, 1), toughness)] },
      { actor: spirit.definition.id, label: row.name ?? '骸爪，冥龙之环拥', category: 'skill',
        element: data.element, presentation: { pattern: 'aoe' },
        hits: [{ targets, scaling: { entity: data.id, stat: 'hp', ratio: param(row, 2) }, toughness,
          ...(data.eidolon >= 6 ? { ignoreWeakness: 1 } : {}) }] },
    ] },
    ...(data.eidolon >= 2 ? [{ kind: 'compute' as const, run: (next: BattleView): Effect[] => {
      if (counter(next, data.id, budCredit) === 0 || !entity(next, data.id)?.hp) return [];
      const limit = newbudLimit(next, worldLevel);
      if (limit === undefined) return [{ kind: 'unsupported', reason: '新蕊上限需要均衡等级' }];
      return [
        { kind: 'counter', entity: data.id, key: budCredit, amount: 0, set: true },
        ...gainNewbud(next, data.id, limit * rank(data, '140702', 2), limit, data.id),
      ];
    } }] : []),
  ];
}

export function castoriceTechnique(data: PlayerData): Step[] {
  return [{ kind: 'counter', entity: data.id, key: techniqueReady, amount: 1, set: true }];
}

export function castoriceEntry(data: PlayerData, servant: ServantData, openingAttack: boolean, worldLevel?: number): Step[] {
  return castoriceEntryParts(data, servant, openingAttack, worldLevel).flatMap(part => part.steps);
}

export function castoriceEntryParts(data: PlayerData, servant: ServantData, openingAttack: boolean, worldLevel?: number):
  readonly import('../../composition.js').OpeningPart[] {
  const technique = skill(data, 'technique');
  const start: Step = { kind: 'compute', run(view) {
    const limit = newbudLimit(view, worldLevel);
    if (limit === undefined) return [{ kind: 'unsupported', reason: '新蕊上限需要均衡等级' }];
    const owner = entity(view, data.id);
    const speed = owner ? updateTorchSpeed(view, data, data.id, owner.hp, owner.maxHp) : [];
    if (owner?.hp && data.eidolon >= 4) {
      const aura = buff(view, data.id, recoveryAura, '遐蝶·星魂四', data.id, [], { visible: false });
      speed.push(aura, ...living(view, 'ally').map(({ definition }) => recoveryBonus(view, data, definition.id, aura.modifier.id)));
    }
    if (!openingAttack || counter(view, data.id, techniqueReady) === 0)
      return [...speed, ...gainNewbud(view, data.id, limit * param(technique, 3), limit, data.id)];
    return [...speed, summon(data, servant, param(technique, 1), worldLevel, true)];
  } };
  if (!openingAttack) return [{ phase: 'enter', steps: [start] }];
  return [{ phase: 'start', steps: [start] }, { phase: 'enter', priority: -81, steps: [{
    kind: 'compute', run(view) {
      const spirit = dragon(view, data.id, servant);
      if (!spirit || !counter(view, data.id, techniqueReady)) return [];
      return [
        { kind: 'counter', entity: data.id, key: techniqueReady, amount: 0, set: true },
        ...warCryEffects(view, data, servant, spirit.definition.id),
        hpLoss(data, servant, param(technique, 0)),
      ];
    },
  }] }];
}

export function castoriceProfiles(data: PlayerData, servant: ServantData, worldLevel?: number): readonly EntityProfile[] {
  const standard = skill(data, 'skill');
  const enhanced = skill(data, 'enhancedSkill');
  const ultimate = skill(data, 'ultimate');
  const dragonBasic = servantSkill(servant, '1140701');
  const dragonSkill = servantSkill(servant, '1140702');
  const enhancedName = enhanced.name ?? '骸爪，冥龙之环拥';
  const penetration = (actor: string, element: PlayerData['element'], view: BattleView) =>
    data.eidolon >= 6 && element === 'quantum' && (actor === data.id ||
      (entity(view, actor)?.definition.profile === servant.id && entity(view, actor)?.definition.summoner === data.id))
      ? { penetration: rank(data, '140706', 0) } : {};
  const cost = (row: SkillData) => Math.max(0, row.cost ?? 0);
  function pay(row: SkillData): Step[] {
    const points = cost(row);
    return points > 0 ? [{ kind: 'points', actor: data.id, amount: -points }] : [];
  }
  return [{
    id: data.id,
    listeners: () => ownerListeners(data, servant, worldLevel),
    hit({ attack, target }, view) {
      const caster = entity(view, attack.actor)?.definition;
      const servantAttack = caster?.profile === servant.id && caster.summoner === data.id;
      const enhancedAttack = attack.actor === data.id && attack.category === 'skill' && attack.label === enhancedName;
      const defender = entity(view, target);
      const resistance = penetration(attack.actor, attack.element, view);
      if (data.eidolon < 1 || !defender || attack.trueDamage || (attack.damageKind && attack.damageKind !== 'skill') ||
          !(servantAttack || enhancedAttack)) return resistance;
      const health = defender.hp / defender.maxHp;
      const amount = health <= rank(data, '140701', 1) ? rank(data, '140701', 3) :
        health <= rank(data, '140701', 0) ? rank(data, '140701', 2) : 1;
      return amount === 1 ? resistance : { ...resistance, original: [amount] };
    },
    breakDamage: ({ actor, element }, view) => penetration(actor, element, view),
    activateUltimate(view, owner, source) {
      const limit = newbudLimit(view, worldLevel);
      return limit === undefined ? [] : [
        { kind: 'counter', entity: owner, key: newbud, amount: limit, set: true, resource: { source } },
      ];
    },
    inspection(owner, subject, view) {
      const max = owner === subject ? newbudLimit(view, worldLevel) : undefined;
      return max === undefined ? {} : { resources: [
        { id: newbud, name: '新蕊', holder: owner, value: counter(view, owner, newbud), max },
      ] };
    },
    skills: [
      basic(data, [0.2, 0.8], 'hp'),
      { id: 'skill', name: standard.name ?? '缄默，幽蝶之轻抚', category: 'skill', copyable: true,
        legal: view => view.points >= cost(standard) && !dragon(view, data.id, servant),
        targets: view => options(view, 'enemy'), pay: () => pay(standard),
        plan: (view, _actor, target) => castoriceAttack(data, servant, view, worldLevel, target) },
      { id: 'enhancedSkill', name: enhancedName, category: 'skill', copyable: true,
        legal: view => view.points >= cost(enhanced) && !!dragon(view, data.id, servant) && options(view, 'enemy').length > 0,
        pay: () => pay(enhanced), plan: view => castoriceAttack(data, servant, view, worldLevel) },
      { id: 'ultimate', name: ultimate.name ?? '亡喉怒哮，苏生之颂铃', category: 'ultimate',
        legal(view) {
          const limit = newbudLimit(view, worldLevel);
          return limit !== undefined && counter(view, data.id, newbud) >= limit && !findModifier(view, data.id, field, data.id);
        },
        pay(view) {
          const limit = newbudLimit(view, worldLevel);
          const percent = limit === undefined ? 0 : Math.floor(counter(view, data.id, overflow) * 100 / limit + 0.0001);
          return [
            { kind: 'counter', entity: data.id, key: summonOverflow, amount: percent, set: true },
            { kind: 'counter', entity: data.id, key: newbud, amount: 0, set: true, resource: { source: data.id } },
            { kind: 'counter', entity: data.id, key: overflow, amount: 0, set: true, resource: { source: data.id } },
          ];
        },
        plan: () => [summon(data, servant, 1, worldLevel)] },
    ],
  }, {
    id: servant.id,
    listeners: actor => dragonListeners(data, servant, actor),
    skills: [
      { id: 'basic', gameplayType: 'servant', name: dragonBasic.name ?? '擘裂冥茫的爪痕', category: 'basic',
        legal: canClaw,
        plan: (view, actor) => [claw(data, servant, view, actor)] },
      { id: 'skill', name: dragonSkill.name ?? '燎尽黯泽的焰息', category: 'skill', managesUses: true,
        legal: canBreath, plan: (_view, actor) => [breathUse(data, servant, actor)] },
    ],
  }];
}
