import { createStatSeedFromPropertyContributions } from '../../../stat/database-seed.js';
import type { LiveContribution, StatKey } from '../../../stat/types.js';
import { formationOccupants, formationPosition } from '../../formation.js';
import type { PlayerData, SkillData, WaveOneData } from '../../scene-types.js';
import type { BattleView, Effect, EntityProfile, Fact, Listener, Step } from '../../types.js';
import { cleanDebuffs, meritUse } from './cerydra.js';
import { basic, buff, cone, counter, duration, entity, findModifier, grantEnergy, living, modifierId, options, param, rank, set, skill, trace } from './shared.js';

type Servant = WaveOneData['servant'];

function servantSkill(servant: Servant, id: string): SkillData {
  const row = servant.skills[id];
  if (!row) throw new Error(`Missing Ica skill ${id}`);
  return row;
}

function ica(view: BattleView, data: PlayerData) {
  return living(view, 'ally').find(entry => entry.definition.summoner === data.id && entry.definition.profile === 'ica');
}

function stat(view: BattleView, id: string, key: StatKey): number {
  return entity(view, id)?.definition.stats[key] ? view.stat(id, key) : 0;
}

function healing(view: BattleView, data: PlayerData, source: string, target: string, ratio: number, flat: number): Effect[] {
  const defender = entity(view, target);
  if (!defender || defender.hp <= 0 || !entity(view, source)?.hp) return [];
  const criticalHp = defender.hp <= defender.maxHp * trace(data, '1409101', 1) ? trace(data, '1409101', 2) : 0;
  const outgoing = stat(view, source, 'heal_rate') + criticalHp;
  return [{ kind: 'heal', source, target,
    amount: (view.stat(data.id, 'hp') * ratio + flat) * (1 + outgoing) * (1 + stat(view, target, 'heal_taken')) }];
}

function healTarget(data: PlayerData, source: string, target: string, ratio: number, flat: number): Step {
  return { kind: 'compute', run: view => healing(view, data, source, target, ratio, flat) };
}

function healingBuffs(view: BattleView, data: PlayerData, holder: string): Effect[] {
  const owner = data.id;
  const threshold = trace(data, '1409103', 0);
  const live = (key: string, stat: 'hp' | 'heal_rate', index: number, reads: LiveContribution['reads'],
    evaluate: LiveContribution['evaluate'], stage: LiveContribution['stage'] = 'conversion'): LiveContribution => {
    const instanceId = modifierId(view, owner, key, holder);
    return {
      id: `${instanceId}/${index}`, source: { instanceId, effectId: key, entity: owner },
      target: { entity: holder, stat }, stage, reads, evaluate,
    };
  };
  const speed = { entity: owner, stat: 'spd', view: 'convertible' } as const;
  const storm = 'storm-lull';
  return [
    buff(view, owner, storm, '暴风停歇', holder, [], { live: [
      live(storm, 'hp', 0, [speed, { entity: holder, stat: 'hp', view: 'white' }],
        ([spd, white]) => spd! > threshold ? white! * trace(data, '1409103', 1) : 0),
      live(storm, 'heal_rate', 1, [speed], ([spd]) =>
        Math.min(trace(data, '1409103', 4), Math.floor(Math.max(0, spd! - threshold) / trace(data, '1409103', 2)))
        * trace(data, '1409103', 3)),
    ] }),
    buff(view, owner, 'giant-tree', '渊思寂虑的巨树', holder, [], { visible: false, live: [
      live('giant-tree', 'heal_rate', 0, [{ ...speed, view: 'effective' }], ([spd]) =>
        spd! >= set(data, 320, 2, 2) ? set(data, 320, 2, 4)
          : spd! >= set(data, 320, 2, 1) ? set(data, 320, 2, 3) : 0, 'afterConversion'),
    ] }),
  ];
}

function smile(view: BattleView, data: PlayerData, holder: string): Effect {
  return buff(view, data.id, 'smile', '阴云莞尔', holder,
    [{ stat: 'crit_rate', amount: trace(data, '1409101', 0) }], { visible: false });
}

export function hyacineOpening(data: PlayerData, useTechnique = true): Step[] {
  const technique = skill(data, 'technique');
  return [
    { kind: 'compute', run: view => [
      buff(view, data.id, 'soft-thunder', '雷雨轻柔', data.id,
        [{ stat: 'effect_res', amount: trace(data, '1409102', 0) }]),
      smile(view, data, data.id),
      ...healingBuffs(view, data, data.id),
    ] },
    ...(useTechnique ? [{
      kind: 'compute' as const, run: (view: BattleView) => living(view, 'ally').map(member =>
        healTarget(data, data.id, member.definition.id, param(technique, 0), param(technique, 1))),
    }, {
      kind: 'compute' as const, run: (view: BattleView) => living(view, 'ally').map(member =>
        buff(view, data.id, 'sunny-day', '天气正好，万物可爱！', member.definition.id,
          [{ stat: 'hp', amount: param(technique, 2), operation: 'whiteRatio' }],
          { lifetime: duration(view, member.definition.id, param(technique, 3)) })),
    }] : []),
  ];
}

function summon(data: PlayerData, servant: Servant): Step {
  return { kind: 'compute', run: view => {
    const owner = entity(view, data.id);
    if (!owner || owner.hp <= 0 || owner.departed || ica(view, data)) return [];
    const ownerPosition = formationPosition(owner.definition);
    const right = formationOccupants(view.entities, 'ally')
      .find(({ definition }) => formationPosition(definition) > ownerPosition);
    const position = right ? (ownerPosition + formationPosition(right.definition)) / 2 : ownerPosition + 1;
    const generation = counter(view, data.id, 'ica-generations') + 1;
    const id = `${servant.id}:${generation}`;
    const inherited = createStatSeedFromPropertyContributions(data.id, data.properties).stats;
    const ratio = param(skill(data, 'talent'), 0);
    const hp = inherited.hp;
    if (hp?.mode !== 'split' || hp.white === undefined) throw new Error('Missing Hyacine HP seed');
    const zero = { mode: 'split', convertible: 0, converted: 0 } as const;
    const stats = {
      ...inherited,
      hp: { ...hp, white: hp.white * ratio, convertible: hp.convertible * ratio,
        sources: hp.sources?.map((source) => source.bucket === 'ratio' ? source : { ...source, value: source.value * ratio }) ?? [] },
      spd: { ...zero, white: 0, effectiveOverride: 0 },
      effect_hit: inherited.effect_hit ?? zero,
      all_dmg: inherited.all_dmg ?? zero,
    };
    const origin = servantSkill(servant, '1140905');
    const reserve = counter(view, data.id, 'ica-healing-reserve');
    return [
      { kind: 'batch', effects: [
        { kind: 'counter', entity: data.id, key: 'ica-generations', amount: 1 },
        { kind: 'spawn', entity: {
          id, profile: 'ica', team: 'ally', name: '小伊卡', slot: 5, level: data.level,
          stats, summoner: data.id, position, occupiesAfterDeath: false, natural: false, immuneToDebuffs: true,
          panelEnergyMax: data.energyMax, hitEnergyToSummoner: true,
        } },
        ...(reserve > 0 ? [
          { kind: 'counter' as const, entity: id, key: 'ica-healing', amount: reserve, set: true },
          { kind: 'counter' as const, entity: data.id, key: 'ica-healing-reserve', amount: 0, set: true },
        ] : []),
      ] },
      { kind: 'energy', entity: data.id, source: id, amount: param(origin, 0) + (generation === 1 ? param(origin, 1) : 0) },
    ];
  } };
}

function afterRainHp(view: BattleView, data: PlayerData, row: SkillData, holder: string, parent: string): Effect {
  const ratio = param(row, 2) + (data.eidolon >= 1 ? rank(data, '140901', 0) : 0);
  return buff(view, data.id, 'after-rain-hp', '雨过天晴', holder,
    [{ stat: 'hp', amount: ratio, operation: 'whiteRatio' }, { stat: 'hp', amount: param(row, 3) }], { parent });
}

function afterRain(data: PlayerData, row: SkillData): Step {
  return { kind: 'compute', run: view => {
    const source = data.id;
    const key = 'after-rain';
    const parent = modifierId(view, source, key, source);
    return [{ kind: 'batch', effects: [
      buff(view, source, key, '雨过天晴', source, [], { stacks: param(row, 4) }),
      ...living(view, 'ally').map(member => afterRainHp(view, data, row, member.definition.id, parent)),
    ] }];
  } };
}

function lightConeUse(data: PlayerData): Step {
  return { kind: 'compute', run: view => {
    const ratio = cone(data, 1);
    let consumed = 0;
    const effects: Effect[] = living(view, 'ally').map(member => {
      const amount = Math.max(0, Math.min(member.hp - 1, member.hp * ratio));
      consumed += amount;
      return { kind: 'loseHp', source: data.id, target: member.definition.id, amount, floor: 1 };
    });
    effects.push({ kind: 'counter', entity: data.id, key: 'cone-hp', amount: consumed });
    return [{ kind: 'batch', effects }];
  } };
}

function healingSkill(data: PlayerData, servant: Servant, ultimate: boolean): Step[] {
  const row = skill(data, ultimate ? 'ultimate' : 'skill');
  return [
    ...(ultimate ? [] : [{ kind: 'points' as const, actor: data.id, amount: -(row.cost ?? 0) }]),
    lightConeUse(data), summon(data, servant),
    { kind: 'compute', run: view => living(view, 'ally').flatMap(member =>
      cleanDebuffs(view, member.definition.id, 'debuff', trace(data, '1409102', 1))) },
    { kind: 'compute', run: view => living(view, 'ally').map(({ definition }) => {
      const index = definition.profile === 'ica' ? (ultimate ? 5 : 2) : 0;
      return healTarget(data, data.id, definition.id, param(row, index), param(row, index + 1));
    }) },
    ...(ultimate ? [afterRain(data, row)] : []),
    ...grantEnergy(data.id, row),
  ];
}

function clearBuffTurns(view: BattleView, id: string): Effect[] {
  return view.modifiers.flatMap((modifier): Effect[] => {
    if (modifier.holder !== id || !modifier.lifetime) return [];
    if (modifier.lifetime.turns === 1) return [{ kind: 'removeModifier', id: modifier.id, reason: '忆灵技结算' }];
    return [{ kind: 'modifier', modifier: { ...modifier, lifetime: {
      ...modifier.lifetime, turns: modifier.lifetime.turns - 1,
    } } }];
  });
}

function icaAttack(data: PlayerData, servant: Servant, actor: string): Step[] {
  const row = servantSkill(servant, '1140901');
  return [
    { kind: 'compute', run: view => [
      ...living(view, 'enemy').map(target => buff(view, data.id, 'cone-vulnerability', '愿虹光永驻天空',
        target.definition.id, [], {
          lifetime: duration(view, target.definition.id, cone(data, 4)),
          damageTaken: { vulnerabilities: cone(data, 3) },
        })),
    ] },
    { kind: 'compute', run: view => {
      if (!entity(view, actor)?.hp) return [];
      const cumulative = counter(view, data.id, 'ica-healing') + counter(view, actor, 'ica-healing');
      const lost = counter(view, data.id, 'cone-hp');
      const targets = options(view, 'enemy').map(target => target.id);
      return [
        { kind: 'batch', effects: [
          { kind: 'counter', entity: data.id, key: 'ica-healing', amount: 0, set: true },
          { kind: 'counter', entity: actor, key: 'ica-healing', amount: cumulative * (1 - param(row, 1)), set: true },
        ] },
        { kind: 'attack', attack: { actor, label: row.name ?? '乌云乌云快走开！', category: 'extra',
          element: 'wind', killEnergy: { recipient: data.id, baseAmount: 10 },
          hits: [{ targets, flat: cumulative * param(row, 0), toughness: row.toughness?.[1] ?? 0 }] } },
        ...grantEnergy(data.id, row, actor),
        ...(lost > 0 ? [{ kind: 'compute' as const, run: (next: BattleView): Step[] => [
          { kind: 'attack', attack: { actor, label: '愿虹光永驻天空·附加伤害', category: 'extra', element: 'wind',
            damageKind: 'additional', hits: [{ targets: targets.filter(id => (entity(next, id)?.hp ?? 0) > 0),
              flat: lost * cone(data, 5) }] } },
          { kind: 'counter', entity: data.id, key: 'cone-hp', amount: 0, set: true },
        ] }] : []),
        { kind: 'compute', run: next => clearBuffTurns(next, actor) },
      ];
    } },
  ];
}

function icaHealEvent(data: PlayerData, servant: Servant, view: BattleView): Effect[] {
  const spirit = ica(view, data);
  if (!spirit) return [];
  const marks = view.modifiers.filter(modifier => modifier.key === 'ica-wound' && modifier.source === data.id);
  if (marks.length === 0) return [];
  const row = servantSkill(servant, '1140903');
  const id = spirit.definition.id;
  return [
    ...marks.map((mark): Effect => ({ kind: 'removeModifier', id: mark.id, reason: '治疗标记结算' })),
    { kind: 'enqueue', request: { kind: 'ability', priority: 'reaction', actor: id, label: '牵起晴空的手', steps: [
      { kind: 'compute', run: next => {
        const current = entity(next, id);
        if (!current || current.hp <= 0) return [];
        return [{ kind: 'loseHp', source: id, target: id, amount: current.maxHp * param(row, 0) }];
      } },
      { kind: 'compute', run: next => [
        ...marks.map(mark => healTarget(data, id, mark.holder, param(row, 1), param(row, 2))),
        ...(findModifier(next, data.id, 'after-rain', data.id) ? living(next, 'ally').map(member =>
          healTarget(data, id, member.definition.id, param(row, 3), param(row, 4))) : []),
      ] },
    ] } },
  ];
}

function pointSpeed(view: BattleView, data: PlayerData, id: string): Effect {
  return buff(view, data.id, 'garden', '请来我的庭院坐坐', id,
    [{ stat: 'spd', amount: rank(data, '140902', 0), operation: 'whiteRatio' }],
    { lifetime: duration(view, id, rank(data, '140902', 1)) });
}

function rainfallCrit(view: BattleView, data: PlayerData, target: string, parent: string): Effect {
  return buff(view, data.id, 'rainfall-crit', '烈阳惊雷的女武神', target,
    [{ stat: 'crit_dmg', amount: set(data, 125, 4, 1) }], { parent });
}

function healingListener(data: PlayerData, event: Fact, view: BattleView): Effect[] {
  if (!event.actor || !event.target || event.nominalAmount === undefined) return [];
  const source = entity(view, event.actor);
  if (event.actor !== data.id && !(source?.definition.profile === 'ica' && source.definition.summoner === data.id)) return [];
  const effects: Effect[] = [{ kind: 'counter', entity: event.actor, key: 'ica-healing', amount: event.nominalAmount }];
  const spirit = ica(view, data);
  if (spirit) {
    const talent = skill(data, 'talent');
    const holder = spirit.definition.id;
    const prior = findModifier(view, data.id, 'dawn-healing', holder)?.stacks ?? 0;
    const stacks = Math.min(prior + 1, param(talent, 4));
    effects.push(buff(view, data.id, 'dawn-healing', '疗愈世间的晨曦', holder,
      [{ stat: 'all_dmg', amount: stacks * param(talent, 2) }], {
        stacks, lifetime: duration(view, holder, param(talent, 3)),
      }));
  }
  const last = entity(view, data.id)?.turns ?? 0;
  if (event.target !== data.id && event.target !== spirit?.definition.id &&
      counter(view, data.id, 'rainfall-turn') !== last + 1) {
    const parent = modifierId(view, data.id, 'rainfall', data.id);
    effects.push(
      { kind: 'counter', entity: data.id, key: 'rainfall-turn', amount: last + 1, set: true },
      buff(view, data.id, 'rainfall', '甘霖', data.id,
        [{ stat: 'spd', amount: set(data, 125, 4, 0), operation: 'whiteRatio' }],
        { lifetime: duration(view, data.id, set(data, 125, 4, 2)) }),
      ...living(view, 'ally').map(member => rainfallCrit(view, data, member.definition.id, parent)),
    );
  }
  return effects;
}

function saveIcaHealing(view: BattleView, data: PlayerData, target: string): Effect[] {
  const carried = counter(view, target, 'ica-healing');
  if (carried === 0) return [];
  return [
    { kind: 'counter', entity: data.id, key: 'ica-healing-reserve', amount: carried, set: true },
    { kind: 'counter', entity: target, key: 'ica-healing', amount: 0, set: true },
  ];
}

function listeners(data: PlayerData, servant: Servant): Listener[] {
  return [
    { kind: 'healed', run: (event, view) => healingListener(data, event, view) },
    {
      kind: 'entitySpawned', run(event, view) {
        const target = event.target;
        const spawned = target ? entity(view, target)?.definition : undefined;
        if (!target || spawned?.team !== 'ally') return [];
        const rainfall = findModifier(view, data.id, 'rainfall', data.id);
        const effects = rainfall ? [rainfallCrit(view, data, target, rainfall.id)] : [];
        if (spawned.profile !== 'ica' || spawned.summoner !== data.id) return effects;
        const rain = findModifier(view, data.id, 'after-rain', data.id);
        effects.push(smile(view, data, target), ...healingBuffs(view, data, target));
        if (rain) effects.push(afterRainHp(view, data, skill(data, 'ultimate'), target, rain.id));
        return effects;
      },
    },
    {
      kind: 'hpChanged', run(event, view) {
        const id = event.target;
        if (!id || event.reason === 'maxHpChanged' || (event.amount ?? 0) >= 0 ||
            entity(view, id)?.definition.team !== 'ally' || !(entity(view, id)?.hp)) return [];
        const spirit = ica(view, data);
        const grantSpeed = data.eidolon >= 2;
        return [
          ...(grantSpeed ? [pointSpeed(view, data, id)] : []),
          ...(spirit && id !== spirit.definition.id && !findModifier(view, data.id, 'ica-wound', id)
            ? [buff(view, data.id, 'ica-wound', '小伊卡·待治疗', id, [])] : []),
        ];
      },
    },
    {
      kind: 'turnStarted', run(event, view) {
        const mark = event.actor === data.id ? findModifier(view, data.id, 'after-rain', data.id) : undefined;
        const turns = mark?.stacks ?? 0;
        const effects: Effect[] = !mark ? [] : turns <= 1
          ? [{ kind: 'removeModifier', id: mark.id, reason: '回合开始到期' }]
          : [{ kind: 'modifier', modifier: { ...mark, stacks: turns - 1 } }];
        return [...effects, ...icaHealEvent(data, servant, view)];
      },
    },
    {
      kind: 'skillEnded', run(event, view) {
        const effects = icaHealEvent(data, servant, view);
        const spirit = ica(view, data);
        if (event.actor === data.id && spirit && findModifier(view, data.id, 'after-rain', data.id)) {
          const id = spirit.definition.id;
          effects.push({ kind: 'enqueue', request: {
            kind: 'extra', priority: 'chain', exclusive: true, actor: id, label: '小伊卡·额外回合',
            steps: icaAttack(data, servant, id),
          } });
        }
        return effects;
      },
    },
    {
      kind: 'attackEnded', run(event, view) {
        if (data.eidolon < 1 || !event.actor || entity(view, event.actor)?.definition.team !== 'ally' ||
            !findModifier(view, data.id, 'after-rain', data.id)) return [];
        return healing(view, data, data.id, event.actor, rank(data, '140901', 1), 0);
      },
    },
    {
      kind: 'entityDied', run(event, view) {
        const target = event.target;
        const definition = target ? entity(view, target)?.definition : undefined;
        if (!target || definition?.profile !== 'ica' || definition.summoner !== data.id) return [];
        return [...saveIcaHealing(view, data, target),
          { kind: 'advanceBatch', targets: [{ entity: data.id, ratio: param(servantSkill(servant, '1140906'), 0) }] }];
      },
    },
    {
      kind: 'entityDeparted', run(event, view) {
        const target = event.target;
        const definition = target ? entity(view, target)?.definition : undefined;
        return target && definition?.profile === 'ica' && definition.summoner === data.id
          ? saveIcaHealing(view, data, target) : [];
      },
    },
  ];
}

export function hyacineProfiles(data: PlayerData, servant: Servant, cerydra: PlayerData): EntityProfile[] {
  const basicMove = basic(data, undefined, 'hp', 0, (view, actor) => meritUse(view, cerydra, actor));
  return [{
    id: data.id,
    listeners: () => listeners(data, servant),
    skills: [
      { ...basicMove, plan: (...args) => [lightConeUse(data), ...basicMove.plan(...args)] },
      { id: 'skill', name: skill(data, 'skill').name ?? '爱在虹光洒落时', category: 'skill',
        legal: view => view.points >= (skill(data, 'skill').cost ?? 0),
        plan: () => healingSkill(data, servant, false) },
      { id: 'ultimate', name: skill(data, 'ultimate').name ?? '飞入晨昏的我们', category: 'ultimate',
        energyCost: data.energyMax, plan: () => healingSkill(data, servant, true) },
    ],
  }, { id: 'ica', skills: [] }];
}
