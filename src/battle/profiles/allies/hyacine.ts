import { createStatSeedFromPropertyContributions } from '../../../stat/database-seed.js';
import type { LiveContribution, StatKey } from '../../../stat/types.js';
import { formationOccupants, formationPosition, isFormationTarget } from '../../formation.js';
import type { PlayerData, SkillData, WaveOneData } from '../../scene-types.js';
import type { BattleView, Effect, EntityProfile, Fact, Listener, RequestWindow, Step } from '../../types.js';
import { cleanDebuffs } from './shared.js';
import { activeTrace, basic, buff, counter, duration, energyMax, entity, findModifier, grantEnergy, living, modifierId, options, param, rank, skill, trace } from './shared.js';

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
  if (!defender?.hp || defender.departed || !entity(view, source)?.hp) return [];
  const criticalHp = defender.hp <= defender.maxHp * trace(data, '1409101', 1) ? trace(data, '1409101', 2) : 0;
  const outgoing = stat(view, source, 'heal_rate') + criticalHp;
  return [{ kind: 'heal', source, target,
    amount: (view.stat(data.id, 'hp') * ratio + flat) * (1 + outgoing) * (1 + stat(view, target, 'heal_taken')) }];
}

function healTarget(data: PlayerData, source: string, target: string, ratio: number, flat: number): Step {
  return { kind: 'compute', run: view => {
    const defender = entity(view, target);
    return defender && isFormationTarget(defender) ? healing(view, data, source, target, ratio, flat) : [];
  } };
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
    ...(activeTrace(data, '1409103') ? [buff(view, owner, storm, '暴风停歇', holder, [], { live: [
      live(storm, 'hp', 0, [speed, { entity: holder, stat: 'hp', view: 'white' }],
        ([spd, white]) => spd! > threshold ? white! * trace(data, '1409103', 1) : 0),
      live(storm, 'heal_rate', 1, [speed], ([spd]) =>
        Math.min(trace(data, '1409103', 4), Math.floor(Math.max(0, spd! - threshold) / trace(data, '1409103', 2)))
        * trace(data, '1409103', 3)),
    ] })] : []),
  ];
}

function smile(view: BattleView, data: PlayerData, holder: string): Effect {
  return buff(view, data.id, 'smile', '阴云莞尔', holder,
    [{ stat: 'crit_rate', amount: trace(data, '1409101', 0) }], { visible: false });
}

export function hyacinePassive(data: PlayerData): Step[] {
  return [
    { kind: 'compute', run: view => [
      ...(activeTrace(data, '1409102') ? [buff(view, data.id, 'soft-thunder', '雷雨轻柔', data.id,
        [{ stat: 'effect_res', amount: trace(data, '1409102', 0) }])] : []),
      ...(activeTrace(data, '1409101') ? [smile(view, data, data.id)] : []),
      ...healingBuffs(view, data, data.id),
    ] },
  ];
}

export function hyacineOpening(data: PlayerData): Step[] {
  const technique = skill(data, 'technique');
  return [
    {
      kind: 'compute', run: view => living(view, 'ally').map(member =>
        healTarget(data, data.id, member.definition.id, param(technique, 0), param(technique, 1))),
    },
    {
      kind: 'compute', run: view => living(view, 'ally').map(member =>
        buff(view, data.id, 'sunny-day', '天气正好，万物可爱！', member.definition.id,
          [{ stat: 'hp', amount: param(technique, 2), operation: 'whiteRatio' }],
          { lifetime: duration(view, member.definition.id, param(technique, 3)) })),
    },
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
          id, profile: servant.id, team: 'ally', name: '小伊卡', slot: 5, level: data.level, element: data.element,
          stats, summoner: data.id, position, occupiesAfterDeath: false, natural: false, immuneToDebuffs: true,
          panelEnergyMax: energyMax(data), hitEnergyToSummoner: true,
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

function healingSkill(data: PlayerData, servant: Servant, ultimate: boolean): Step[] {
  const row = skill(data, ultimate ? 'ultimate' : 'skill');
  return [
    summon(data, servant),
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
    if (modifier.holder !== id || modifier.lifetime?.entity !== id) return [];
    if (modifier.lifetime.turns === 1) return [{ kind: 'removeModifier', id: modifier.id, reason: '忆灵技结算' }];
    return [{ kind: 'modifier', modifier: { ...modifier, lifetime: {
      ...modifier.lifetime, turns: modifier.lifetime.turns - 1,
    } } }];
  });
}

function icaAttack(data: PlayerData, servant: Servant, actor: string): Step[] {
  const row = servantSkill(servant, '1140901');
  return [
    { kind: 'skillUse', use: { actor, skill: 'servant-skill', gameplayType: 'servant', category: 'extra', execute: view => {
      if (!entity(view, actor)?.hp) return [];
      const cumulative = counter(view, data.id, 'ica-healing') + counter(view, actor, 'ica-healing');
      const targets = options(view, 'enemy').map(target => target.id);
      return [
        { kind: 'batch', effects: [
          { kind: 'counter', entity: data.id, key: 'ica-healing', amount: 0, set: true },
          { kind: 'counter', entity: actor, key: 'ica-healing', amount: cumulative * (1 - param(row, 1)), set: true },
        ] },
        { kind: 'attack', attack: { actor, label: row.name ?? '乌云乌云快走开！', category: 'extra',
          element: 'wind', deferDefeat: true, killEnergy: { recipient: data.id, baseAmount: 10 },
          hits: [{ targets, flat: cumulative * param(row, 0), toughness: row.toughness?.[1] ?? 0 }] } },
        ...grantEnergy(data.id, row, actor),
      ];
    } } },
    { kind: 'compute', run: next => clearBuffTurns(next, actor) },
  ];
}

function icaHealEvent(data: PlayerData, servant: Servant, view: BattleView, phase?: RequestWindow): Effect[] {
  const spirit = ica(view, data);
  if (!spirit) return [];
  const marks = view.modifiers.filter(modifier => modifier.key === 'ica-wound' && modifier.source === data.id);
  if (marks.length === 0) return [];
  const row = servantSkill(servant, '1140903');
  const id = spirit.definition.id;
  return [
    ...marks.map((mark): Effect => ({ kind: 'removeModifier', id: mark.id, reason: '治疗标记结算' })),
    { kind: 'enqueue', request: { kind: 'ability', priority: 'reaction', actor: id, label: '牵起晴空的手',
      ...(phase === undefined ? {} : { phase }), steps: [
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
        const rain = findModifier(view, data.id, 'after-rain', data.id);
        const ownIca = spawned.profile === servant.id && spawned.summoner === data.id;
        return [
          ...(ownIca ? [
            ...(activeTrace(data, '1409101') ? [smile(view, data, target)] : []),
            ...healingBuffs(view, data, target),
          ] : []),
          ...(rain ? [afterRainHp(view, data, skill(data, 'ultimate'), target, rain.id)] : []),
        ];
      },
    },
    {
      kind: 'hpChanged', run(event, view) {
        const id = event.target;
        const target = id === undefined ? undefined : entity(view, id);
        if (!id || event.reason === 'maxHpChanged' || (event.amount ?? 0) >= 0 ||
            target?.definition.team !== 'ally' || !target.hp) return [];
        const spirit = ica(view, data);
        const grantSpeed = data.eidolon >= 2;
        return [
          ...(grantSpeed ? [pointSpeed(view, data, id)] : []),
          ...(spirit && id !== spirit.definition.id && isFormationTarget(target) && !findModifier(view, data.id, 'ica-wound', id)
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
    { kind: 'waveClearing', run: (_event, view) => icaHealEvent(data, servant, view, 'waveEnd') },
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

export function hyacineProfiles(data: PlayerData, servant: Servant): EntityProfile[] {
  const basicMove = basic(data, undefined, 'hp');
  return [{
    id: data.id,
    listeners: () => listeners(data, servant),
    skills: [
      basicMove,
      { id: 'skill', name: skill(data, 'skill').name ?? '爱在虹光洒落时', category: 'skill',
        legal: view => view.points >= (skill(data, 'skill').cost ?? 0),
        pay: (_view, actor) => [{ kind: 'points', actor, amount: -(skill(data, 'skill').cost ?? 0) }],
        plan: () => healingSkill(data, servant, false) },
      { id: 'ultimate', name: skill(data, 'ultimate').name ?? '飞入晨昏的我们', category: 'ultimate',
        energyCost: energyMax(data), plan: () => healingSkill(data, servant, true) },
    ],
  }, { id: servant.id, skills: [], inspection: (owner, subject, view) => owner === subject ? {
    resources: [{
      id: 'cumulative-healing', name: '累计治疗', holder: owner,
      value: counter(view, data.id, 'ica-healing') + counter(view, owner, 'ica-healing'),
      display: 'integer',
    }],
  } : {} }];
}
