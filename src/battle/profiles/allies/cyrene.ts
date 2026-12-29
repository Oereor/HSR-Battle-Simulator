import { lifePoem, meritPoem, nightPoem, realmPoem, skyPoem, skyBeneficiary, icaHealing, type PoemValues } from './poems.js';
import type { SplitStatSeed } from '../../../stat/types.js';
import type { PlayerData, ServantData, SkillData } from '../../scene-types.js';
import type { BattleView, Effect, EntityProfile, EntityState, Listener, Modifier, ModifierReference, Step } from '../../types.js';
import { activeTrace, buff, cleanDebuffs, counter, duration, entity, findModifier, living, modifierId, options, param, rank, skill, trace } from '../queries.js';
import { basic } from '../skill-steps.js';

const future = 'cyrene/future';
const realm = 'cyrene/field';
const ripples = 'cyrene/ripples';
const recollection = 'cyrene/recollection';
const excessRecollection = 'cyrene/extra-recollection';
const story = 'cyrene/story';
const genericPoem = 'cyrene/gift';
const teamAura = 'cyrene/team-aura';
const teamDamage = 'cyrene/talent-damage';
const triadDamage = 'cyrene/triad-damage';
const giftCount = 'cyrene/gift-recipients';
const dances = 'cyrene/dance-count';
const storyHalo = 'cyrene/story-defense';
const memoryPoem = 'cyrene/trailblazer-poem';
const memoryPoemDance = 'memory-poem-dance';

function triad(view: BattleView, data: PlayerData) {
  const owner = entity(view, data.id);
  if (!owner?.hp || owner.departed || !activeTrace(data, '1415103')) return undefined;
  const threshold = trace(data, '1415103', 0);
  if (view.stat(data.id, 'spd') < threshold) return undefined;
  const excess = Math.min(trace(data, '1415103', 2), Math.floor(view.stat(data.id, 'spd', 'convertible') - threshold));
  return { boosts: trace(data, '1415103', 3), penetration: Math.max(0, excess) * trace(data, '1415103', 1) };
}

function damageAuras(view: BattleView, data: PlayerData, holder: string, parent: string): Effect[] {
  const talent = skill(data, 'talent');
  const effects = [buff(view, data.id, teamDamage, talent.name ?? '众愿啊，汇流如歌', holder,
    [{ stat: 'all_dmg', amount: param(talent, 1) }], { parent })];
  if (!activeTrace(data, '1415103')) return effects;
  const id = modifierId(view, data.id, triadDamage, holder);
  const minimumSpeed = trace(data, '1415103', 0);
  const damage = trace(data, '1415103', 3);
  effects.push(buff(view, data.id, triadDamage, '三相的因果', holder, [], {
    parent, visible: false, live: [{
      id: `${id}/all_dmg`, source: { entity: data.id, effectId: triadDamage, instanceId: id },
      stage: 'afterConversion', target: { entity: holder, stat: 'all_dmg' },
      reads: [{ entity: data.id, stat: 'spd', view: 'effective' }],
      evaluate: ([speed = 0]) => speed >= minimumSpeed ? damage : 0,
    }],
  }));
  return effects;
}

function servantRow(servant: ServantData, key: string): SkillData {
  const row = servant.skills[key];
  if (!row) throw new Error(`缺少德谬歌技能 ${key}`);
  return row;
}

function alliedDemiurge(view: BattleView, owner: string, servant: ServantData): EntityState | undefined {
  return living(view, 'ally').find(({ definition }) => definition.profile === servant.id && definition.summoner === owner);
}

function gain(view: BattleView, data: PlayerData, amount: number, source?: string): Effect[] {
  const changed = findModifier(view, data.id, ripples, data.id);
  const talent = skill(data, 'talent');
  const max = param(talent, changed ? 2 : 3);
  const excess = changed ? 0 : Math.max(0, counter(view, data.id, recollection) + amount - max);
  const resource = { ...(source === undefined ? {} : { source }) };
  return [
    { kind: 'counter', entity: data.id, key: recollection, amount, max, resource },
    ...(excess > 0 ? [{ kind: 'counter' as const, entity: data.id, key: excessRecollection, amount: excess,
      max: param(talent, 2) - max, resource }] : []),
  ];
}

function futureMark(view: BattleView, data: PlayerData, target: string): Effect {
  const effect = buff(view, data.id, future, '未来', target, [], { inspection: { kind: 'buff', recipients: [target] } });
  return { ...effect, modifier: { ...effect.modifier, rememberOnDeath: true } };
}

function grantFuture(view: BattleView, data: PlayerData, servant: ServantData): Effect[] {
  return living(view, 'ally').filter(({ definition }) => definition.id !== data.id &&
    definition.profile !== servant.id).map(({ definition }) => futureMark(view, data, definition.id));
}

function triggerFuture(view: BattleView, data: PlayerData, actor: string,
  holderModifiers?: readonly ModifierReference[]): Effect[] {
  const mark = findModifier(view, data.id, future, actor);
  if (!mark && !holderModifiers?.some(m => m.key === future && m.holder === actor && m.source === data.id)) return [];
  const holder = entity(view, actor)?.definition;
  const retain = activeTrace(data, '1415101') && holder?.summoner !== undefined;
  const first = `cyrene/future-seen/${holder?.avatarId ?? holder?.profile ?? actor}`;
  return [
    ...(mark && !retain ? [{ kind: 'removeModifier' as const, id: mark.id, reason: '未来消费' }] : []),
    ...gain(view, data, param(skill(data, 'talent'), 0), actor),
    ...(counter(view, data.id, first) === 0 ? [
      { kind: 'counter' as const, entity: data.id, key: first, amount: 1, set: true },
      { kind: 'counter' as const, entity: data.id, key: 'cyrene/future-actors', amount: 1 },
    ] : []),
  ];
}

function fieldRatio(data: PlayerData, gifts: number): number {
  const base = param(skill(data, 'skill'), 0);
  return data.eidolon < 2 ? base : base + Math.min(gifts * rank(data, '141502', 2), rank(data, '141502', 3));
}

function field(data: PlayerData, indefinite = false): Step {
  const skillRow = skill(data, 'skill');
  return { kind: 'compute', run: view => [buff(view, data.id, realm, skillRow.name ?? '盛放吧，来世的乐土', data.id, [], {
    ...(!indefinite ? { stacks: param(skillRow, 1) } : {}),
    values: { trueDamage: fieldRatio(data, counter(view, data.id, giftCount)) },
    inspection: { kind: 'buff', recipients: living(view, 'ally').map(e => e.definition.id),
      description: '我方造成伤害后，按结界比例结算独立真伤。' },
  })] };
}

function noteGift(view: BattleView, data: PlayerData, target: string): Effect[] {
  if (data.eidolon < 2) return [];
  const recipient = entity(view, target)?.definition;
  if (!recipient) return [];
  const owner = data.id;
  const key = `cyrene/gift-seen/${recipient.avatarId ?? recipient.id}`;
  if (counter(view, owner, key)) return [];
  const active = findModifier(view, owner, realm, owner);
  return [
    { kind: 'counter', entity: owner, key, amount: 1, set: true },
    { kind: 'counter', entity: owner, key: giftCount, amount: 1 },
    ...(active ? [{ kind: 'modifier' as const, modifier: { ...active,
      values: { trueDamage: fieldRatio(data, counter(view, owner, giftCount) + 1) } } }] : []),
  ];
}

const heirs: Readonly<Record<number, string>> = {
  1407: '1141517', 1408: '1141521', 1409: '1141519', 1412: '1141523', 1413: '1141524', 8007: '1141513', 8008: '1141513',
};

export function cyrenePassive(data: PlayerData, servant: ServantData): Step[] {
  return [{ kind: 'compute', run: view => {
    const recipients = living(view, 'ally');
    const parent = modifierId(view, data.id, teamAura, data.id);
    const talent = skill(data, 'talent');
    const count = recipients.filter(({ definition }) => definition.id !== data.id &&
      !definition.summoner && (definition.path === 'Memory' || heirs[definition.avatarId ?? 0])).length;
    const opening = activeTrace(data, '1415102') && count > 0 ? trace(data, '1415102', Math.min(2, count - 1)) : 0;
    return [{ kind: 'batch', effects: [
      buff(view, data.id, teamAura, talent.name ?? '众愿啊，汇流如歌', data.id, [], { visible: false }),
      ...recipients.flatMap(({ definition }) => damageAuras(view, data, definition.id, parent)),
    ] }, ...grantFuture(view, data, servant), ...(opening > 0 ? gain(view, data, opening, data.id) : []),
      ...(data.eidolon >= 2 ? [{ kind: 'compute' as const, run: (current: BattleView) =>
        gain(current, data, rank(data, '141502', 0), data.id) }] : []),
    ];
  } }];
}

export function cyreneTechnique(data: PlayerData): Step[] {
  return [field(data)];
}

function extraDemiurge(actor: string): Effect {
  return { kind: 'enqueue', request: { actor, kind: 'extra', priority: 'chain',
    label: '德谬歌·额外回合', acrossWave: 'retain' } };
}

function advanceTeam(ratio: number): Step {
  return { kind: 'compute', run: view => [
    { kind: 'advanceBatch', targets: living(view, 'ally').map(({ definition }) => ({ entity: definition.id, ratio })) },
  ] };
}

function summon(view: BattleView, data: PlayerData, servant: ServantData): Step[] {
  const owner = entity(view, data.id);
  if (!owner || alliedDemiurge(view, data.id, servant)) return [];
  const ultimate = skill(data, 'ultimate');
  const hp = owner.definition.stats.hp;
  if (!hp) throw new Error('Missing Cyrene HP seed');
  const hpRatio = param(ultimate, 0);
  const talent = servantRow(servant, '1141503');
  const passiveHp = param(talent, 0);
  const id = `${servant.id}:1`;
  const split = (value: number) => ({ mode: 'split' as const, white: value, convertible: value, converted: 0 });
  const staticHp: SplitStatSeed = hp.mode === 'split' ? hp : { ...hp, ...split(hp.effective), white: hp.white ?? hp.effective };
  const base = { ...owner.definition.stats, hp: {
    ...staticHp, white: (staticHp.white ?? 0) * hpRatio, convertible: staticHp.convertible * hpRatio,
    converted: staticHp.converted * hpRatio,
    ...(staticHp.effectiveOverride === undefined ? {} : { effectiveOverride: staticHp.effectiveOverride * hpRatio }),
    sources: staticHp.sources?.map(source => source.bucket === 'ratio' ? source : { ...source, value: source.value * hpRatio }) ?? [],
  }, spd: { ...split(0), effectiveOverride: 0 } };
  const critUp = param(ultimate, 2);
  const excess = counter(view, data.id, excessRecollection);
  return [
    ...(excess > 0 ? [
      { kind: 'counter' as const, entity: data.id, key: excessRecollection, amount: 0, set: true, resource: { source: data.id } },
      { kind: 'counter' as const, entity: data.id, key: recollection, amount: excess,
        max: param(skill(data, 'talent'), 2), resource: { source: data.id } },
    ] : []),
    { kind: 'spawn', entity: { id, team: 'ally', profile: servant.id, name: '德谬歌', level: data.level, slot: 7,
      natural: false, selectable: false, occupiesFormation: false, occupiesAfterDeath: false,
      element: 'ice', summoner: data.id, energyOwner: 'summoner', stats: base } },
    { kind: 'syncHp', source: data.id, target: id },
    { kind: 'compute', run: next => [{ kind: 'batch', effects: [data.id, id].map(target =>
      buff(next, data.id, 'cyrene/demiurge-hp', talent.name ?? '等待，在所有的过去', target,
        [{ stat: 'hp', amount: passiveHp, operation: 'whiteRatio' }, { stat: 'crit_rate', amount: critUp }])) }] },
    { kind: 'compute', run: next => living(next, 'ally').flatMap(({ definition }) =>
      cleanDebuffs(next, definition.id, 'control', next.modifiers.length)) },
    { kind: 'compute', run: next => [buff(next, data.id, ripples, '往昔的涟漪', data.id, [])] },
    { kind: 'activateUltimates', source: data.id },
    field(data, true),
    { kind: 'counter', entity: id, key: story, amount: 1, resource: { source: data.id } },
    ...(data.eidolon >= 6 ? [advanceTeam(rank(data, '141506', 0))] : []),
    extraDemiurge(id),
  ];
}

function nextStory(view: BattleView, actor: string, data: PlayerData, servant: ServantData, amount = 1): Effect[] {
  const max = param(servantRow(servant, '1141526'), 1);
  const effects: Effect[] = amount ? [{ kind: 'counter', entity: actor, key: story, amount, resource: { source: data.id } }] : [];
  if (counter(view, actor, story) + amount >= max && options(view, 'enemy').length &&
    !view.requests.some(request => request.actor === actor && request.kind === 'extra' && request.skill === 'story')) {
    effects.push({ kind: 'enqueue', request: { actor, kind: 'extra', priority: 'chain', label: '德谬歌·故事',
      skill: 'story', acrossWave: 'retain' } });
  }
  return effects;
}

function storyDefense(view: BattleView, data: PlayerData, actor: string, parent: string, target: string): Effect {
  return buff(view, actor, `${storyHalo}/recipient`, '防御力降低', target,
    [{ stat: 'def', operation: 'whiteRatio', amount: -rank(data, '141506', 1) }],
    { parent, dispellable: false, values: { debuff: 1 } });
}

function storyRankSix(view: BattleView, data: PlayerData, actor: string): Step[] {
  if (findModifier(view, actor, storyHalo, actor)) return [advanceTeam(rank(data, '141506', 2))];
  const parent = modifierId(view, actor, storyHalo, actor);
  return [{ kind: 'batch', effects: [
    buff(view, actor, storyHalo, '真我诗', actor, [], { visible: false, dispellable: false }),
    ...living(view, 'enemy').map(({ definition }) => storyDefense(view, data, actor, parent, definition.id)),
  ] }];
}

function listeners(data: PlayerData, servant: ServantData): readonly Listener[] {
  const updateStoryDefense = (view: BattleView, target: string | undefined): Effect[] => {
    const actor = alliedDemiurge(view, data.id, servant)?.definition.id;
    const parent = actor && findModifier(view, actor, storyHalo, actor);
    return actor && parent && target && entity(view, target)?.definition.team === 'enemy' &&
      !findModifier(view, actor, `${storyHalo}/recipient`, target) ? [storyDefense(view, data, actor, parent.id, target)] : [];
  };
  return [
    { kind: 'entitySpawned', run(event, view) {
      const target = event.target ? entity(view, event.target) : undefined;
      if (target?.definition.team === 'enemy') {
        const spirit = alliedDemiurge(view, data.id, servant);
        return spirit ? [...updateStoryDefense(view, target.definition.id), ...nextStory(view, spirit.definition.id, data, servant, 0)] : [];
      }
      if (target?.definition.team !== 'ally' || target.definition.battleEvent) return [];
      const aura = findModifier(view, data.id, teamAura, data.id);
      const boosts = aura ? damageAuras(view, data, target.definition.id, aura.id) : [];
      if (target.definition.profile === servant.id && target.definition.summoner === data.id) {
        return [...boosts, ...noteGift(view, data, data.id)];
      }
      if (!target.definition.summoner) return boosts;
      const parent = findModifier(view, data.id, genericPoem, target.definition.summoner);
      const memory = findModifier(view, data.id, memoryPoem, target.definition.summoner);
      return [...boosts, ...(activeTrace(data, '1415101') ? [futureMark(view, data, target.definition.id)] : []),
        ...(parent ? [genericGiftChild(view, target.definition.id, parent)] : []),
        ...(memory ? [memoryGift(view, data, servantRow(servant, '1141513'), target.definition.id, memory.id)] : [])];
    } },
    { kind: 'phaseStarted', run: (event, view) => updateStoryDefense(view, event.target) },
    { kind: 'actionCompleted', run: (event, view) => event.actor === data.id ? grantFuture(view, data, servant) : [] },
    { kind: 'insertAbilityStarted', run: (event, view) => event.actor
      ? triggerFuture(view, data, event.actor, event.holderModifiers) : [] },
    { kind: 'resourceChanged', run(event, view) {
      const current = event.resource;
      const threshold = param(skill(data, 'talent'), 3);
      return event.target === data.id && current?.key === recollection && current.before < threshold && current.after >= threshold &&
        !findModifier(view, data.id, ripples, data.id) ? cleanDebuffs(view, data.id, 'debuff', view.modifiers.length) : [];
    } },
    { kind: 'turnStarted', run(event, view) {
      const active = findModifier(view, data.id, realm, data.id);
      if (event.actor !== data.id || !active?.stacks) return [];
      return active.stacks === 1 ? [{ kind: 'removeModifier', id: active.id, reason: '昔涟回合开始' }]
        : [{ kind: 'modifier', modifier: { ...active, stacks: active.stacks - 1 } }];
    } },
    { kind: 'hpChanged', run(event, view) {
      if (event.target !== data.id || event.hp?.kind === 'maxHp') return [];
      const demiurge = alliedDemiurge(view, data.id, servant);
      return demiurge && entity(view, data.id)?.hp ? [{ kind: 'syncHp', source: data.id, target: demiurge.definition.id }] : [];
    } },
    { kind: 'healed', run(event, view) {
      if (!event.actor || event.nominalAmount === undefined ||
          !skyBeneficiary(entity(view, event.actor)) || !findModifier(view, data.id, skyPoem, event.actor)) return [];
      return [{ kind: 'counter', entity: event.actor, key: icaHealing,
        amount: event.nominalAmount * param(servantRow(servant, '1141519'), 0) }];
    } },
    { kind: 'skillEnded', run(event, view) {
      if (!event.actor || (event.category !== 'ultimate' && event.category !== 'skill')) return [];
      const sky = findModifier(view, data.id, skyPoem, event.actor);
      const effects: Effect[] = [];
      if (sky?.stacks) {
        effects.push(sky.stacks === 1 ? { kind: 'removeModifier', id: sky.id, reason: '天空之诗消耗' }
          : { kind: 'modifier', modifier: { ...sky, stacks: sky.stacks - 1 } });
      }
      if (event.actor === data.id && event.category === 'ultimate') {
        const spirit = alliedDemiurge(view, data.id, servant);
        if (spirit) effects.push(...nextStory(view, spirit.definition.id, data, servant));
      }
      return effects;
    } },
  ];
}

function genericGiftChild(view: BattleView, target: string, parent: Modifier): Effect {
  return buff(view, parent.source, `${genericPoem}/servant`, parent.name, target,
    [{ stat: 'all_dmg', amount: parent.values?.amount ?? 0 }], { parent: parent.id });
}

function memoryGift(view: BattleView, data: PlayerData, row: SkillData, holder: string, parent: string): Effect {
  const id = modifierId(view, data.id, memoryPoem, holder);
  const source = { entity: data.id, effectId: memoryPoem, instanceId: id };
  return buff(view, data.id, memoryPoem, row.name ?? '献予「创世」之诗', holder, [], { parent, live: [
    { id: `${id}/atk`, source, target: { entity: holder, stat: 'atk' }, stage: 'conversion',
      reads: [{ entity: data.id, stat: 'hp', view: 'convertible' }], evaluate: ([hp = 0]) => hp * param(row, 0) },
    { id: `${id}/crit`, source, target: { entity: holder, stat: 'crit_rate' }, stage: 'conversion',
      reads: [{ entity: data.id, stat: 'crit_rate', view: 'convertible' }], evaluate: ([crit = 0]) => crit * param(row, 1) },
  ] });
}

function gift(view: BattleView, data: PlayerData, servant: ServantData, target: string): Step[] {
  const holder = entity(view, target);
  if (!holder) return [];
  const avatar = holder.definition.avatarId;
  const giftId = avatar === undefined ? undefined : heirs[avatar];
  if (!giftId) {
    const row = servantRow(servant, '1141502');
    const amount = param(row, 1);
    const parent = buff(view, data.id, genericPoem, row.name ?? '此诗，献予一切生命', target,
      [{ stat: 'all_dmg', amount }], { lifetime: duration(view, target, param(row, 2)), values: { amount } });
    if (parent.kind !== 'modifier') return [];
    return [parent, ...living(view, 'ally').filter(member => member.definition.summoner === target)
      .map(member => genericGiftChild(view, member.definition.id, parent.modifier))];
  }
  const row = servantRow(servant, giftId);
  const name = row.name ?? giftId;
  if (avatar === 1408) return [buff(view, data.id, realmPoem, '境界专属赠诗', target, [], {
    values: { damageBonus: param(row, 0), healthCost: param(row, 1), hits: param(row, 2), multiplier: param(row, 3),
      kindlingNeeded: param(row, 4), critPerKindling: param(row, 5), critCap: param(row, 6),
      kindling: param(row, 7), scourge: param(row, 8) } satisfies PoemValues<typeof realmPoem>,
  })];
  if (avatar === 1407) return [buff(view, data.id, lifePoem, name, target, [], {
    values: { capRatio: param(row, 2), multiplierPerPercent: param(row, 1), sparseMultiplierPerPercent: param(row, 4),
      sparseThreshold: param(row, 5) } satisfies PoemValues<typeof lifePoem>,
  })];
  if (avatar === 1413) return [buff(view, data.id, nightPoem, name, target, [], {
    values: { servantDamage: param(row, 0), memoria: param(row, 1), critDamageRatio: param(row, 2) } satisfies PoemValues<typeof nightPoem>,
  })];
  if (avatar === 1409) return [{ kind: 'energy', entity: target, amount: param(row, 1), source: data.id }];
  if (avatar === 1412) return [buff(view, data.id, meritPoem, name, target, [], {
    values: { critDamage: param(row, 0), raidCharge: param(row, 1) } satisfies PoemValues<typeof meritPoem>,
  })];
  if (avatar === 8007 || avatar === 8008) {
    const spirit = alliedDemiurge(view, data.id, servant);
    if (!spirit) return [];
    const anchor = buff(view, data.id, `${memoryPoem}/anchor`, name, spirit.definition.id, [], { visible: false });
    const parent = memoryGift(view, data, row, target, anchor.modifier.id);
    const id = modifierId(view, data.id, memoryPoem, target);
    return [anchor, parent, ...living(view, 'ally').filter(member => member.definition.summoner === target)
      .map(member => memoryGift(view, data, row, member.definition.id, id))];
  }
  return [{ kind: 'unsupported', reason: `尚未支持昔涟联动 ${name}` }];
}

function demiurgeMove(data: PlayerData, servant: ServantData, actor: string, target?: string, fromStory = false): Step {
  const skillId = target === undefined ? '1141501' : '1141502';
  return { kind: 'skillUse', use: {
    actor, skill: 'servant-skill', gameplayType: 'servant', category: 'extra', ...(target === undefined ? {} : { target }),
    execute(view) {
      if (target !== undefined) {
        const gifted = gift(view, data, servant, target);
        return gifted.some(step => step.kind === 'unsupported') ? gifted : [...gifted, ...noteGift(view, data, target)];
      }
      const row = servantRow(servant, skillId);
      const bounce = servantRow(servant, '1141526');
      const targets = options(view, 'enemy').map(option => option.id);
      const bonusBounces = fromStory && data.eidolon >= 1 ? rank(data, '141501', 1) : 0;
      const bounceRatio = param(bounce, 0) + (data.eidolon >= 4 ? counter(view, data.id, dances) * rank(data, '141504', 0) : 0);
      const hits = [
        { targets, presentation: { pattern: 'aoe' as const }, scaling: { stat: 'hp' as const, ratio: param(row, 0) }, toughness: row.toughness?.[1] ?? 0 },
        ...Array.from({ length: counter(view, data.id, 'cyrene/future-actors') + bonusBounces }, () => ({
          targets: [], randomTarget: { label: '花与箭的舞曲·弹射目标', options: (next: BattleView) => options(next, 'enemy') },
          scaling: { stat: 'hp' as const, ratio: bounceRatio }, toughness: row.toughness?.[0] ?? 0,
        })),
      ];
      return [
        ...(bonusBounces > 0 ? gain(view, data, rank(data, '141501', 0), actor) : []),
        ...(fromStory && data.eidolon >= 6 ? storyRankSix(view, data, actor) : []),
        { kind: 'attack', attack: { actor, element: 'ice', category: 'extra', label: row.name ?? '花与箭的舞曲', hits } },
        ...(data.eidolon >= 4 ? [{ kind: 'counter' as const, entity: data.id, key: dances, amount: 1, max: rank(data, '141504', 1) }] : []),
      ];
    },
  } };
}

export function cyreneProfiles(data: PlayerData, servant: ServantData): readonly EntityProfile[] {
  const ultimate = skill(data, 'ultimate');
  const enhanced = skill(data, 'enhancedBasic');
  const repeated = skill(data, 'enhancedUltimate');
  const standard = skill(data, 'skill');
  const regularBasic = basic(data, undefined, 'hp');
  const inRipples = (view: BattleView) => !!findModifier(view, data.id, ripples, data.id);
  return [{
    id: data.id,
    listeners: () => listeners(data, servant),
    inspection: (owner, subject, view) => {
      const target = entity(view, subject);
      const active = triad(view, data);
      const triadStatus = findModifier(view, data.id, triadDamage, subject);
      const penetration = subject === owner || (target?.definition.summoner === owner && target.definition.profile === servant.id);
      return {
        ...(subject === owner ? { resources: [{ id: recollection, name: '追忆', holder: subject,
          value: counter(view, subject, recollection), max: param(skill(data, 'talent'), inRipples(view) ? 4 : 3) },
          ...(inRipples(view) ? [] : [{ id: excessRecollection, name: '溢出追忆', holder: subject,
            value: counter(view, subject, excessRecollection), max: param(skill(data, 'talent'), 2) - param(skill(data, 'talent'), 3) }])]
        } : {}),
        ...(active && triadStatus ? { effects: [{
          id: triadStatus.id, kind: 'buff' as const, name: '三相的因果', source: owner, holder: subject, recipients: [subject],
          values: [{ label: 'all_dmg', value: active.boosts, format: 'percent' as const },
            ...(penetration && active.penetration ? [{ label: '冰属性抗性穿透', value: active.penetration, format: 'percent' as const }] : [])],
        }] } : {}),
      };
    },
    hit: ({ attack }, view, owner) => {
      const actor = entity(view, attack.actor)?.definition;
      if (attack.element !== 'ice' || (attack.actor !== owner && !(actor?.summoner === owner && actor.profile === servant.id))) return {};
      const penetration = triad(view, data)?.penetration;
      return penetration ? { penetration } : {};
    },
    breakDamage: ({ actor, element }, view, owner) => {
      const source = entity(view, actor)?.definition;
      const active = triad(view, data);
      return element === 'ice' && (actor === owner || source?.summoner === owner && source.profile === servant.id) && active?.penetration
        ? { penetration: active.penetration } : {};
    },
    afterDamage(detail, original, view) {
      const active = findModifier(view, data.id, realm, data.id);
      const attacker = entity(view, detail.actor)?.definition;
      const pendingDefeat = detail.kind === 'regular' && detail.targetPendingDefeat;
      if (!active || (!pendingDefeat && detail.hpBefore <= detail.hpAfter) || attacker?.team !== 'ally' || attacker.battleEvent ||
          entity(view, detail.target)?.definition.team !== 'enemy') return [];
      return [{ kind: 'attack', attack: { actor: attacker.id, category: 'extra', element: data.element,
        label: '盛放吧，来世的乐土·真实伤害', damageKind: 'additional', trueDamage: true, allowDepletedTarget: true,
        ...(original.allowDefeatedSource ? { allowDefeatedSource: true } : {}),
        hits: [{ targets: [detail.target], flat: (detail.creditedDamage ?? detail.result.damage) * (active.values?.trueDamage ?? 0), crit: false }] } }];
    },
    skillUse: [{
      id: 'cyrene/future',
      before: (view, use) => triggerFuture(view, data, use.actor),
    }, {
      id: memoryPoem,
      after(view, use) {
        if (use.skill !== 'enhancedBasic' || !findModifier(view, data.id, memoryPoem, use.actor)) return [];
        const spirit = alliedDemiurge(view, data.id, servant);
        const label = `德谬歌·${servantRow(servant, '1141513').name ?? '献予「创世」之诗'}`;
        return spirit ? [{ kind: 'enqueue', request: { actor: spirit.definition.id, kind: 'extra',
          skill: memoryPoemDance, label, priority: 'chain', acrossWave: 'retain' } }] : [];
      },
    }],
    skills: [
      { ...regularBasic, legal: view => !inRipples(view), plan: (view, actor, target) => [
        ...gain(view, data, param(skill(data, 'basic'), 1), actor), ...regularBasic.plan(view, actor, target),
      ] },
      { id: 'skill', name: standard.name ?? '盛放吧，来世的乐土', category: 'skill',
        legal: view => !inRipples(view) && view.points >= (standard.cost ?? 0),
        pay: () => [{ kind: 'points', actor: data.id, amount: -(standard.cost ?? 0) }],
        plan: view => [...gain(view, data, param(standard, 2), data.id), field(data)] },
      { id: 'enhancedBasic', name: enhanced.name ?? '向着爱与明天♪', category: 'basic',
        legal: inRipples, targets: view => options(view, 'enemy'),
        plan: (view, actor, target) => {
          if (!target) return [];
          const targets = options(view, 'enemy').map(option => option.id);
          return [...gain(view, data, param(enhanced, 1), actor), { kind: 'attack', attack: {
            actor, label: enhanced.name ?? '向着爱与明天♪', category: 'basic', element: 'ice',
            hits: [
              { targets: [target], scaling: { stat: 'hp', ratio: param(enhanced, 2) }, toughness: 15 },
              ...[0.3, 0.7].map(ratio => ({
                targets, scaling: { stat: 'hp' as const, ratio: param(enhanced, 0) * ratio },
                toughness: (enhanced.toughness?.[1] ?? 0) * ratio,
              })),
            ],
          } }];
        } },
      { id: 'ultimate', name: ultimate.name ?? '诗的「◦」誓约的「∞」', category: 'ultimate',
        legal: view => !inRipples(view) && counter(view, data.id, recollection) >= param(ultimate, 1),
        pay: () => [{ kind: 'counter', entity: data.id, key: recollection, amount: -param(ultimate, 3),
          resource: { source: data.id } }],
        plan: view => summon(view, data, servant) },
      { id: 'enhancedUltimate', name: repeated.name ?? '一如初见的重逢', category: 'ultimate',
        legal: view => inRipples(view) && counter(view, data.id, recollection) >= param(repeated, 0) &&
          !!alliedDemiurge(view, data.id, servant),
        pay: () => [{ kind: 'counter', entity: data.id, key: recollection, amount: -param(repeated, 0),
          resource: { source: data.id } }],
        plan: view => {
          const spirit = alliedDemiurge(view, data.id, servant);
          return spirit ? [extraDemiurge(spirit.definition.id)] : [];
        } },
    ],
  }, {
    id: servant.id,
    inspection: (owner, subject, view) => owner === subject ? { resources: [{
      id: story, name: '故事', holder: owner, value: counter(view, owner, story),
      max: param(servantRow(servant, '1141526'), 1),
    }] } : {},
    substituteTurnAfter: 'servant',
    skillUse: [{
      id: 'cyrene/demiurge-after-use',
      after(view, use, owner) {
        if (use.actor !== owner || use.gameplayType !== 'servant') return [];
        return [...living(view, 'ally').filter(skyBeneficiary).map(member => {
          const target = member.definition.id;
          const stacks = (findModifier(view, data.id, skyPoem, target)?.stacks ?? 0) + 2;
          return buff(view, data.id, skyPoem, '献予「天空」之诗', target, [], { stacks });
        })];
      },
    }],
    skills: [
      { id: 'basic', name: servantRow(servant, '1141501').name ?? '花与箭的舞曲',
        category: 'basic', managesUses: true, plan: (_view, actor) => [demiurgeMove(data, servant, actor)] },
      { id: 'skill', name: servantRow(servant, '1141502').name ?? '此诗，献予一切生命',
        category: 'skill', managesUses: true,
        targets: view => options(view, 'ally').filter(option => option.id !== data.id && !entity(view, option.id)?.definition.summoner),
        plan: (_view, actor, target) => target ? [demiurgeMove(data, servant, actor, target)] : [] },
      { id: 'story', name: servantRow(servant, '1141501').name ?? '花与箭的舞曲', category: 'extra', managesUses: true,
        legal: (view, actor) => counter(view, actor, story) >= param(servantRow(servant, '1141526'), 1) && options(view, 'enemy').length > 0,
        plan: (_view, actor) => [{ kind: 'counter', entity: actor, key: story, amount: 0, set: true, resource: { source: data.id } },
          demiurgeMove(data, servant, actor, undefined, true)] },
      { id: memoryPoemDance, name: servantRow(servant, '1141501').name ?? '花与箭的舞曲', category: 'extra', managesUses: true,
        legal: view => options(view, 'enemy').length > 0,
        plan: (_view, actor) => [demiurgeMove(data, servant, actor)] },
    ],
  }];
}
