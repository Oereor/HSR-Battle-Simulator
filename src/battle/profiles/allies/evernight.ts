import { nightPoem, poemValues } from './poems.js';
import { formationNeighbors, formationOccupants, formationPosition, isFormationTarget } from '../../formation.js';
import type { PlayerData, ServantData } from '../../scene-types.js';
import type { BattleView, Effect, EntityProfile, EntityState, Listener, Modifier, Step } from '../../types.js';
import { activeTrace, buff, cleanDebuffs, counter, energyMax, entity, findModifier, living, modifierId, options, param, rank, skill, trace } from '../queries.js';
import { attack, basic, grantEnergy } from '../skill-steps.js';
import { highestScoringEnemy } from '../target-scoring.js';

const remembrance = 'memoria';
const charges = 'evernight-darkest-riddle';
const mode = 'evernight-ultimate';
const sharedCrit = 'evernight-crit-aura';
const hpCrit = 'evernight-hp-crit';
const advanceUsed = 'evernight-threshold-advance';
const thresholdGuard = 'evernight-threshold-guard';
const previousTarget = 'evernight-previous-target';
const sacrifice = 'evernight-sacrifice';
const eveyAura = 'evey-damage-aura';
const breakAura = 'evernight-rank-4-aura';
const breakChild = 'evernight-rank-4-break';

function servantSkill(servant: ServantData, skillId: number) {
  const row = servant.skills[String(skillId)];
  if (!row) throw new Error(`Missing Evernight servant skill ${skillId}`);
  return row;
}

function evey(view: BattleView, owner: string): EntityState | undefined {
  return view.entities.find(({ definition, hp, departed }) => definition.summoner === owner && hp > 0 && !departed);
}

function guard(view: BattleView, data: PlayerData, balance: number, completedActor?: string): Effect[] {
  const owner = data.id;
  if (balance < param(skill(data, 'talent'), 5)) return [];
  const cleared = cleanDebuffs(view, owner, 'control', view.modifiers.length);
  const effects: Effect[] = [...cleared];
  if (!findModifier(view, owner, thresholdGuard, owner)) effects.push({ kind: 'modifier', modifier: {
    id: modifierId(view, owner, thresholdGuard, owner), key: thresholdGuard, name: '忆质·控制免疫',
    source: owner, holder: owner, immuneToControl: true, visible: false,
  } });
  const unit = evey(view, owner)?.definition.id;
  if (unit && (view.active !== unit || completedActor === unit) && counter(view, owner, advanceUsed) === 0 && options(view, 'enemy').length) {
    effects.push({ kind: 'counter', entity: owner, key: advanceUsed, amount: 1, set: true },
      { kind: 'advanceBatch', targets: [{ entity: unit, ratio: 1 }] });
  }
  return effects;
}

function gain(view: BattleView, data: PlayerData, base: number): Effect[] {
  const amount = base + (data.eidolon >= 2 ? rank(data, '141302', 0) : 0);
  return [{ kind: 'counter', entity: data.id, key: remembrance, amount, resource: { source: data.id } },
    ...guard(view, data, counter(view, data.id, remembrance) + amount)];
}

function summon(data: PlayerData, servant: ServantData): Step {
  return { kind: 'compute', run: view => {
    const owner = entity(view, data.id);
    if (!owner || owner.hp <= 0 || owner.departed || evey(view, data.id)) return [];
    const talent = skill(data, 'talent');
    const ratio = param(talent, 4);
    const speed = param(talent, 3);
    const stats = owner.definition.stats;
    const hp = stats.hp;
    if (hp?.mode !== 'split' || hp.white === undefined) throw new Error(`Missing Evernight HP seed for ${data.id}`);
    const position = formationPosition(owner.definition);
    const right = formationOccupants(view.entities, 'ally').find(unit => formationPosition(unit.definition) > position);
    const generation = counter(view, data.id, 'evey-generation') + 1;
    const zero = { mode: 'split', convertible: 0, converted: 0 } as const;
    return [{ kind: 'batch', effects: [
      { kind: 'counter', entity: data.id, key: 'evey-generation', amount: 1 },
      { kind: 'spawn', ratio: 0, entity: {
        id: `${data.id}:${servant.id}:${generation}`, profile: servant.id, team: 'ally', name: '长夜', slot: 5,
        position: right ? (position + formationPosition(right.definition)) / 2 : position + 1,
        level: data.level, element: data.element, summoner: data.id, energyOwner: 'summoner', immuneToControl: true, occupiesAfterDeath: false,
        stats: { ...stats, hp: { ...hp, white: hp.white * ratio, convertible: hp.convertible * ratio,
          sources: hp.sources?.map(source => source.bucket === 'ratio' ? source : { ...source, value: source.value * ratio }) ?? [] },
        spd: { ...zero, white: speed, convertible: speed },
        all_dmg: stats.all_dmg ?? zero, crit_rate: stats.crit_rate ?? zero,
        crit_dmg: stats.crit_dmg ?? zero, break_efficiency: stats.break_efficiency ?? zero },
      } },
    ] }];
  } };
}

function ownerPair(view: BattleView, data: PlayerData): readonly string[] {
  const unit = evey(view, data.id);
  return unit ? [data.id, unit.definition.id] : [data.id];
}

function turnDuration(view: BattleView, owner: string, turns: number) {
  return { entity: owner, turns, firstTurn: (entity(view, owner)?.turns ?? 0) + 1, boundary: 'start' } as const;
}

function skillCritChild(view: BattleView, data: PlayerData, holder: string, parent: Modifier): Effect {
  const owner = data.id;
  const key = 'evernight-shared-crit';
  const id = modifierId(view, owner, key, holder);
  const ratio = (parent.values?.ratio ?? 0) + (poemValues(view, owner, nightPoem)?.critDamageRatio ?? 0);
  const bonus = parent.values?.bonus ?? 0;
  return buff(view, owner, key, '白昼悄然离去', holder, bonus ? [{ stat: 'crit_dmg', amount: bonus }] : [], {
    parent: parent.id, live: [{ id: `${id}/converted`, source: { entity: owner, effectId: key, instanceId: id },
      target: { entity: holder, stat: 'crit_dmg' }, stage: 'conversion',
      reads: [{ entity: owner, stat: 'crit_dmg', view: 'convertible' }], evaluate: ([crit = 0]) => crit * ratio }],
  });
}

function skillCrit(view: BattleView, data: PlayerData): Effect[] {
  const owner = data.id;
  const base = skill(data, 'skill');
  const ratio = param(base, 0);
  const team = living(view, 'ally');
  const memory = team.filter(({ definition }) => !definition.summoner && definition.path === 'Memory').length;
  const bonus = memory ? trace(data, '1413103', Math.min(4, memory) - 1) : 0;
  const parent = {
    id: modifierId(view, owner, sharedCrit, owner), key: sharedCrit, name: '白昼悄然离去', holder: owner, source: owner,
    values: { ratio, bonus }, visible: false, lifetime: turnDuration(view, owner, param(base, 1)),
  } as const;
  return [{ kind: 'modifier', modifier: parent }, ...team.filter(({ definition }) => definition.summoner)
    .map(({ definition }) => skillCritChild(view, data, definition.id, parent))];
}

function staticEffects(view: BattleView, data: PlayerData, target: string): Effect[] {
  return [
    ...(data.eidolon >= 2 ? [buff(view, data.id, 'evernight-rank-2-crit', '长夜月·星魂2', target,
      [{ stat: 'crit_dmg', amount: rank(data, '141302', 2) }])] : []),
    ...(activeTrace(data, '1413101') ? [buff(view, data.id, 'evernight-trace-crit', '长夜月·行迹1413101', target,
      [{ stat: 'crit_rate', amount: trace(data, '1413101', 0) }])] : []),
  ];
}

function servantBreak(view: BattleView, data: PlayerData, unit: EntityState, parent: string): Effect[] {
  const { definition } = unit;
  if (definition.team !== 'ally' || !definition.summoner || definition.battleEvent) return [];
  const amount = rank(data, '141304', 0) + (definition.summoner === data.id ? rank(data, '141304', 1) : 0);
  return [buff(view, data.id, breakChild, '长夜月·星魂4', definition.id,
    [{ stat: 'break_efficiency', amount }], { parent })];
}

function initialEffects(view: BattleView, data: PlayerData): Effect[] {
  const effects = staticEffects(view, data, data.id);
  if (data.eidolon < 4) return effects;
  const parent = buff(view, data.id, breakAura, '长夜月·星魂4', data.id, [], { visible: false });
  return [...effects, parent, ...living(view, 'ally').flatMap(unit => servantBreak(view, data, unit, parent.modifier.id))];
}

function servantAura(view: BattleView, data: PlayerData, servant: ServantData, holder: string): Effect[] {
  const passive = servantSkill(servant, 1141303);
  const name = passive.name ?? '孤独，浮游，漆黑';
  const amount = param(passive, 0);
  return [
    buff(view, holder, eveyAura, name, holder, [{ stat: 'all_dmg', amount }]),
    buff(view, holder, eveyAura, name, data.id, [{ stat: 'all_dmg', amount }],
      { parent: modifierId(view, holder, eveyAura, holder) }),
  ];
}

export function evernightPassive(data: PlayerData, servant: ServantData): readonly Step[] {
  return evernightEntryParts(data, servant).flatMap(part => part.steps);
}

export function evernightEntryParts(data: PlayerData, servant: ServantData): readonly import('../../composition.js').OpeningPart[] {
  return [
    { phase: 'initialize', steps: [{ kind: 'compute', run: view => initialEffects(view, data) }] },
    { phase: 'enter', priority: -92, steps: [summon(data, servant), { kind: 'compute', run(view) {
      const spirit = evey(view, data.id);
      return spirit ? [{ kind: 'advanceBatch', targets: [{ entity: spirit.definition.id, ratio: 1 }] }] : [];
    } }] },
    { phase: 'enter', priority: -80, steps: activeTrace(data, '1413102') ? [{ kind: 'compute', run: view => [
      ...gain(view, data, trace(data, '1413102', 2)),
      { kind: 'energy', entity: data.id, amount: trace(data, '1413102', 1) },
    ] }] : [] },
  ];
}

export function evernightTechnique(data: PlayerData): readonly Step[] {
  return [{ kind: 'compute', run: view => [...gain(view, data, param(skill(data, 'technique'), 0)), ...skillCrit(view, data)] }];
}

function hpLoss(target: string, amount: number): Effect {
  return { kind: 'loseHp', source: target, target, amount, floor: 1 };
}

function flash(view: BattleView, data: PlayerData, target: string, sacrificeSpeed: number): Effect {
  return buff(view, data.id, 'evernight-farewell', '与你，再见，无期', target,
    [{ stat: 'spd', amount: sacrificeSpeed, operation: 'whiteRatio' }], { lifetime: turnDuration(view, target, 1) });
}

function reserveTargets(view: BattleView, data: PlayerData, servant: string, row: ReturnType<typeof servantSkill>): Step[] {
  const target = highestScoringEnemy(view, 'rightToLeft', id => {
    const marked = findModifier(view, data.id, previousTarget, id) !== undefined;
    const targetModifiers = view.modifiers.filter(({ holder }) => holder === id);
    const priority = marked ? 1200 : 0; // Player_Specified / PROG_Default.
    if (targetModifiers.some(modifier => modifier.autoTargetPriority === 'lower')) return { priority, score: 0.01 };
    const neighbors = formationNeighbors(view.entities, 'enemy', id).length;
    const neighborScore = [1, 50, 100][neighbors]!;
    const higher = targetModifiers.some(modifier => modifier.autoTargetPriority === 'higher');
    return { priority, score: 100 + neighborScore + (higher ? 16_406_250 : 0) };
  });
  if (!target) return [];
  return [{ kind: 'skillUse', use: { actor: servant, skill: 'servant-skill', gameplayType: 'servant',
    category: 'skill', target, execute: (current: BattleView) => [
      attack(servant, row, 'skill', [target], { stat: 'hp', split: [0.1, 0.1, 0.1, 0.1, 0.1, 0.5],
        ratio: param(row, 0) + param(row, 1) * Math.floor(counter(current, data.id, remembrance) / param(row, 2)) }),
      ...grantEnergy(servant, row, servant),
      { kind: 'compute', run: (next: BattleView) => gain(next, data, param(row, 3)) },
    ] } }];
}

function enhancedAttack(data: PlayerData, servant: ServantData, actor: string, target: string): Step[] {
  const row = servantSkill(servant, 1141307);
  const departure = servantSkill(servant, 1141306);
  return [{ kind: 'skillUse', use: {
    actor, skill: 'servant-skill', gameplayType: 'servant', category: 'skill', target,
    execute(view) {
      const before = counter(view, data.id, remembrance);
      const refund = data.eidolon >= 6 ? Math.floor(before * rank(data, '141306', 0)) + rank(data, '141302', 0) : 0;
      const threshold = findModifier(view, data.id, thresholdGuard, data.id);
      const speed = param(departure, 0) + Math.min(before, param(departure, 2)) * param(departure, 1);
      const boosts = poemValues(view, data.id, nightPoem)?.servantDamage ?? 0;
      const other = options(view, 'enemy').map(({ id }) => id).filter(id => id !== target);
      return [
        ...(refund > 0 ? [{
          kind: 'batch' as const, effects: [
            { kind: 'counter' as const, entity: data.id, key: remembrance, amount: 0, set: true, resource: { source: actor } },
            ...(threshold ? [{ kind: 'removeModifier' as const, id: threshold.id, reason: 'memoriaConsumed' }] : []),
          ],
        }] : []),
        { kind: 'attack', attack: { actor, label: row.name ?? String(row.id), element: 'ice', category: 'skill',
          followUpTarget: target, hits: [
            ...(other.length ? [{ targets: other, scaling: { stat: 'hp' as const, ratio: param(row, 1) * before },
              toughness: row.toughness?.[1] ?? 0, boosts }] : []),
            { targets: [target], scaling: { stat: 'hp', ratio: param(row, 0) * before }, toughness: row.toughness?.[0] ?? 0, boosts },
          ] } },
        ...grantEnergy(actor, row, actor),
        { kind: 'compute', run: next => {
          const current = entity(next, actor);
          const threshold = findModifier(next, data.id, thresholdGuard, data.id);
          return [
            { kind: 'counter', entity: data.id, key: remembrance, amount: refund, set: refund === 0, resource: { source: actor } },
            { kind: 'counter', entity: data.id, key: advanceUsed, amount: 0, set: true },
            { kind: 'counter', entity: data.id, key: charges, amount: -1, min: 0 },
            { kind: 'counter', entity: actor, key: sacrifice, amount: 1, set: true },
            ...(refund > 0 ? guard(next, data, counter(next, data.id, remembrance) + refund) :
              threshold ? [{ kind: 'removeModifier' as const, id: threshold.id, reason: 'memoriaConsumed' }] : []),
            ...(activeTrace(data, '1413101') ? [{ kind: 'points' as const, actor, amount: 1 }] : []),
            flash(next, data, data.id, speed),
            ...(current?.hp ? [{ kind: 'loseHp' as const, source: actor, target: actor, amount: current.hp }] : []),
          ];
        } },
      ];
    },
  } }];
}

function listeners(data: PlayerData, servant: ServantData): readonly Listener[] {
  const owner = data.id;
  return [
    { kind: 'hpChanged',
      oncePerAttack: event => ({ source: owner, effect: remembrance, target: event.target! }),
      run(event, view) {
        if (!event.target || (event.amount ?? 0) >= 0 ||
          event.hp?.kind === 'maxHp' || event.hp?.kind === 'adjustment' || event.hp?.kind === 'summonerDeath' ||
          (event.target !== owner && entity(view, event.target)?.definition.summoner !== owner)) return [];
        const talent = skill(data, 'talent');
        return [...gain(view, data, param(talent, 0)), ...ownerPair(view, data).map(holder =>
          buff(view, owner, hpCrit, '今夜与我同行', holder, [{ stat: 'crit_dmg', amount: param(talent, 1) }],
            { lifetime: turnDuration(view, holder, param(talent, 2)) }))];
      } },
    { kind: 'entitySpawned', run(event, view) {
      if (!event.target) return [];
      const unit = entity(view, event.target);
      if (unit?.definition.team === 'enemy') return guard(view, data, counter(view, owner, remembrance));
      if (!unit?.definition.summoner || unit.definition.battleEvent) return [];
      const parent = findModifier(view, owner, sharedCrit, owner);
      const rankAura = findModifier(view, owner, breakAura, owner);
      return [...(unit.definition.summoner === owner
        ? [...staticEffects(view, data, event.target), ...servantAura(view, data, servant, event.target)] : []),
        ...(rankAura ? servantBreak(view, data, unit, rankAura.id) : []),
        ...(parent ? [skillCritChild(view, data, event.target, parent)] : [])];
    } },
    { kind: 'modifierAdded', run(event, view) {
      const parent = findModifier(view, owner, sharedCrit, owner);
      return parent && event.modifier?.key === nightPoem && event.target === owner
        ? living(view, 'ally').filter(({ definition }) => definition.summoner)
          .map(({ definition }) => skillCritChild(view, data, definition.id, parent)) : [];
    } },
    { kind: 'actionCompleted', run: (event, view) => guard(view, data, counter(view, owner, remembrance), event.actor) },
    { kind: 'entityDied', run(event, view) {
      const unit = event.target ? entity(view, event.target) : undefined;
      return unit?.definition.summoner === owner && !counter(view, event.target!, sacrifice)
        ? [flash(view, data, owner, param(servantSkill(servant, 1141306), 0))] : [];
    } },
    { kind: 'turnStarted', run(event, view) {
      const active = findModifier(view, owner, mode, owner);
      return event.actor === owner && active && counter(view, owner, charges) === 0
        ? [{ kind: 'removeModifier', id: active.id, reason: 'outOfCharges' }] : [];
    } },
  ];
}

function servantDamageRatio(data: PlayerData, view: BattleView, actor: string) {
  const source = entity(view, actor)?.definition;
  if (data.eidolon < 1 || source?.team !== 'ally' || !source.summoner || source.battleEvent) return {};
  const count = Math.min(4, Math.max(1, options(view, 'enemy').length));
  return { original: [rank(data, '141301', 4 - count)] };
}

export function evernightProfiles(data: PlayerData, servant: ServantData): readonly EntityProfile[] {
  const owner = data.id;
  const standard = skill(data, 'skill');
  const ultimate = skill(data, 'ultimate');
  const normal = servantSkill(servant, 1141301);
  const enhanced = servantSkill(servant, 1141307);
  const enemyVulnerability = (view: BattleView, target: string) =>
    findModifier(view, owner, mode, owner) &&
      entity(view, target)?.definition.team === 'enemy' ? param(ultimate, 3) : 0;
  const canBlast = (view: BattleView) => counter(view, owner, remembrance) >= param(enhanced, 2) &&
    !view.modifiers.some(modifier => modifier.holder === owner && modifier.blocksAction);
  const penetration = (actor: EntityState['definition'] | undefined) =>
    data.eidolon >= 6 && actor?.team === 'ally' && !actor.battleEvent ? { penetration: rank(data, '141306', 1) } : {};
  return [{
    id: owner,
    skills: [
      basic(data, undefined, 'hp'),
      { id: 'skill', name: standard.name ?? '白昼悄然离去', category: 'skill', plan: (view) => {
        const existing = evey(view, owner);
        return [{ kind: 'compute', run: current => {
          const self = entity(current, owner);
          return self ? [hpLoss(owner, self.hp * param(standard, 5))] : [];
        } }, summon(data, servant),
        { kind: 'compute', run: next => gain(next, data, param(standard, 2)) },
        { kind: 'compute', run: next => findModifier(next, owner, mode, owner)
          ? gain(next, data, param(standard, 4)) : [] },
        { kind: 'compute', run: next => {
          return [...(existing ? [{ kind: 'heal' as const, source: owner, target: existing.definition.id,
            amount: (entity(next, existing.definition.id)?.maxHp ?? existing.maxHp) * param(standard, 3) }] : []),
          ...skillCrit(next, data)];
        } }, ...grantEnergy(owner, standard)];
      } },
      { id: 'ultimate', name: ultimate.name ?? '晚安，全世界无眠', category: 'ultimate', energyCost: energyMax(data), plan: () => [
        summon(data, servant),
        { kind: 'compute', run: view => [
          { kind: 'modifier', modifier: { id: modifierId(view, owner, mode, owner), key: mode, name: '至暗之谜',
            holder: owner, source: owner, immuneToControl: true } },
          ...cleanDebuffs(view, owner, 'control', view.modifiers.length),
          { kind: 'counter', entity: owner, key: charges, amount: param(ultimate, 1) +
            (data.eidolon >= 2 ? rank(data, '141302', 1) : 0) },
        ] },
        { kind: 'compute', run: view => {
          const unit = evey(view, owner);
          return unit ? [...grantEnergy(owner, ultimate),
            attack(unit.definition.id, ultimate, 'ultimate', options(view, 'enemy').map(({ id }) => id), { stat: 'hp', aoe: true })] : [];
        } },
      ] },
    ],
    listeners: () => listeners(data, servant),
    skillUse: [{ id: 'evernight-point-b1', before(view, use) {
      if (!activeTrace(data, '1413101') || !ownerPair(view, data).includes(use.actor)) return [];
      const source = entity(view, use.actor);
      if (!source) return [];
      return [hpLoss(use.actor, source.hp * trace(data, '1413101', 1)),
        { kind: 'compute', run: next => ownerPair(next, data).map(holder =>
          buff(next, owner, 'evernight-trace-hp-crit', '长夜月·行迹1413101', holder,
            [{ stat: 'crit_dmg', amount: trace(data, '1413101', 2) }],
            { lifetime: turnDuration(next, holder, trace(data, '1413101', 3)) })) }];
    } }, { id: 'evernight-point-b2', before(view, use) {
      const actor = entity(view, use.actor)?.definition;
      if (!activeTrace(data, '1413102') || (use.actor !== owner && !(actor?.team === 'ally' && actor.summoner && !actor.battleEvent))) return [];
      return [...gain(view, data, trace(data, '1413102', 0)),
        { kind: 'energy', entity: owner, ...(use.actor === owner ? {} : { source: use.actor }), amount: trace(data, '1413102', 3) }];
    } }, { id: previousTarget, before(view, use) {
      if (use.actor !== owner || use.skill !== 'basic' || !use.target) return [];
      const prior = view.modifiers.find(({ key, source }) => key === previousTarget && source === owner);
      if (prior?.holder === use.target) return [];
      const target = entity(view, use.target);
      return [...(prior ? [{ kind: 'removeModifier' as const, id: prior.id, reason: 'lastTargetChanged' }] : []),
        ...(target && isFormationTarget(target)
          ? [buff(view, owner, previousTarget, '长夜月·上次目标', use.target, [], { visible: false })] : [])];
    } }, { id: 'evernight-cyrene-poem', after(view, use) {
      const amount = poemValues(view, owner, nightPoem)?.memoria;
      return amount && use.actor === owner && (use.category === 'skill' || use.category === 'ultimate') ? gain(view, data, amount) : [];
    } }],
    hit({ attack: hit, target }, view) {
      const actor = entity(view, hit.actor)?.definition;
      const own = hit.actor === owner || actor?.summoner === owner;
      const dark = findModifier(view, owner, mode, owner) !== undefined;
      return { boosts: own && dark ? param(ultimate, 2) : 0,
        vulnerabilities: enemyVulnerability(view, target),
        ...servantDamageRatio(data, view, hit.actor),
        ...penetration(actor),
      };
    },
    breakDamage: ({ actor, target, kind }, view) => ({ vulnerabilities: enemyVulnerability(view, target),
      ...(kind === 'direct' ? servantDamageRatio(data, view, actor) : {}),
      ...penetration(entity(view, actor)?.definition) }),
    inspection: (source, subject, view) => {
      if (source === subject) return { resources: [
        { id: remembrance, name: '忆质', holder: owner, value: counter(view, owner, remembrance) },
        ...(findModifier(view, owner, mode, owner) ? [{ id: charges, name: '至暗之谜充能', holder: owner, value: counter(view, owner, charges) }] : []),
      ] };
      const aura = findModifier(view, owner, mode, owner);
      return aura && entity(view, subject)?.definition.team === 'enemy' ? { effects: [{
        id: `${aura.id}/${subject}`, name: '至暗之谜·易伤', kind: 'debuff', source: owner, holder: subject, recipients: [subject],
        values: [{ label: '易伤', value: param(ultimate, 3), format: 'percent' }], parent: aura.id,
      }] } : {};
    },
  }, {
    id: servant.id, autoSelectSkill: true,
    skills: [
      { id: 'servant-normal', name: normal.name ?? '追忆，蹁跹，如雨', category: 'basic', managesUses: true,
        legal: view => !canBlast(view), plan: (view, actor) => reserveTargets(view, data, actor, normal) },
      { id: 'servant-skill', name: enhanced.name ?? '迷梦，流失，如露', category: 'skill', managesUses: true,
        legal: canBlast, targets: view => options(view, 'enemy'),
        plan: (_view, actor, target) => target ? enhancedAttack(data, servant, actor, target) : [] },
    ],
  }];
}
