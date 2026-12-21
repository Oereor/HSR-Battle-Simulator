import type { CharacterDefinition, OpeningPart } from '../../composition.js';
import { energyGain } from '../../energy.js';
import { formationOccupants, formationPosition } from '../../formation.js';
import { isLiving } from '../../lifecycle.js';
import type { PlayerData, ServantData, SkillData } from '../../scene-types.js';
import type { BattleView, Effect, EntityProfile, EntityState, Hit, Listener, Modifier, Step } from '../../types.js';
import { attack, basic, grantEnergy } from '../skill-steps.js';
import { activeTrace, buff, cleanDebuffs, counter, duration, energyMax, entity, findModifier, living, modifierId, need, options, param, rank, skill, trace } from '../queries.js';

const charge = 'mimi-charge';
const epic = 'mimi-epic';
const remainder = 'mimi-energy-remainder';
const generationKey = 'mimi-generation';
const rankAllowance = 'mimi-e2-uses';
const critAura = 'mimi-crit-aura';
const support = 'mimi-support';
const sharedSupport = 'mimi-support-shared';
const chargeLimit = 100;

function traceId(data: PlayerData, n: number): string {
  return String(data.avatarId * 1000 + n);
}

function rankParam(data: PlayerData, n: number, index: number): number {
  return rank(data, String(data.avatarId * 100 + n), index);
}

function mimiSkill(servant: ServantData, id: number): SkillData {
  const row = servant.skills[String(id)];
  if (!row) throw new Error(`缺少迷迷技能 ${id}`);
  return row;
}

function mimi(view: BattleView, owner: string, servant: ServantData): EntityState | undefined {
  return living(view, 'ally').find(({ definition }) => definition.summoner === owner && definition.profile === servant.id);
}

function actualEnergyMax(view: BattleView, id: string): number {
  const unit = entity(view, id)?.definition;
  const owner = unit?.summoner && entity(view, unit.summoner)?.definition;
  return owner ? owner.energyMax ?? 0 : unit?.energyMax ?? unit?.panelEnergyMax ?? 0;
}

function gainCharge(view: BattleView, id: string, amount: number, source: string): Effect[] {
  const spirit = entity(view, id);
  if (!spirit || !isLiving(spirit)) return [];
  const before = counter(view, id, charge);
  if (!(amount > 0) || before >= chargeLimit) return [];
  return [{ kind: 'counter', entity: id, key: charge, amount, max: chargeLimit, resource: { source } },
    ...(before + amount >= chargeLimit ? [{ kind: 'advanceBatch' as const, targets: [{ entity: id, ratio: 1 }],
      ...(view.active === id ? { adjustCurrentTurn: true as const } : {}) }] : [])];
}

function aura(view: BattleView, source: string, holder: string, row: SkillData): Effect {
  const id = modifierId(view, source, critAura, holder);
  return buff(view, source, critAura, row.name ?? '伙伴！一起！', holder, [], {
      ...(source === holder ? {} : { parent: modifierId(view, source, critAura, source) }),
      live: [{ id: `${id}/conversion`, source: { instanceId: id, effectId: critAura, entity: source },
        target: { entity: holder, stat: 'crit_dmg' }, stage: 'conversion',
        reads: [{ entity: source, stat: 'crit_dmg', view: 'convertible' }],
        evaluate: ([amount]) => need(amount, id) * param(row, 0) + param(row, 1) }],
    });
}

function spawnMimi(data: PlayerData, servant: ServantData): Step {
  const owner = data.id;
  return { kind: 'compute', run(view) {
    const unit = entity(view, owner);
    if (!unit || !isLiving(unit) || mimi(view, owner, servant)) return [];
    const talent = skill(data, 'talent');
    const nextGeneration = counter(view, owner, generationKey) + 1;
    const id = `${owner}:${servant.id}:${nextGeneration}`;
    const ownerPosition = formationPosition(unit.definition);
    const right = formationOccupants(view.entities, 'ally').find(({ definition }) => formationPosition(definition) > ownerPosition);
    const position = right ? (ownerPosition + formationPosition(right.definition)) / 2 : ownerPosition + 1;
    const ratio = param(talent, 1);
    const fixedHp = param(talent, 3);
    const speed = param(talent, 0);
    const inherited = unit.definition.stats;
    const hp = inherited.hp;
    const hpSeed = hp?.mode === 'split' && hp.white !== undefined ? {
      ...hp, white: hp.white * ratio + fixedHp, convertible: hp.convertible * ratio + fixedHp,
      sources: hp.sources?.map(source => source.bucket === 'ratio' ? source : { ...source, value: source.value * ratio }) ?? [],
    } : { mode: 'split' as const, white: unit.maxHp * ratio + fixedHp, convertible: unit.maxHp * ratio + fixedHp, converted: 0 };
    const initial = param(mimiSkill(servant, 1800705), 0) + (nextGeneration === 1 ? trace(data, traceId(data, 101), 1) : 0);
    return [{ kind: 'batch', effects: [
      { kind: 'counter', entity: owner, key: generationKey, amount: nextGeneration, set: true },
      { kind: 'counter', entity: owner, key: remainder, amount: 0, set: true },
      { kind: 'spawn', entity: { id, name: '迷迷', profile: servant.id, level: unit.definition.level, slot: 5,
        position, team: 'ally', element: data.element, summoner: owner, summonGeneration: nextGeneration,
        energyOwner: 'summoner', panelEnergyMax: energyMax(data), occupiesAfterDeath: false,
        stats: { ...inherited, hp: hpSeed, spd: { mode: 'split', white: speed, convertible: speed, converted: 0 } },
      } },
    ] }, { kind: 'compute', run: next => gainCharge(next, id, initial * chargeLimit, owner) }];
  } };
}

function supportPair(view: BattleView, holder: string): string[] {
  const unit = entity(view, holder)?.definition;
  return living(view, 'ally').flatMap(({ definition }) =>
    (definition.id === unit?.summoner || definition.summoner === holder && definition.energyOwner === 'summoner') &&
    !definition.battleEvent ? [definition.id] : []);
}

function echoDamage(data: PlayerData, row: SkillData): NonNullable<Modifier['damageSettled']> {
  const energyTrace = traceId(data, 103);
  return (detail, view) => {
    if (detail.kind === 'regular' && detail.trueDamage || detail.sourceTeam !== 'ally' ||
        entity(view, detail.target)?.definition.team !== 'enemy') return [];
    const amount = detail.creditedDamage ?? detail.result.damage;
    if (!(amount > 0)) return [];
    const cap = actualEnergyMax(view, detail.actor);
    const increment = activeTrace(data, energyTrace) ? Math.min(trace(data, energyTrace, 3),
      Math.floor(Math.max(0, cap - trace(data, energyTrace, 0)) / trace(data, energyTrace, 1)) * trace(data, energyTrace, 2)) : 0;
    const ratio = param(row, 0) + increment + (data.eidolon >= 4 && cap === 0 ? rankParam(data, 4, 1) : 0);
    return [{ kind: 'attack', attack: { actor: detail.actor, element: detail.element ?? data.element,
      label: '迷迷的声援', category: 'extra', trueDamage: true, damageKind: 'additional', allowDepletedTarget: true,
      hits: [{ targets: [detail.target], flat: amount * ratio, crit: false }],
    } }];
  };
}

function supportStatus(view: BattleView, data: PlayerData, row: SkillData, source: string, holder: string, parent?: string): Effect {
  const crit = data.eidolon >= 1 ? rankParam(data, 1, 0) : 0;
  const effect = buff(view, source, parent ? sharedSupport : support, '迷迷的声援', holder,
    crit ? [{ stat: 'crit_rate', amount: crit }] : [], {
      ...(parent ? { parent } : { lifetime: duration(view, holder, param(row, 1)) }),
      stacking: { policy: 'replace', group: support }, inspection: { kind: 'buff', recipients: [holder] },
    });
  return { ...effect, modifier: { ...effect.modifier, damageSettled: echoDamage(data, row),
    ...(!parent && data.eidolon >= 1 ? { onRemove: (_event, next) => {
      const other = next.modifiers.find(m => m.key === support && supportPair(next, m.holder).includes(holder));
      return other ? supportCopy(next, data, row, other.source, holder, other.id) : [];
    } } : {}),
  } };
}

function directSupport(view: BattleView, data: PlayerData, row: SkillData, source: string, holder: string): Effect[] {
  const parent = modifierId(view, source, support, holder);
  return [supportStatus(view, data, row, source, holder),
    ...(data.eidolon >= 1 ? supportPair(view, holder).flatMap(id => supportCopy(view, data, row, source, id, parent)) : [])];
}

function supportCopy(view: BattleView, data: PlayerData, row: SkillData, source: string, holder: string, parent: string): Effect[] {
  if (view.modifiers.some(m => m.holder === holder && m.key === support)) return [];
  return [supportStatus(view, data, row, source, holder, parent)];
}

function replenishFromServant(view: BattleView, data: PlayerData, servant: ServantData, actor: string): Effect[] {
  const unit = entity(view, actor)?.definition;
  if (data.eidolon < 2 || unit?.team !== 'ally' || !unit.summoner || unit.battleEvent || unit.profile === servant.id ||
      counter(view, data.id, rankAllowance) >= rankParam(data, 2, 1)) return [];
  return [...energyGain(view, { origin: 'talent', affected: data.id, amount: rankParam(data, 2, 0), scaling: 'base', source: actor }),
    { kind: 'counter', entity: data.id, key: rankAllowance, amount: 1 }];
}

function castSupport(data: PlayerData, row: SkillData, actor: string, target: string): Step[] {
  return [{ kind: 'counter', entity: actor, key: charge, amount: 0, set: true, resource: { source: actor } },
    ...(target === actor ? [] : [{ kind: 'advanceBatch' as const, targets: [{ entity: target, ratio: param(row, 2) }] }]),
    { kind: 'compute', run: view => directSupport(view, data, row, actor, target) }, ...grantEnergy(actor, row, actor)];
}

function ordinaryMimiAttack(data: PlayerData, row: SkillData, actor: string): Step[] {
  const label = row.name ?? String(row.id);
  const bounces = param(row, 1);
  const energy = (row.energy ?? 0) / (bounces + 1);
  const settleEnergy = (view: BattleView) => energyGain(view, { origin: 'skill', affected: actor, amount: energy, scaling: 'base', source: actor });
  return [{ kind: 'compute', run: view => gainCharge(view, actor, trace(data, traceId(data, 102), 0) * chargeLimit, actor) },
    { kind: 'compute', run(view) {
      const targets = options(view, 'enemy').map(({ id }) => id);
      return [{ kind: 'attack', attack: { actor, label, element: data.element, category: 'basic',
        presentation: { pattern: 'bounce' }, hits: [
          ...Array.from({ length: bounces }, (_, i): Hit => ({ targets: [], scaling: { stat: 'atk', ratio: param(row, 0) },
            toughness: row.toughness?.[0] ?? 0, randomTarget: { label: `${label}·弹射 ${i + 1}`, options: next => options(next, 'enemy') } })),
          // The final attack event grants the last portion of skill energy once.
          { targets, scaling: { stat: 'atk', ratio: param(row, 2) }, toughness: row.toughness?.[1] ?? 0,
            presentation: { pattern: 'aoe' } },
        ],
      } }, { kind: 'compute', run: settleEnergy }];
    } }];
}

function servantProfile(data: PlayerData, servant: ServantData): EntityProfile {
  const move = mimiSkill(servant, 1800701);
  const aid = mimiSkill(servant, 1800707);
  return { id: servant.id, autoSelectSkill: true, skills: [
    { id: 'servant-basic', name: move.name ?? '坏人！麻烦！', category: 'basic', gameplayType: 'servant',
      legal: (view, actor) => counter(view, actor, charge) < chargeLimit,
      plan: (_view, actor) => ordinaryMimiAttack(data, move, actor) },
    { id: 'servant-skill', name: aid.name ?? '我会！帮你！', category: 'skill', gameplayType: 'servant',
      legal: (view, actor) => counter(view, actor, charge) >= chargeLimit,
      targets: view => options(view, 'ally'), plan: (_view, actor, target) => target ? castSupport(data, aid, actor, target) : [] },
  ],
  afterDamage(detail, attack, view, owner) {
    const bounces = param(move, 1);
    if (detail.kind !== 'regular' || attack.actor !== owner || attack.category !== 'basic' ||
        !attack.hits[detail.hit - 1]?.randomTarget) return [];
    return energyGain(view, { origin: 'skill', affected: owner, amount: (move.energy ?? 0) / (bounces + 1),
      scaling: 'base', source: owner });
  },
  inspection: (owner, subject, view) => owner === subject ? { resources: [
    { id: charge, name: '迷迷充能', holder: subject, value: counter(view, subject, charge), max: chargeLimit },
  ] } : {},
  };
}

function trailblazerProfile(data: PlayerData, servant: ServantData): EntityProfile {
  const owner = data.id;
  const talent = skill(data, 'talent');
  const row = skill(data, 'skill');
  const ultimate = skill(data, 'ultimate');
  const enhancedBasic = skill(data, 'enhancedBasic');
  const enhancedSkill = skill(data, 'enhancedSkill');
  const aid = mimiSkill(servant, 1800707);
  const special = traceId(data, 501);
  const hasEnhancedBasic = (view: BattleView) => !!mimi(view, owner, servant) && counter(view, owner, epic) > 0;
  const listeners: Listener[] = [{ kind: 'energyChanged', run(event, view) {
    if (!(event.amount && event.amount > 0) || !event.target || entity(view, event.target)?.definition.team !== 'ally') return [];
    const spirit = mimi(view, owner, servant);
    if (!spirit || !findModifier(view, spirit.definition.id, critAura, spirit.definition.id)) return [];
    const total = counter(view, owner, remainder) + event.amount;
    const perCharge = param(talent, 2);
    const gained = Math.floor((total + 0.0001) / perCharge);
    return [{ kind: 'counter', entity: owner, key: remainder, set: true, amount: Math.max(0, total - gained * perCharge) },
      ...gainCharge(view, spirit.definition.id, gained, event.target)];
  } }, { kind: 'entitySpawned', run(event, view) {
    const target = event.target;
    const spirit = mimi(view, owner, servant);
    if (!target || !spirit || entity(view, target)?.definition.team !== 'ally') return [];
    const id = spirit.definition.id;
    const effects: Effect[] = target === id
      ? [aura(view, id, id, mimiSkill(servant, 1800703)), ...living(view, 'ally').filter(other => other.definition.id !== id)
        .map(({ definition }) => aura(view, id, definition.id, mimiSkill(servant, 1800703)))]
      : [aura(view, id, target, mimiSkill(servant, 1800703))];
    if (data.eidolon >= 1) {
      const from = view.modifiers.find(m => m.key === support && supportPair(view, m.holder).includes(target));
      if (from) effects.push(...supportCopy(view, data, aid, from.source, target, from.id));
    }
    return effects;
  } }, ...(['entityDied', 'entityDeparted'] as const).map(kind => ({ kind, run: (event, view) => {
    const departed = event.target && entity(view, event.target);
    return departed && departed.definition.summoner === owner && departed.definition.profile === servant.id
      ? [{ kind: 'advanceBatch', targets: [{ entity: owner, ratio: param(mimiSkill(servant, 1800706), 0) }] } as const] : [];
  } } satisfies Listener)), { kind: 'insertAbilityStarted', run(event, view) {
    return event.actor ? replenishFromServant(view, data, servant, event.actor) : [];
  } }];

  return { id: owner, listeners: () => listeners,
    skills: [
      { ...basic(data), legal: view => !hasEnhancedBasic(view) },
      { id: 'enhancedBasic', name: enhancedBasic.name ?? '明天，一同写下！', category: 'basic', legal: hasEnhancedBasic,
        plan(view, actor) {
          const spirit = mimi(view, owner, servant);
          if (!spirit) return [];
          const id = spirit.definition.id;
          const toughness = (enhancedBasic.toughness?.[1] ?? 0) / 2;
          const targets = options(view, 'enemy').map(({ id }) => id);
          const label = enhancedBasic.name ?? '明天，一同写下！';
          return [{ kind: 'counter', entity: actor, key: epic, amount: -1, min: 0, resource: { source: actor } },
            ...cleanDebuffs(view, id, 'control', Infinity), { kind: 'jointAttack', label, attacks: [
              { actor, label, element: data.element, category: 'basic', presentation: { pattern: 'aoe' },
                hits: [{ targets, toughness, scaling: { stat: 'atk', ratio: param(enhancedBasic, 0) } }] },
              { actor: id, label, element: data.element, category: 'basic', presentation: { pattern: 'aoe' },
                hits: [{ targets, toughness, scaling: { stat: 'atk', ratio: param(enhancedBasic, 1) } }] },
            ] }, { kind: 'compute', run: next => gainCharge(next, id, param(enhancedBasic, 2) * chargeLimit, actor) },
            { kind: 'points', actor, amount: 1 }, ...grantEnergy(actor, enhancedBasic, actor)];
        } },
      { id: 'skill', name: row.name ?? '就决定是你了！', category: 'skill',
        legal: view => view.points >= (row.cost ?? 1) && !mimi(view, owner, servant),
        plan: (_view, actor) => [{ kind: 'points', actor, amount: -(row.cost ?? 1) }, spawnMimi(data, servant), ...grantEnergy(actor, row, actor)] },
      { id: 'enhancedSkill', name: row.name ?? '就决定是你了！', category: 'skill',
        legal: view => view.points >= (enhancedSkill.cost ?? 1) && !!mimi(view, owner, servant),
        plan(view, actor) {
          const spirit = mimi(view, owner, servant);
          if (!spirit) return [];
          const id = spirit.definition.id;
          return [{ kind: 'points', actor, amount: -(enhancedSkill.cost ?? 1) },
            { kind: 'heal', source: actor, target: id, amount: spirit.maxHp * param(row, 0), scaling: 'base' },
            { kind: 'compute', run: next => gainCharge(next, id, param(row, 1) * chargeLimit, actor) },
            ...grantEnergy(actor, enhancedSkill, actor)];
        } },
      { id: 'ultimate', name: ultimate.name ?? '一起上吧，迷迷！', category: 'ultimate', energyCost: energyMax(data),
        plan: (_view, actor) => [spawnMimi(data, servant), { kind: 'compute', run(view) {
          const spirit = mimi(view, owner, servant);
          return spirit ? gainCharge(view, spirit.definition.id, param(ultimate, 1) * chargeLimit, actor) : [];
        } }, ...grantEnergy(actor, ultimate, actor), { kind: 'compute', run(view) {
          const spirit = mimi(view, owner, servant);
          if (!spirit) return [];
          const targets = options(view, 'enemy').map(({ id }) => id);
          const label = ultimate.name ?? '一起上吧，迷迷！';
          return [{ kind: 'attack', attack: { actor: spirit.definition.id, label, element: data.element, category: 'ultimate',
            presentation: { pattern: 'aoe' }, hits: [{ targets, toughness: ultimate.toughness?.[1] ?? 0,
              scaling: { stat: 'atk', ratio: param(ultimate, 0) }, ...(data.eidolon >= 6 && rankParam(data, 6, 0) === 1 ? { crit: true } : {}) }],
          } }];
        } }],
      },
    ],
    skillUse: [{ id: 'mimi-charge-on-ally-skill', before(view, use) {
      if (use.copied || use.category === 'technique') return [];
      const spirit = mimi(view, owner, servant);
      const effects = replenishFromServant(view, data, servant, use.actor);
      if (data.eidolon >= 4 && spirit && entity(view, use.actor)?.definition.team === 'ally' && actualEnergyMax(view, use.actor) === 0) {
        effects.push(...gainCharge(view, spirit.definition.id, rankParam(data, 4, 0) * chargeLimit, use.actor));
      }
      return effects;
    }, after(_view, use) {
      return use.actor === owner && use.category === 'ultimate' && activeTrace(data, special)
        ? [{ kind: 'counter', entity: owner, key: epic, amount: 1, max: trace(data, special, 0), resource: { source: owner } }] : [];
    } }],
    onNaturalStart: () => data.eidolon < 2 ? [] : [{ kind: 'counter', entity: owner, key: rankAllowance, amount: 0, set: true }],
    inspection: (id, subject, view) => id === subject && activeTrace(data, special) ? { resources: [
      { id: epic, name: '史诗', holder: subject, value: counter(view, subject, epic), max: trace(data, special, 0) },
    ] } : {},
  };
}

export function remembranceTrailblazerDefinition(avatarId: number): CharacterDefinition {
  return { avatarId, form: 0, maxSupportedEidolon: 6, openingRules: { exclusiveGroup: 'field', fieldAttack: true },
    attack: () => [],
    profiles(data, servant) {
      if (!servant) throw new Error(`缺少忆灵数据 ${data.id}`);
      return [trailblazerProfile(data, servant), servantProfile(data, servant)];
    },
    entryParts(choice, data): readonly OpeningPart[] | undefined {
      if (choice.kind === 'passive') {
        const advance = trace(data, traceId(data, 101), 0);
        return advance > 0 ? [{ phase: 'enter', priority: -80, steps: [{ kind: 'advanceBatch', targets: [{ entity: data.id, ratio: advance }] }] }] : [];
      }
      if (choice.kind !== 'technique') return;
      const row = skill(data, 'technique');
      const targetIds = (view: BattleView) => options(view, 'enemy').map(({ id }) => id);
      return [{ phase: 'enter', priority: -80, steps: [{ kind: 'compute', run: view => [{ kind: 'advanceBatch',
        targets: targetIds(view).map(entity => ({ entity, ratio: -param(row, 1) })) }] }] },
      { phase: 'enter', priority: -60, steps: [{ kind: 'compute', run: view => targetIds(view).length ? [
        attack(data.id, row, 'technique', targetIds(view), { ratio: param(row, 2), aoe: true }),
      ] : [] }] }];
    },
  };
}
