import { effectProbability } from '../break.js';
import { energyGain, teamEnergyTargets } from '../energy.js';
import { formationNeighbors, formationOccupants, formationTargets } from '../formation.js';
import { isLiving } from '../lifecycle.js';
import type { EnemyData } from '../scene-types.js';
import type { AttackPresentation, BattleView, Effect, EntityDefinition, EntityProfile, Hit, Listener, Skill, Step } from '../types.js';
import { armorBehavior } from './acheron-wave.js';
import { aggroTargets } from './aggro.js';
import { buff, counter, duration, entity, findModifier, living, modifierId, options, param } from './queries.js';
import { enemyDefinition, nextSummonGeneration, repeatEnemyAction, type BoundEnemyData } from './enemies.js';

const link = 'conquest-link';
const blood = 'black-blood';
const fear = 'hearse-fear';
const flag = 'AIFlag';
const set = (entity: string, key: string, amount: number): Effect => ({ kind: 'counter', entity, key, amount, set: true });
function row(data: EnemyData, index: number) {
  const skill = data.skills[data.monsterId * 100 + index];
  if (!skill?.name) throw new Error('缺少技能 ' + data.monsterId + '/' + index);
  return { ...skill, name: skill.name };
}

export function hearseWave(enemies: readonly EnemyData[], summons: readonly EnemyData[]) {
  const main = enemies[0];
  const titan = summons.find(s => s.monsterId === 4014012);
  const soul = summons.find(s => s.monsterId === 4012060);
  if (!main || main.monsterId !== 4014020 || main.phases?.length !== 2 || !titan || !soul)
    throw new Error('天谴之矛关联配置不完整');
  return hearseEncounter(main, titan, soul, 3, 3, main.id, { entity: main.id, interval: 2 });
}

export function hearseEncounter(main: BoundEnemyData, titan: EnemyData, soul: EnemyData, slot: number,
  proxySlot: number, hpOwner: string, actionFollower: NonNullable<EntityDefinition['actionFollower']>) {
  if (main.phases?.length !== 2) throw new Error('天谴之矛缺少阶段血量');
  const boss = main.id;
  const warrior = titan.id;
  const part = row(soul, 1);
  const summon = row(main, 1);
  const phase = (v: BattleView) => entity(v, boss)?.phase ?? 1;
  const spirits = (v: BattleView) => v.entities.filter(e => e.definition.summoner === boss && isLiving(e));
  const clear = (v: BattleView, reason = 'released'): Effect[] => spirits(v).map(e =>
    ({ kind: 'depart', entity: e.definition.id, reason }));
  const bound = (v: BattleView, id: string) => v.modifiers.find(m => m.key === link && m.source === id)?.holder;
  function cap(v: BattleView, id: string, target: string, remaining: number) {
    return buff(v, id, blood, '受征服', target, [], {
      hpRecoveryBlockedRatio: param(summon, 0) * remaining, dispellable: false,
    });
  }
  function bind(v: BattleView): Step[] {
    const team = formationTargets(v.entities, 'ally', 'leftToRight').filter(e => !e.definition.summoner);
    const hp = soul.hp * (phase(v) === 2 ? param(part, 4) : 1);
    const occupied = new Set(formationOccupants(v.entities, 'enemy').filter(e => e.definition.summoner !== boss)
      .map(e => e.definition.slot));
    const slots = main.occurrenceId === undefined ? [1, 2, 4, 5] :
      Array.from({ length: v.enemyCapacity ?? 5 }, (_, i) => i + 1).filter(n => !occupied.has(n));
    if (slots.length < team.length) return [{ kind: 'unsupported', reason: '征服关联需要足够的敌方站位' }];
    const generation = nextSummonGeneration(v, soul, boss);
    return [...clear(v), ...team.flatMap(({ definition: d }, i): Step[] => {
      const id = soul.id + '/' + v.revision + '/' + i;
      const def = enemyDefinition({ ...soul, hp }, slots[i]!, id, boss, generation);
      return [{ kind: 'spawn', entity: { ...def, natural: false } },
      buff(v, id, link, '征服或被征服', d.id, [], { dispellable: false }),
      cap(v, id, d.id, 1)];
    })];
  }

  const spirit: EntityProfile = {
    id: soul.id, skills: [],
    hit({ attack, target }, v, owner) {
      const holder = bound(v, owner);
      return target === owner && holder && (attack.actor === holder || entity(v, attack.actor)?.definition.summoner === holder)
        ? { vulnerabilities: param(part, 0) } : {};
    },
    listeners: id => {
      const release = (v: BattleView): Effect[] => v.modifiers.filter(m =>
        m.source === id && [link, blood, fear].includes(m.key)).map(m =>
        ({ kind: 'removeModifier', id: m.id, reason: 'released' }));
      return [
        { kind: 'hpChanged', run(e, v) {
          const holder = bound(v, id);
          const unit = entity(v, id);
          return e.target === id && unit?.hp && holder ? [cap(v, id, holder, unit.hp / unit.maxHp)] : [];
        } },
        { kind: 'entityDeparted', run: (e, v) => e.target === id && e.reason !== 'absorbed' ? release(v) : [] },
        { kind: 'entityDied', run(e, v) {
          if (e.target !== id) return [];
          const root = entity(v, boss);
          const effects = release(v);
          if (root?.hp && e.reason !== 'summonerDied') effects.push({
            kind: 'adjustHp', includeInTotal: true, target: boss, source: id, amount: -root.maxHp * param(part, phase(v) === 1 ? 2 : 3),
          });
          return effects;
        } },
      ];
    },
  };

  const purge = (v: BattleView, keys: string[]): Effect[] => v.modifiers
    .filter(m => keys.includes(m.key) && (!main.occurrenceId || m.source === warrior ||
      entity(v, m.source)?.definition.summoner === boss)).map(m => ({ kind: 'removeModifier', id: m.id, reason: 'resolved' }));
  const confine = (source: string, target: string, chance: number, delay: number): Step => ({
    kind: 'chance', label: '禁锢 · ' + target,
    probability(v) {
      const unit = entity(v, target);
      if (!unit?.hp || unit.definition.immuneToDebuffs || unit.definition.immuneToControl ||
          v.modifiers.some(m => m.holder === target && m.immuneToControl)) return 0;
      return effectProbability(chance, v.stat(source, 'effect_hit'),
        unit.definition.stats.effect_res ? v.stat(target, 'effect_res') : 0);
    },
    success: v => [{ kind: 'modifier', modifier: {
      id: modifierId(v, source, 'MCommon_Confine', target), source, holder: target,
      key: 'MCommon_Confine', name: '禁锢', values: { control: 1, debuff: 1 },
      blocksAction: true, lifetime: duration(v, target, 1),
    } }, { kind: 'advanceBatch', targets: [{ entity: target, ratio: -delay }] }],
  });
  const command = (n: number): Effect => ({
    kind: 'enqueue', request: { actor: boss, skill: String(row(main!, n).id), kind: 'ability',
      label: row(main!, n).name, priority: 'afterUltimate', phase: 'actionEnd', acrossWave: 'cancel' },
  });
  const brave = 'nikadory-brave';
  const shell = 'nikadory-shield';
  const charge = 'nikadory-charge';
  const stone = 'MMonster_Heaven_StoneShield';
  const charging = row(titan, 9);
  const armor = row(titan, 11);
  const glory = row(titan, 12);
  const maxGlory = param(glory, 1);
  const layers = (v: BattleView, id: string, key: string) => findModifier(v, warrior, key, id)?.stacks ?? 0;
  const isCharging = (v: BattleView) => !!findModifier(v, warrior, charge, warrior);
  // Playable Servants share their summoner's energy gauge.
  const servants = (v: BattleView, summoner: string) => living(v, 'ally').filter(({ definition }) =>
    definition.energyOwner === 'summoner' && definition.summoner === summoner).map(({ definition }) => definition.id);
  function honor(v: BattleView, target: string, stacks: number): Effect {
    return buff(v, warrior, brave, '荣耀', target, [
      { stat: 'all_dmg', amount: stacks * param(glory, 0) },
      { stat: 'sp_rate', amount: stacks * param(glory, 2) },
    ], { stacks, dispellable: false });
  }
  function grantGlory(v: BattleView): Effect[] {
    const allies = options(v, 'ally').map(({ id }) => id);
    const recipients = new Set([...allies, ...allies.flatMap(id => servants(v, id))]);
    return Array.from(recipients, id => honor(v, id, Math.min(maxGlory, layers(v, id, brave) + 1)));
  }
  function increaseGlory(v: BattleView, actor: string | undefined): Effect[] {
    if (!actor || !layers(v, actor, brave)) return [];
    const stacks = Math.min(maxGlory, layers(v, actor, brave) + 1);
    return [actor, ...servants(v, actor)].filter(id => layers(v, id, brave) !== stacks).map(id => honor(v, id, stacks));
  }
  function shield(v: BattleView, stacks: number): Effect {
    return buff(v, warrior, shell, '泰坦神躯', warrior, [], {
      stacks, dispellable: false, damageTaken: { reductions: param(charging, 2) },
    });
  }
  function ordinaryArmor(v: BattleView, stacks: number): Effect {
    return buff(v, warrior, stone, '战甲', warrior, [], {
      stacks, dispellable: false, damageTaken: { reductions: stacks ? param(armor, 4) : 0 },
    });
  }
  const controller: EntityProfile = {
    id: boss,
    autoSelectSkill: true,
    phaseRecovery: { id: 'Monster_W4_Hearse_00_PassiveSkill_Insert', name: '天谴之矛·阶段转换' },
    skills: [1, 2, 4, 3].map((n): Skill => {
      const script = row(main, n);
      return { id: String(script.id), name: script.name, category: 'skill',
        insertOnly: n === 2 || n === 3,
        legal: v => n === 2 || n === 3 || n === (phase(v) === 2 && counter(v, boss, 'linked-turns') % 4 === 3 ? 4 : 1),
        plan(v) {
          if (n === 1) return [...bind(v), ...(phase(v) === 2 ? [command(2)] : [])];
          if (n === 2) return spirits(v).flatMap(unit => {
            const id = unit.definition.id;
            const holder = bound(v, id);
            return holder ? [buff(v, id, fear, '纷争赐的畏怖', holder, [], {
              damageTaken: { vulnerabilities: param(script, 0) }, dispellable: false,
            })] : [];
          });
          if (n === 4) return [
            set(boss, 'absorbed', spirits(v).length), ...clear(v, 'absorbed'),
            ...v.modifiers.filter(m => m.holder === warrior && (m.blocksAction || m.values?.control))
              .map((m): Effect => ({ kind: 'removeModifier', id: m.id, reason: 'dispelled' })),
            { kind: 'restoreToughness', entity: warrior },
            { kind: 'lockToughness', entity: warrior, locked: true }, command(3),
          ];
          const absorbed = counter(v, boss, 'absorbed');
          const ratio = param(script, 0) - param(script, 3) * (4 - absorbed) + (absorbed === 4 ? param(script, 4) : 0);
          const targets = options(v, 'ally').filter(({ id }) => entity(v, id)?.definition.energyOwner !== 'summoner');
          return [{ kind: 'attack', attack: { actor: boss, category: 'skill', label: script.name,
            element: 'imaginary', hits: [0.1, 0.1, 0.1, 0.7].flatMap(share => targets.map(({ id }) => ({
              targets: [id], scaling: { entity: id, stat: 'hp' as const, ratio: ratio * share },
              defenseIgnore: 1, crit: false, energyOnHit: script.energy! * share,
            }))) } },
            ...v.modifiers.filter(m => m.key === fear).map(m => confine(boss, m.holder, param(script, 1), param(script, 2))),
            ...purge(v, [link, fear, blood]), set(boss, 'absorbed', 0),
            { kind: 'lockToughness', entity: warrior, locked: false }];
        } };
    }),
    listeners: () => [
      { kind: 'phaseDepleted', run: (e, v) => e.target === boss ? clear(v) : [] },
      { kind: 'phaseStarted', run: (e, v) => e.target === boss
        ? [set(warrior, flag, 1), set(boss, 'linked-turns', 0), ...purge(v, [shell, brave, charge])] : [] },
    ],
  };

  // Monster_W4_Nikadory_00_AI, WithHearse branch. OneMore indicates that a second action is still available.
  function next(v: BattleView): [number, number] {
    const state = counter(v, warrior, flag) || 1;
    const oneMore = counter(v, warrior, 'extraActionTurn') !== entity(v, warrior)?.turns;
    if (phase(v) === 1) {
      if (state === 4 && oneMore) return [4, 4];
      return ([[4, 2], [6, 3], [8, 4], [9, 5], [10, 6], [2, 1]] as [number, number][])[state - 1]!;
    }
    if (state === 2 && oneMore) return [4, 2];
    if (state === 4 && oneMore) return [6, 4];
    if (state === 6 && oneMore) return [2, 6];
    return ([[8, 2], [9, 3], [10, 4], [2, 5], [4, 6], [6, 1]] as [number, number][])[state - 1]!;
  }
  function execute(v: BattleView, n: number): Step[] {
    const skill = row(titan!, n);
    const attack = (hits: Hit[], presentation?: AttackPresentation): Step => ({ kind: 'attack', attack: {
      actor: warrior, category: 'skill', label: skill.name, element: 'imaginary', hits,
      ...(presentation ? { presentation } : {}),
    } });
    const hit = (targets: string[], ratio: number, share: number): Hit => ({
      targets, scaling: { stat: 'atk', ratio }, crit: false, energyOnHit: skill.energy! * share,
    });
    if (n === 4 || n === 2) return [{
      kind: 'choose', input: 'random', label: skill.name, options: view => aggroTargets(view, warrior), onEmpty: () => [],
      select(target, view) {
        if (n === 4) return [attack([0.4, 0.6].map(r => hit([target], param(skill, 0) * r, r)), { pattern: 'single', primary: target })];
        return [attack([hit([target], param(skill, 0), 1),
          hit(formationNeighbors(view.entities, 'ally', target).map(e => e.definition.id), param(skill, 1), 1)], { pattern: 'blast', primary: target })];
      },
    }];
    if (n === 8) {
      const bounce = row(titan!, 7);
      // Skill14_Phase02 uses Skill04[2]. Only the first retarget reads TauntOrRandomEnemy.
      return [attack(Array.from({ length: param(bounce, 2) }, (_, index) => ({
        ...hit([], param(bounce, 0), 1), randomTarget: {
          label: skill.name + ' · ' + (index + 1),
          options(view, previous) {
            if (!index) return aggroTargets(view, warrior);
            const pool = options(view, 'ally');
            return pool.length > 1 ? pool.filter(o => o.id !== previous) : pool;
          },
        },
      })))];
    }
    const all = options(v, 'ally').map(o => o.id);
    if (n === 6) return [attack(Array.from({ length: 5 }, () => hit(all, param(row(titan!, 5), 1) / 5, 0.2)), { pattern: 'aoe' })];
    if (n === 9) return [
      ...purge(v, [stone, charge]), shield(v, param(charging, 1)),
      attack([hit(all, param(skill, 0), 1)], { pattern: 'aoe' }),
      { kind: 'compute', run: current => [...grantGlory(current), buff(current, warrior, charge, '蓄力', warrior,
        [{ stat: 'all_dmg', amount: param(glory, 3) }], { visible: false, dispellable: false })] },
    ];
    return [attack([hit(all, param(skill, 0) / all.length, 1)], { pattern: 'aoe' }),
      { kind: 'compute', run: current => [
        ...purge(current, [brave, shell, charge]),
        ...(entity(current, warrior)?.hp && !findModifier(current, warrior, stone, warrior)
          ? [ordinaryArmor(current, param(armor, 0))] : []),
      ] }];
  }
  const linked: Listener = { kind: 'turnEnded', run(e, v) {
    if (e.actor !== warrior || !entity(v, boss)?.hp) return [];
    const turns = counter(v, boss, 'linked-turns') + 1;
    const delay = counter(v, warrior, 'chargingAction') ? charging.delayRatio ?? 1 : 1;
    const cost: Effect[] = delay === 1 ? [] : [{
      kind: 'advanceBatch', targets: [{ entity: warrior, ratio: 1 - delay }],
    }];
    return [...cost, set(boss, 'linked-turns', turns)];
  } };
  const fighter: EntityProfile = {
    id: warrior, autoSelectSkill: true, behaviors: [armorBehavior(armor)],
    skillUse: [{ id: brave, before(v, use) {
      return (use.gameplayType ?? use.category) === 'skill' ? increaseGlory(v, use.actor) : [];
    } }],
    afterAttack(v, attack, targets) {
      if (attack.actor === warrior && isCharging(v)) return targets
        .filter(id => entity(v, id)?.hp && !findModifier(v, warrior, 'MCommon_Confine', id))
        .map(id => confine(warrior, id, param(glory, 4), param(glory, 5)));
      if (!targets.includes(warrior) || entity(v, attack.actor)?.definition.team !== 'ally' || !isCharging(v)) return [];
      return [{ kind: 'compute', run(current) {
        const stacks = layers(current, warrior, shell);
        const attackerGlory = layers(current, attack.actor, brave);
        if (!stacks || !attackerGlory || !isCharging(current) || !entity(current, warrior)?.hp) return [];
        const remaining = stacks - attackerGlory;
        if (remaining > 0) return [shield(current, remaining)];
        return [...purge(current, [shell, charge]),
          ordinaryArmor(current, 0),
          { kind: 'advanceBatch', targets: [{ entity: warrior, ratio: -param(armor, 1) }] },
          ...teamEnergyTargets(current).flatMap(id => energyGain(current, {
            affected: id, origin: 'external', source: warrior, scaling: 'base',
            amount: (entity(current, id)?.definition.energyMax ?? 0) * param(charging, 3),
          })),
          { kind: 'fixedDamage', source: warrior, target: warrior, amount: current.stat(warrior, 'hp') * param(armor, 2) }];
      } }];
    },
    listeners: () => [repeatEnemyAction(warrior), linked,
      { kind: 'ultimatePrepared', run: (e, v) => increaseGlory(v, e.actor) },
      { kind: 'entitySpawned', run(e, v) {
        const unit = e.target && entity(v, e.target);
        if (!unit || !isLiving(unit) || unit.definition.team !== 'ally' || unit.definition.battleEvent) return [];
        const { id, summoner, energyOwner } = unit.definition;
        if (layers(v, id, brave)) return [];
        const inherited = energyOwner === 'summoner' && summoner ? layers(v, summoner, brave) : 0;
        const stacks = inherited || (isCharging(v) ? 1 : 0);
        return stacks ? [honor(v, id, stacks)] : [];
      } },
      { kind: 'entityDeparted', run: (e, v) => e.target === warrior ? purge(v, [brave]) : [] },
      { kind: 'entityDied', run: (e, v) => e.target === warrior ? purge(v, [brave]) : [] },
    ],
    skills: [2, 4, 6, 8, 9, 10].map(n => ({
      id: String(row(titan, n).id), name: row(titan, n).name, category: 'skill',
      enemyAi: v => next(v)[0] === n,
      plan: v => [set(warrior, flag, next(v)[1]), set(warrior, 'chargingAction', Number(n === 9)), ...execute(v, n)],
    })),
  };
  return {
    entities: [
      { ...enemyDefinition(main, slot), natural: false, selectable: false, occupiesFormation: false,
        phaseHp: main.phases.slice(1).map(p => p.hp) },
      { ...enemyDefinition(titan, proxySlot), hpOwner, phaseEntryAgRatio: 0, actionFollower },
    ],
    profiles: [controller, fighter, spirit], opening: [] as Step[],
  };
}
