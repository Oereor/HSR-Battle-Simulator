import type { StatKey, StatSeed } from '../../../stat/types.js';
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
  const speed = view.stat(data.id, 'spd');
  const speedTrace = trace(data, '1409103', 0);
  const speedSteps = Math.min(trace(data, '1409103', 4),
    Math.floor(Math.max(0, speed - speedTrace) / trace(data, '1409103', 2)));
  const planar = speed >= set(data, 320, 2, 2) ? set(data, 320, 2, 4)
    : speed >= set(data, 320, 2, 1) ? set(data, 320, 2, 3) : 0;
  const criticalHp = defender.hp <= defender.maxHp * trace(data, '1409101', 1) ? trace(data, '1409101', 2) : 0;
  const outgoing = stat(view, source, 'heal_rate') + speedSteps * trace(data, '1409103', 3) + planar + criticalHp;
  return [{ kind: 'heal', source, target,
    amount: (view.stat(data.id, 'hp') * ratio + flat) * (1 + outgoing) * (1 + stat(view, target, 'heal_taken')) }];
}

function forecastHp(view: BattleView, data: PlayerData, holder: string): Effect {
  const bonus = view.stat(data.id, 'spd') > trace(data, '1409103', 0) ? trace(data, '1409103', 1) : 0;
  return buff(view, data.id, 'storm-lull', '暴风停歇', holder,
    [{ stat: 'hp', operation: 'whiteRatio', amount: bonus }], { values: { bonus } });
}

export function hyacineOpening(data: PlayerData): Step[] {
  const technique = skill(data, 'technique');
  return [
    { kind: 'compute', run: view => [
      buff(view, data.id, 'soft-thunder', '雷雨轻柔', data.id,
        [{ stat: 'effect_res', amount: trace(data, '1409102', 0) }]),
      buff(view, data.id, 'smile', '阴云莞尔', data.id,
        [{ stat: 'crit_rate', amount: trace(data, '1409101', 0) }]),
      forecastHp(view, data, data.id),
      ...living(view, 'ally').map(member => buff(view, data.id, 'sunny-day', '天气正好，万物可爱！',
        member.definition.id, [{ stat: 'hp', amount: param(technique, 2), operation: 'whiteRatio' }],
        { lifetime: duration(view, member.definition.id, param(technique, 3)) })),
    ] },
    { kind: 'compute', run: view => living(view, 'ally').flatMap(member =>
      healing(view, data, data.id, member.definition.id, param(technique, 0), param(technique, 1))) },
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
    const base = (value: number): StatSeed => ({ mode: 'split', white: value, convertible: value, converted: 0 });
    const inheritedHp = view.stat(data.id, 'hp') * param(skill(data, 'talent'), 0);
    const stats: Record<string, StatSeed> = {
      hp: base(inheritedHp), spd: base(0), atk: base(view.stat(data.id, 'atk')), def: base(view.stat(data.id, 'def')),
    };
    for (const key of ['crit_rate', 'crit_dmg', 'wind_dmg', 'heal_rate', 'effect_res', 'all_dmg'] as const) {
      const rainfall = key === 'crit_dmg' && findModifier(view, data.id, 'rainfall', data.id)
        ? set(data, 125, 4, 1) : 0;
      stats[key] = { mode: 'split', convertible: stat(view, data.id, key) - rainfall, converted: 0 };
    }
    const origin = servantSkill(servant, '1140905');
    return [
      { kind: 'counter', entity: data.id, key: 'ica-generations', amount: 1 },
      { kind: 'spawn', entity: {
        id, profile: 'ica', team: 'ally', name: '小伊卡', slot: 5, level: data.level,
        stats, summoner: data.id, position, occupiesAfterDeath: false, natural: false,
      } },
      { kind: 'energy', entity: data.id, amount: param(origin, 0) + (generation === 1 ? param(origin, 1) : 0) },
    ];
  } };
}

function afterRain(data: PlayerData, row: SkillData): Step {
  return { kind: 'compute', run: view => {
    const source = data.id;
    const after = 'after-rain';
    const parent = modifierId(view, source, after, source);
    const ratio = param(row, 2) + (data.eidolon >= 1 ? rank(data, '140901', 0) : 0);
    return [{ kind: 'batch', effects: [
      buff(view, source, after, '雨过天晴', source, [], { stacks: param(row, 4) }),
      ...living(view, 'ally').map(member => buff(view, source, 'after-rain-hp', '雨过天晴·生命上限',
        member.definition.id, [{ stat: 'hp', amount: ratio, operation: 'whiteRatio' },
          { stat: 'hp', amount: param(row, 3) }], { parent })),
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
    { kind: 'compute', run: view => living(view, 'ally').flatMap(member => {
      const isIca = member.definition.profile === 'ica';
      const index = isIca ? (ultimate ? 5 : 2) : 0;
      return healing(view, data, data.id, member.definition.id, param(row, index), param(row, index + 1));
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
        target.definition.id, [], { lifetime: duration(view, target.definition.id, cone(data, 4)) })),
    ] },
    { kind: 'compute', run: view => {
      if (!entity(view, actor)?.hp) return [];
      const cumulative = counter(view, data.id, 'ica-healing');
      const lost = counter(view, data.id, 'cone-hp');
      const targets = options(view, 'enemy').map(target => target.id);
      return [
        { kind: 'attack', attack: { actor, label: row.name ?? '乌云乌云快走开！', category: 'extra',
          element: 'wind', hits: [{ targets, flat: cumulative * param(row, 0), toughness: row.toughness?.[1] ?? 0 }] } },
        { kind: 'counter', entity: data.id, key: 'ica-healing', amount: -(cumulative * param(row, 1)), min: 0 },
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
        ...marks.flatMap(mark => healing(next, data, id, mark.holder, param(row, 1), param(row, 2))),
        ...(findModifier(next, data.id, 'after-rain', data.id) ? living(next, 'ally').flatMap(member =>
          healing(next, data, id, member.definition.id, param(row, 3), param(row, 4))) : []),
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
  return buff(view, data.id, 'rainfall-crit', '甘霖·暴击伤害', target,
    [{ stat: 'crit_dmg', amount: set(data, 125, 4, 1) }], { parent });
}

function healingListener(data: PlayerData, event: Fact, view: BattleView): Effect[] {
  if (!event.actor || !event.target || event.nominalAmount === undefined) return [];
  const source = entity(view, event.actor);
  if (event.actor !== data.id && source?.definition.summoner !== data.id) return [];
  const effects: Effect[] = [{ kind: 'counter', entity: data.id, key: 'ica-healing', amount: event.nominalAmount }];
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

function listeners(data: PlayerData, servant: Servant): Listener[] {
  return [
    { kind: 'healed', run: (event, view) => healingListener(data, event, view) },
    {
      kind: 'entitySpawned', run(event, view) {
        const parent = findModifier(view, data.id, 'rainfall', data.id);
        return parent && event.target && entity(view, event.target)?.definition.team === 'ally'
          ? [rainfallCrit(view, data, event.target, parent.id)] : [];
      },
    },
    {
      kind: 'hpChanged', run(event, view) {
        const id = event.target;
        if (!id || event.reason === 'maxHpChanged' || (event.amount ?? 0) >= 0 ||
            entity(view, id)?.definition.team !== 'ally' || !(entity(view, id)?.hp)) return [];
        const spirit = ica(view, data);
        const grantSpeed = data.eidolon >= 2 && entity(view, id)?.definition.natural !== false;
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
        return event.target && entity(view, event.target)?.definition.summoner === data.id
          ? [{ kind: 'advance', entity: data.id, ratio: param(servantSkill(servant, '1140906'), 0) }] : [];
      },
    },
  ];
}

export function hyacineProfiles(data: PlayerData, servant: Servant, cerydra: PlayerData): EntityProfile[] {
  const basicMove = basic(data, undefined, 'hp', 0, (view, actor) => meritUse(view, cerydra, actor));
  return [{
    id: data.id,
    listeners: () => listeners(data, servant),
    hit: ({ target }, view) => ({
      vulnerabilities: findModifier(view, data.id, 'cone-vulnerability', target) ? cone(data, 3) : 0,
    }),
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
