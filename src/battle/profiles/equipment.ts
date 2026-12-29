import { UnsupportedEquipmentError } from '../equipment-error.js';
import { elationCones, elationSets } from './elation-equipment.js';
import { energyGain } from '../energy.js';
import { hasWeakness } from '../toughness.js';
import { breakCones, breakSets } from './break-equipment.js';
import { phaseSixCones } from './phase-six-equipment.js';
import { phaseSixFourCones } from './phase-six-four-equipment.js';
import { isFormationTarget } from '../formation.js';
import type { LightConeData, PlayerData } from '../scene-types.js';
import type { BattleView, Effect, Fact, ProfileBehavior, SkillUse, Step } from '../types.js';
import { buff, counter, duration, entity, findModifier, living, modifierId, need } from './queries.js';

export interface EquipmentBehavior extends ProfileBehavior {
  readonly id: string;
  readonly opening?: readonly Step[];
}

type ConeFactory = (owner: string, cone: LightConeData) => EquipmentBehavior;
type SetFactory = (owner: string, params: readonly number[]) => EquipmentBehavior;

const conePaths: Readonly<Record<number, string>> = {
  21018: 'Shaman', 21046: 'Shaman', 23040: 'Memory', 23042: 'Memory',
  23046: 'Rogue', 23049: 'Memory', 24005: 'Memory',
};

export function coneIsEligible(data: PlayerData): boolean {
  if (!data.lightCone) return false;
  const path = data.lightCone.path ?? conePaths[data.lightCone.id];
  if (!path) throw new Error(`缺少光锥命途 ${data.lightCone.id}／${data.id}`);
  return path === data.path;
}

function params(values: readonly number[], id: string) {
  return (index: number) => need(values[index], `${id}/${index}`);
}

function idealHell(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/23046';
  const read = params(cone.params, id);
  const atk = (view: BattleView, phase: 'opening' | 'skill', amount: number, stacks?: number) =>
    buff(view, owner, `ideal-${phase}`, `理想燃烧的地狱·${phase === 'opening' ? '入场' : '战技'}`, owner,
      [{ stat: 'atk', amount, operation: 'whiteRatio' }], stacks === undefined ? {} : { stacks });
  return {
    id,
    opening: [{ kind: 'compute', run: view => view.pointLimit >= read(1) ? [atk(view, 'opening', read(2))] : [] }],
    skillUse: [{ id, after: (view, use) => {
      if (use.actor !== owner || use.category !== 'skill') return [];
      const stacks = Math.min((findModifier(view, owner, 'ideal-skill', owner)?.stacks ?? 0) + 1, read(4));
      return [atk(view, 'skill', stacks * read(3), stacks)];
    } }],
  };
}

function dance(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/21018';
  const read = params(cone.params, id);
  return { id, skillUse: [{ id, after: (view, use) => use.actor === owner && use.category === 'ultimate'
    ? [{ kind: 'advanceBatch', targets: living(view, 'ally').filter(ally => ally.definition.natural !== false)
      .map(({ definition }) => ({ entity: definition.id, ratio: read(0) })) }]
    : [] }] };
}

function bloom(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/21046';
  const read = params(cone.params, id);
  return { id, opening: [{ kind: 'compute', run: view => {
    const allies = living(view, 'ally').filter(({ definition }) => !definition.summoner);
    return allies.filter(({ definition }) => definition.path &&
      allies.filter(ally => ally.definition.path === definition.path).length > 1)
      .map(({ definition }) => buff(view, owner, 'bloom', '芳华待灼', definition.id,
        [{ stat: 'crit_dmg', amount: read(1) }]));
  } }] };
}

function healingCone(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/23042';
  const read = params(cone.params, id);
  const servantUses = (view: BattleView, use: SkillUse) =>
    use.gameplayType === 'servant' && entity(view, use.actor)?.definition.summoner === owner;
  return { id, skillUse: [{
    id,
    before(view, use) {
      if (servantUses(view, use)) {
        return living(view, 'enemy').map(target => buff(view, owner, 'cone-vulnerability', '愿虹光永驻天空',
          target.definition.id, [], {
            stacking: { policy: 'replace', group: 'MEquip_23042_AllDamageTypeTakenRatio', variant: String(cone.rank) },
            lifetime: duration(view, target.definition.id, read(4)),
            damageTaken: { vulnerabilities: read(3) },
            inspection: { kind: 'debuff', recipients: [target.definition.id] },
          }));
      }
      if (use.actor !== owner || !['basic', 'skill', 'ultimate'].includes(use.category)) return [];
      let consumed = 0;
      const effects: Effect[] = living(view, 'ally').filter(isFormationTarget).map(member => {
        const amount = Math.max(0, Math.min(member.hp - 1, member.hp * read(1)));
        consumed += amount;
        return { kind: 'loseHp', source: owner, target: member.definition.id, amount, floor: 1 };
      });
      effects.push({ kind: 'counter', entity: owner, key: 'cone-hp', amount: consumed });
      return [{ kind: 'batch', effects }];
    },
  }], afterAttack(view, attack, targets, _owner, settlement) {
    const source = entity(view, attack.actor)?.definition;
    if (source?.summoner !== owner || targets.length === 0) return [];
    const eligible = targets.filter(id => {
      const target = entity(view, id);
      return target && !target.departed && (target.hp > 0 || settlement.pendingDefeats.includes(id));
    });
    const lost = counter(view, owner, 'cone-hp');
    if (lost <= 0) return [];
    if (!eligible.length) return [];
    const element = coneHitElement(view, attack.actor);
    return [
      { kind: 'attack', attack: { actor: attack.actor, label: '愿虹光永驻天空·附加伤害', category: 'extra',
        element, damageKind: 'additional', allowDepletedTarget: true, hits: [{ targets: eligible, flat: lost * read(5) }] } },
      { kind: 'counter', entity: owner, key: 'cone-hp', amount: 0, set: true },
    ];
  } };
}

function coneHitElement(view: BattleView, actor: string) {
  const element = entity(view, actor)?.definition.element;
  if (!element) throw new Error(`忆灵附加伤害缺少属性 ${actor}`);
  return element;
}

function genius(owner: string, values: readonly number[]): EquipmentBehavior {
  const id = 'set/108/4';
  const read = params(values, id);
  const ignore = (view: BattleView, target: string) =>
    read(0) + (hasWeakness(view, target, 'quantum') ? read(1) : 0);
  return {
    id,
    hit: ({ attack, target }, view) => attack.actor === owner ? { defenseIgnore: ignore(view, target) } : {},
    breakDamage: ({ actor, target, kind }, view) => actor === owner && kind === 'direct'
      ? { defenseIgnore: ignore(view, target) } : {},
  };
}

function arena(owner: string, values: readonly number[]): EquipmentBehavior {
  const id = 'set/309/2';
  const read = params(values, id);
  return { id, hit: ({ attack }, view) => attack.actor === owner && ['basic', 'skill'].includes(attack.damageCategory ?? attack.category) &&
    view.stat(owner, 'crit_rate') >= read(1) ? { boosts: read(2) } : {} };
}

function priestEffect(owner: string, values: readonly number[], view: BattleView, target: string): Effect {
  const read = params(values, 'set/121/4');
  const stacks = Math.min((findModifier(view, owner, 'priest', target)?.stacks ?? 0) + 1, read(2));
  return buff(view, owner, 'priest', '重循苦旅的司铎', target, [{ stat: 'crit_dmg', amount: stacks * read(0) }],
    { stacks, lifetime: duration(view, target, read(1)) });
}

function priest(owner: string, values: readonly number[]): EquipmentBehavior {
  const id = 'set/121/4';
  return { id, skillUse: [{ id, before: (view, use) => use.actor === owner && use.target &&
    (use.category === 'skill' || use.category === 'ultimate') && entity(view, use.target)?.definition.team === 'ally'
    ? [priestEffect(owner, values, view, use.target)] : [] }] };
}

function vonwacq(owner: string, values: readonly number[]): EquipmentBehavior {
  const id = 'set/308/2';
  const read = params(values, id);
  return { id, opening: [{ kind: 'compute', run: view => view.stat(owner, 'spd') >= read(1)
    ? [{ kind: 'advanceBatch', targets: [{ entity: owner, ratio: read(2) }] }] : [] }] };
}

function lushaka(owner: string, values: readonly number[]): EquipmentBehavior {
  const id = 'set/317/2';
  const read = params(values, id);
  return { id, opening: [{ kind: 'compute', run: view => {
    const first = living(view, 'ally').find(({ definition }) => !definition.summoner && definition.slot === 1);
    return first && first.definition.id !== owner ? [buff(view, owner, 'lushaka', '沉陆海域露莎卡', first.definition.id,
      [{ stat: 'atk', amount: read(1), operation: 'whiteRatio' }])] : [];
  } }] };
}

function giantTree(owner: string, values: readonly number[]): EquipmentBehavior {
  const id = 'set/320/2';
  const read = params(values, id);
  const contribution = (view: BattleView, target: string): Effect => {
    const key = 'giant-tree';
    const instance = modifierId(view, owner, key, target);
    return buff(view, owner, key, '渊思寂虑的巨树', target, [], { visible: false, live: [{
      id: `${instance}/0`, source: { instanceId: instance, effectId: key, entity: owner },
      target: { entity: target, stat: 'heal_rate' }, stage: 'afterConversion',
      reads: [{ entity: owner, stat: 'spd', view: 'effective' }],
      evaluate: ([speed = 0]) => speed >= read(2) ? read(4) : speed >= read(1) ? read(3) : 0,
    }] });
  };
  return {
    id, opening: [{ kind: 'compute', run: view => [contribution(view, owner)] }],
    listeners: () => [{ kind: 'entitySpawned', run: (event, view) => event.target &&
      !entity(view, event.target)?.definition.battleEvent && entity(view, event.target)?.definition.summoner === owner ? [contribution(view, event.target)] : [] }],
  };
}

function warrior(owner: string, values: readonly number[]): EquipmentBehavior {
  const id = 'set/125/4';
  const read = params(values, id);
  const cover = (view: BattleView, target: string, parent: string) =>
    buff(view, owner, 'rainfall-crit', '烈阳惊雷的女武神', target, [{ stat: 'crit_dmg', amount: read(1) }], { parent });
  return { id, listeners: () => [{
    kind: 'healed', run(event, view) {
      const actor = event.actor ? entity(view, event.actor) : undefined;
      if (actor?.definition.id !== owner && actor?.definition.summoner !== owner) return [];
      const target = event.target ? entity(view, event.target) : undefined;
      if (!target || target.definition.id === owner || target.definition.summoner === owner) return [];
      const turn = (entity(view, owner)?.turns ?? 0) + 1;
      if (counter(view, owner, 'rainfall-turn') === turn) return [];
      const parent = modifierId(view, owner, 'rainfall', owner);
      return [
        { kind: 'counter', entity: owner, key: 'rainfall-turn', amount: turn, set: true },
        buff(view, owner, 'rainfall', '甘霖', owner, [{ stat: 'spd', amount: read(0), operation: 'whiteRatio' }],
          { lifetime: duration(view, owner, read(2)) }),
        ...living(view, 'ally').map(member => cover(view, member.definition.id, parent)),
      ];
    },
  }, {
    kind: 'entitySpawned', run(event, view) {
      const parent = findModifier(view, owner, 'rainfall', owner);
      return parent && event.target && !entity(view, event.target)?.definition.battleEvent && entity(view, event.target)?.definition.team === 'ally'
        ? [cover(view, event.target, parent.id)] : [];
    },
  }] };
}

function farewell(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/23040';
  const read = params(cone.params, id);
  const flower = 'netherbloom';
  const cooldown = id + '/flower-cd';
  const covered = (view: BattleView, id: string | undefined) => id !== undefined &&
    (id === owner || entity(view, id)?.definition.summoner === owner);
  const defenseIgnore = (view: BattleView, actor: string) =>
    covered(view, actor) && findModifier(view, owner, flower, owner) ? { defenseIgnore: read(1) } : {};
  return {
    id,
    listeners: () => [{
      kind: 'turnStarted', run: (event, view) => covered(view, event.actor) && counter(view, owner, cooldown)
        ? [{ kind: 'clearCounter', entity: owner, key: cooldown }] : [],
    }, {
      kind: 'hpChanged', run(event, view) {
        // Ability23040 independently checks the turn owner and the unit losing HP.
        if ((event.amount ?? 0) >= 0 || event.hp?.kind === 'maxHp' || !covered(view, event.target) ||
            !covered(view, event.context?.turnActor ?? event.context?.naturalActor ?? view.active) || counter(view, owner, cooldown)) return [];
        return [buff(view, owner, flower, '冥花', owner, [], { lifetime: duration(view, owner, read(2)) }),
          { kind: 'counter', entity: owner, key: cooldown, amount: 1, set: true }];
      },
    }, {
      kind: 'skillStarted', run: event => event.actor === owner && event.category === 'ultimate'
        ? [{ kind: 'counter', entity: owner, key: `${id}/advanced`, amount: 0, set: true }] : [],
    }, ...(['entityDied', 'entityDeparted'] as const).map(kind => ({
      kind, run(event: Fact, view: BattleView): Effect[] {
        if (!event.target || event.target === owner || !covered(view, event.target) || counter(view, owner, `${id}/advanced`)) return [];
        return [
          { kind: 'counter', entity: owner, key: `${id}/advanced`, amount: 1, set: true },
          { kind: 'advanceBatch', targets: [{ entity: owner, ratio: read(3) }] },
        ];
      },
    }))],
    hit: ({ attack }, view) => defenseIgnore(view, attack.actor),
    breakDamage: ({ actor, kind }, view) => kind === 'direct' ? defenseIgnore(view, actor) : {},
  };
}

function night(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/23049';
  const read = params(cone.params, id);
  const key = 'nightfall';
  const firstNight = (view: BattleView) => view.entities.find(member => member.hp > 0 &&
    findModifier(view, member.definition.id, key, member.definition.id))?.definition.id;
  const damage = [{ stat: 'all_dmg', amount: read(2) }] as const;
  const cover = (view: BattleView, spirit: string, parent: string) =>
    buff(view, owner, 'nightfall-servant', '未眠', spirit, damage, { parent });
  const restoreEnergy = (event: Fact, view: BattleView): Effect[] => {
    if (!event.target || entity(view, event.target)?.definition.summoner !== owner ||
        !findModifier(view, owner, key, owner)) return [];
    // Ability23049 keeps the allied servants' DEF ignore when the user's servant leaves.
    return [{ kind: 'energy', entity: owner, source: event.target, amount: read(3) }];
  };
  const defenseIgnore = (view: BattleView, actor: string) => {
    const source = entity(view, actor)?.definition;
    if (source?.team !== 'ally' || !source.summoner || source.battleEvent || firstNight(view) !== owner) return {};
    // Equip36.json:274–309 applies Replace to Sub3. Different strengths have no verified priority.
    for (const member of living(view, 'ally')) {
      const id = member.definition.id;
      const rank = findModifier(view, id, key, id)?.values?.rank;
      if (rank !== undefined && rank !== cone.rank) {
        throw new UnsupportedEquipmentError(owner, actor, 'MEquip_23049_Sub3', String(rank), String(cone.rank));
      }
    }
    return { defenseIgnore: read(1) };
  };
  return {
    id,
    listeners: () => [
      { kind: 'entityDied', run: restoreEnergy },
      { kind: 'entityDeparted', run: restoreEnergy },
      { kind: 'entitySpawned', run(event, view) {
        const marker = findModifier(view, owner, key, owner);
        return marker && event.target && !entity(view, event.target)?.definition.battleEvent && entity(view, event.target)?.definition.summoner === owner
          ? [cover(view, event.target, marker.id)] : [];
      } },
    ],
    skillUse: [{ id, before(view, use) {
      if (use.gameplayType !== 'servant' || entity(view, use.actor)?.definition.summoner !== owner) return [];
      const marker = findModifier(view, owner, key, owner);
      const parent = marker?.id ?? modifierId(view, owner, key, owner);
      return [
        ...(!marker ? [buff(view, owner, key, '未眠', owner, damage, { values: { rank: cone.rank } })] : []),
        ...(!findModifier(view, owner, 'nightfall-servant', use.actor) ? [cover(view, use.actor, parent)] : []),
      ];
    } }],
    hit: ({ attack }, view) => defenseIgnore(view, attack.actor),
    breakDamage: ({ actor, kind }, view) => kind === 'direct' ? defenseIgnore(view, actor) : {},
  };
}

function memory(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/24005';
  const read = params(cone.params, id);
  return { id, skillUse: [{ id, after: (view, use) => use.actor === owner && use.category === 'skill'
    ? living(view, 'ally').filter(isFormationTarget).map(({ definition }) =>
      buff(view, owner, 'memory', '记忆永不落幕', definition.id,
        [{ stat: 'all_dmg', amount: read(1) }], { lifetime: duration(view, definition.id, read(2)) }))
    : [] }] };
}

function poet(owner: string, values: readonly number[]): EquipmentBehavior {
  const id = 'set/124/4';
  const read = params(values, id);
  const apply = (view: BattleView, holder: string, amount: number): Effect =>
    buff(view, owner, 'poet', '哀歌覆国的诗人', holder, [{ stat: 'crit_rate', amount }], { values: { amount } });
  return {
    id, opening: [{ kind: 'compute', run(view) {
      const speed = view.stat(owner, 'spd');
      const amount = speed < read(2) ? read(4) : speed < read(1) ? read(3) : 0;
      return amount > 0 ? [apply(view, owner, amount)] : [];
    } }],
    listeners: () => [{ kind: 'entitySpawned', run(event, view) {
      const amount = findModifier(view, owner, 'poet', owner)?.values?.amount;
      return event.target && amount && !entity(view, event.target)?.definition.battleEvent && entity(view, event.target)?.definition.summoner === owner
        ? [apply(view, event.target, amount)] : [];
    } }],
  };
}

function bone(owner: string, values: readonly number[]): EquipmentBehavior {
  const id = 'set/319/2';
  const key = 'bone';
  const read = params(values, id);
  const contribution = (view: BattleView, target: string): Effect[] => {
    const active = view.stat(owner, 'hp') >= read(1);
    const previous = findModifier(view, owner, key, target);
    if (active && !previous) return [buff(view, owner, key, '谧宁拾骨地', target, [{ stat: 'crit_dmg', amount: read(2) }])];
    return !active && previous ? [{ kind: 'removeModifier', id: previous.id, reason: '生命上限低于套装阈值' }] : [];
  };
  return { id, opening: [{ kind: 'compute', run: view => contribution(view, owner) }],
    listeners: () => [
      { kind: 'entitySpawned', run: (event, view) => event.target &&
        !entity(view, event.target)?.definition.battleEvent && entity(view, event.target)?.definition.summoner === owner ? contribution(view, event.target) : [] },
      { kind: 'hpChanged', run: (event, view) => event.target === owner && event.hp?.kind === 'maxHp'
        ? living(view, 'ally').filter(member => member.definition.id === owner || member.definition.summoner === owner)
          .flatMap(({ definition }) => contribution(view, definition.id)) : [] },
    ],
  };
}

function deliverer(owner: string, values: readonly number[]): EquipmentBehavior {
  const id = 'set/127/4';
  const read = params(values, id);
  const key = 'deliverer';
  const health = [{ stat: 'hp', amount: read(0), operation: 'whiteRatio' }] as const;
  const cover = (view: BattleView, target: string, primary: string) =>
    buff(view, owner, 'deliverer-damage', '再创天地的救世主', target,
      [{ stat: 'all_dmg', amount: read(1) }], { parent: primary });
  return { id, skillUse: [{ id, after(view, use) {
    if (use.actor !== owner || (use.category !== 'basic' && use.category !== 'skill')) return [];
    const spirit = living(view, 'ally').find(member => !member.definition.battleEvent && member.definition.summoner === owner);
    const prior = findModifier(view, owner, key, owner);
    if (!spirit) return prior ? [{ kind: 'removeModifier', id: prior.id, reason: '无在场忆灵' }] : [];
    const root = modifierId(view, owner, key, owner);
    return [{ kind: 'batch', effects: [
      buff(view, owner, key, '再创天地的救世主', owner, health),
      buff(view, owner, 'deliverer-hp', '再创天地的救世主', spirit.definition.id, health, { parent: root }),
      ...living(view, 'ally').filter(({ definition }) => !definition.battleEvent)
        .map(({ definition }) => cover(view, definition.id, root)),
    ] }];
  } }], listeners: () => [{ kind: 'entitySpawned', run(event, view) {
    const root = findModifier(view, owner, key, owner);
    const target = event.target ? entity(view, event.target)?.definition : undefined;
    if (!root || target?.team !== 'ally' || target.battleEvent) return [];
    return [cover(view, target.id, root.id), ...(target.summoner === owner
      ? [buff(view, owner, 'deliverer-hp', '再创天地的救世主', target.id, health, { parent: root.id })] : [])];
  } }] };
}

function garden(owner: string, values: readonly number[]): EquipmentBehavior {
  const id = 'set/323/2';
  const read = params(values, id);
  const key = 'garden-323';
  const cover = (view: BattleView, target: string, parent: string) =>
    buff(view, owner, 'garden-323-spd', '永恒之地翁法罗斯', target,
      [{ stat: 'spd', amount: read(1), operation: 'whiteRatio' }], { parent });
  return { id, listeners: () => [{ kind: 'entitySpawned', run(event, view) {
    if (!event.target || entity(view, event.target)?.definition.battleEvent || entity(view, event.target)?.definition.team !== 'ally') return [];
    if (!entity(view, event.target)?.definition.battleEvent && entity(view, event.target)?.definition.summoner === owner) {
      const parent = modifierId(view, owner, key, event.target);
      return [
        buff(view, owner, key, '永恒之地翁法罗斯', event.target, [], { visible: false }),
        ...living(view, 'ally').map(member => cover(view, member.definition.id, parent)),
      ];
    }
    const active = view.modifiers.find(modifier => modifier.source === owner && modifier.key === key);
    return active ? [cover(view, event.target, active.id)] : [];
  } }] };
}

function reduced(view: BattleView, target: string, stat: 'def' | 'spd') {
  return view.modifiers.some(m => m.holder === target &&
    m.resolved?.some(term => term.target.entity === target && term.target.stat === stat && term.value < 0));
}

function boundless(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/21044';
  return { id, hit: ({ attack, target }, view) => attack.actor === owner &&
    (reduced(view, target, 'spd') || reduced(view, target, 'def'))
    ? { critDamage: params(cone.params, id)(1) } : {} };
}

function tutorial(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/22000';
  return { id, afterAttack: (view, attack, targets) =>
    attack.actor === owner && targets.some(target => reduced(view, target, 'def'))
      ? energyGain(view, { origin: 'equipment', affected: owner, source: owner,
        amount: params(cone.params, id)(1), scaling: 'base' }) : [] };
}

function exchange(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/21021';
  const read = params(cone.params, id);
  return { id, onNaturalStart: () => [{
    kind: 'choose', input: 'random', label: '等价交换',
    options: view => living(view, 'ally').flatMap(({ definition: d, energy }) =>
      d.id !== owner && !d.summoner && d.energyMax && energy < d.energyMax * read(0)
        ? [{ id: d.id, label: d.name }] : []),
    onEmpty: () => [],
    select: (affected, view) => energyGain(view, { origin: 'equipment', affected, source: owner,
      amount: read(1), scaling: 'base' }),
  }] };
}

function eagle(owner: string, values: readonly number[]): EquipmentBehavior {
  const id = 'set/110/4';
  return { id, skillUse: [{ id, after: (_, use) => use.actor === owner && use.category === 'ultimate'
    ? [{ kind: 'advanceBatch', targets: [{ entity: owner, ratio: params(values, id)(0) }] }] : [] }] };
}

function izumo(owner: string, values: readonly number[]): EquipmentBehavior {
  const id = 'set/314/2';
  return { id, opening: [{ kind: 'compute', run(view) {
    const path = entity(view, owner)?.definition.path;
    return path && living(view, 'ally').some(({ definition: d }) => d.id !== owner && !d.summoner && d.path === path)
      ? [buff(view, owner, id, '出云显世与高天神国', owner, [{ stat: 'crit_rate', amount: params(values, id)(1) }])] : [];
  } }] };
}

export const coneFactories: Readonly<Record<number, ConeFactory>> = {
  ...elationCones, ...breakCones, ...phaseSixCones, ...phaseSixFourCones, 21021: exchange, 21044: boundless, 22000: tutorial,
  21018: dance, 21046: bloom, 23040: farewell, 23042: healingCone, 23046: idealHell, 23049: night, 24005: memory,
};
export const setFactories: Readonly<Record<string, SetFactory>> = {
  ...elationSets, ...breakSets, '110/4': eagle, '314/2': izumo, '108/4': genius, '121/4': priest, '125/4': warrior, '308/2': vonwacq,
  '124/4': poet, '127/4': deliverer, '309/2': arena, '317/2': lushaka, '319/2': bone,
  '320/2': giantTree, '323/2': garden,
};

export function composeEquipment(data: PlayerData): readonly EquipmentBehavior[] {
  const active: EquipmentBehavior[] = [];
  const cone = data.lightCone;
  if (cone && coneIsEligible(data)) {
    const factory = coneFactories[cone.id];
    if (!factory) throw new Error(`尚未支持光锥效果 ${cone.id}／${data.id}`);
    active.push(factory(data.id, cone));
  }
  for (const set of data.relicSets) {
    for (const bonus of set.bonuses) {
      if (set.count < bonus.required || bonus.ability === '') continue;
      const factory = setFactories[`${set.id}/${bonus.required}`];
      if (!factory) throw new Error(`尚未支持遗器效果 ${set.id}/${bonus.required}／${data.id}`);
      active.push(factory(data.id, bonus.params));
    }
  }
  return active;
}
