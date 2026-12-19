import { inputFingerprint } from '../replay-identity.js';
import { availableEnemySlots, formationOccupants, formationPosition } from '../formation.js';
import type { EnemyData, SkillData } from '../scene-types.js';
import type { BattleView, Effect, EntityDefinition, EntityProfile, Skill, Step } from '../types.js';
import { enemyDefinition, enemyProfileId, nextSummonGeneration, type BoundEnemyData } from './enemies.js';
import { buff, counter, duration, entity, findModifier, modifierId, options, param } from './queries.js';
import { attack } from './skill-steps.js';

const ritual = 'fallen-ritual';
const shield = 'fallen-shield';
const hardFloor = 'fallen-floor';
function eventId(boss: BoundEnemyData, kind: 'spawn' | 'break') {
  return boss.occurrenceId ? `${boss.id}/fallen-${kind}-event` : `fallen-${kind}-event`;
}
const huntersMark = 'fallen-sign';
const shieldCharge = 'fallen-shield-charge';
const excessCharge = 'fallen-excess-charge';

function row(data: EnemyData, id: number) {
  const result = data.skills[String(id)];
  if (!result) throw new Error(`Missing ${data.id} skill ${id}`);
  return result;
}

function assist(id: string, name: string, controller: EnemyData, speed: number): EntityDefinition {
  return {
    id, name, profile: id, team: 'enemy', slot: 6, level: controller.level, selectable: false, occupiesFormation: false,
    stats: { hp: { mode: 'total', effective: 90 }, atk: { mode: 'total', effective: 100 },
      spd: { mode: 'total', effective: speed }, def: { mode: 'split', white: 0, convertible: 0, converted: 0 } },
  };
}

function spawnSprouts(fallen: EnemyData, sprout: EnemyData): Step {
  return { kind: 'compute', run: view => {
    const owner = entity(view, fallen.id);
    if (!owner || owner.hp <= 0 || (owner.phase ?? 1) !== 1) return [];
    const capacity = availableEnemySlots(view.entities, view.enemyCapacity);
    const count = Math.min(2, capacity);
    if (count <= 0) return [];
    const center = formationPosition(owner.definition);
    const points = formationOccupants(view.entities, 'enemy').map(({ definition }) => formationPosition(definition));
    let left = Math.min(center, ...points);
    let right = Math.max(center, ...points);
    const prior = counter(view, fallen.id, 'fallen-sprout-generation');
    const generation = nextSummonGeneration(view, sprout, fallen.id);
    const effects: Effect[] = [{ kind: 'counter', entity: fallen.id, key: 'fallen-sprout-generation', amount: count }];
    for (let i = 0; i < count; i++) {
      const index = prior + i + 1;
      const position = index % 2 === 1 ? left -= 2 : right += 2;
      effects.push({ kind: 'spawn', entity: { ...enemyDefinition(sprout, index + 1, `${sprout.id}:${index}`, fallen.id, generation), position } });
    }
    return [{ kind: 'batch', effects }];
  } };
}

export function fallenOpening(fallen: EnemyData, sprout: EnemyData, summonEventSpeed: number): readonly Step[] {
  fallen = structuredClone(fallen);
  sprout = structuredClone(sprout);
  const response = row(fallen, 503401005);
  return [
    { kind: 'compute', run: view => [
      { kind: 'modifier', modifier: { id: modifierId(view, fallen.id, hardFloor, fallen.id), key: hardFloor,
        name: '集群连带应激·锁血', holder: fallen.id, source: fallen.id, visible: false, hpFloorRatio: param(response, 6) } },
      { kind: 'modifier', modifier: { id: modifierId(view, fallen.id, ritual, fallen.id), key: ritual,
        name: '集群连带应激', holder: fallen.id, source: fallen.id, immuneToControl: true,
        inspection: { kind: 'other', recipients: [fallen.id], description: '仪式中受到攻击时使狂兽的胚芽行动提前。' } } },
    ] },
    { kind: 'call', label: '破胞分生', steps: [spawnSprouts(fallen, sprout)] },
    { kind: 'spawn', entity: assist(eventId(fallen, 'spawn'), '破胞分生', fallen, summonEventSpeed) },
  ];
}

function activateShield(data: EnemyData): Step {
  const owner = data.id;
  const brokenEvent = eventId(data, 'break');
  const response = row(data, 503401005);
  return { kind: 'compute', run: view => {
    const boss = entity(view, owner);
    const floor = findModifier(view, owner, hardFloor, owner);
    if (!boss || !floor || (boss.phase ?? 1) !== 1) return [];
    const id = modifierId(view, owner, shield, owner);
    return [
      { kind: 'removeModifier', id: floor.id, reason: 'ritualShieldStarted' },
      { kind: 'lockToughness', entity: owner, locked: true },
      { kind: 'modifier', modifier: { id, key: shield, name: '血脑屏障', holder: owner, source: owner,
        hpShield: boss.maxHp * param(response, 2),
        inspection: { kind: 'buff', recipients: [owner], description: '锁定韧性并吸收承受的伤害。稳态失衡根据胚芽死亡获得的充能削减护盾。' },
        onRemove(event, latest) {
          const target = entity(latest, owner);
          if (event.reason !== 'shieldDepleted' || !target?.hp) return [];
          const adjustment = Math.min(1, counter(latest, owner, excessCharge));
          return [{ kind: 'lockToughness', entity: owner, locked: false },
            { kind: 'depleteToughness', entity: owner, source: owner },
            { kind: 'loseHp', source: owner, target: owner, amount: target.maxHp * param(response, 4) * (1 - adjustment), floor: 1 },
            { kind: 'depart', entity: brokenEvent, reason: 'shieldDepleted' }];
        },
      } },
      { kind: 'spawn', entity: assist(brokenEvent, '稳态失衡', data, param(response, 9)) },
    ];
  } };
}

function weakenShield(data: EnemyData): Step {
  const owner = data.id;
  const response = row(data, 503401005);
  return { kind: 'compute', run: view => {
    const boss = entity(view, owner);
    const barrier = findModifier(view, owner, shield, owner);
    if (!boss?.hp || !barrier?.hpShield) return [];
    const initial = param(response, 2) * boss.maxHp;
    const charge = counter(view, owner, shieldCharge);
    const pulse = initial * (param(response, 8) + param(response, 7) * charge);
    const remaining = barrier.hpShield;
    return [
      { kind: 'counter', entity: owner, key: shieldCharge, amount: 0, set: true },
      ...(pulse > remaining ? [{ kind: 'counter' as const, entity: owner, key: excessCharge, amount: (pulse - remaining) / initial }] : []),
      { kind: 'loseHp', source: eventId(data, 'break'), target: owner, amount: Math.min(pulse, remaining), consumeShield: true },
    ];
  } };
}

function sproutSkills(boss: EnemyData, sprout: EnemyData): readonly Skill[] {
  const bite = row(sprout, 503201001);
  const heal = row(sprout, 503201002);
  const nextAttack = (view: BattleView, actor: string) => counter(view, actor, 'sprout-attack-next') === 1;
  const cycle = (actor: string, attacksNext: boolean): Effect => ({ kind: 'counter', entity: actor, key: 'sprout-attack-next',
    amount: attacksNext ? 1 : 0, set: true });
  const victims = (view: BattleView) => options(view, 'ally').filter(({ id }) => !findModifier(view, boss.id, 'fallen-phantom', id));
  return [
    { id: 'heal', name: heal.name ?? '前馈控制操纵', category: 'skill', legal: view =>
      !!entity(view, boss.id)?.hp, enemyAi: (view, actor) => !nextAttack(view, actor) || victims(view).length === 0,
    plan: (view, actor) => {
      const recipient = entity(view, boss.id);
      if (!recipient?.hp) return [];
      const prior = findModifier(view, actor, 'sprout-feedback', boss.id);
      const stacks = Math.min((prior?.stacks ?? 0) + 1, param(heal, 3));
      return [cycle(actor, true),
        buff(view, actor, 'sprout-feedback', heal.name ?? '前馈控制操纵', boss.id,
          [], { stacks, values: { damageBoost: stacks * param(heal, 1) }, lifetime: duration(view, boss.id, param(heal, 2)) }),
        { kind: 'heal', source: actor, target: boss.id, amount: recipient.maxHp * param(heal, 0) }];
    } },
    { id: 'bite', name: bite.name ?? '拔芽击仔', category: 'skill', legal: view => victims(view).length > 0,
    enemyAi: (view, actor) => nextAttack(view, actor) || !entity(view, boss.id)?.hp, plan: (view, actor) => {
      const targets = victims(view);
      const marked = targets.find(({ id }) => findModifier(view, boss.id, huntersMark, id));
      const use = (target: string): Step[] => [cycle(actor, false),
        attack(actor, bite, 'skill', [target]),
        { kind: 'compute', run: latest => {
          if (!entity(latest, target)?.hp) return [];
          const slow = findModifier(latest, actor, 'sprout-slow', target);
          const stacks = Math.min((slow?.stacks ?? 0) + 1, param(bite, 7));
          return [buff(latest, actor, 'sprout-slow', '衰腐', target,
            [{ stat: 'spd', amount: -stacks * param(bite, 4), operation: 'whiteRatio' }],
            { stacks, lifetime: duration(latest, target, param(bite, 6)), values: { debuff: 1 }, dispellable: false }),
          ...(entity(latest, boss.id)?.hp ? [corrosion(latest, boss, bite, target), blackBlood(latest, boss.id, bite, target)] : [])];
        } },
      ];
      return marked ? use(marked.id) : [{ kind: 'choose', label: '狂兽的胚芽·攻击目标', input: 'random', options: victims, select: use }];
    } },
  ];
}

function blackBlood(view: BattleView, source: string, bite: SkillData, target: string): Effect {
  const key = 'fallen-black-blood';
  const stacks = Math.min((findModifier(view, source, key, target)?.stacks ?? 0) + 1, 5);
  return buff(view, source, key, '源质吞噬', target, [], {
    stacks, hpRecoveryBlockedRatio: stacks * param(bite, 5), values: { debuff: 1 }, dispellable: false,
    inspection: { kind: 'debuff', recipients: [target], description: '降低目标可回复的生命上限。' },
  });
}

function corrosion(view: BattleView, boss: EnemyData, row: SkillData, target: string): Effect {
  const prior = findModifier(view, boss.id, 'fallen-corrosion', target);
  const stacks = Math.min((prior?.stacks ?? 0) + 1, param(row, 1));
  const id = modifierId(view, boss.id, 'fallen-corrosion', target);
  return buff(view, boss.id, 'fallen-corrosion', '堕神衰腐', target, [], { stacks,
    lifetime: duration(view, target, param(row, 3)), values: { debuff: 1 },
    listeners: [{ kind: 'modifierChanged', run(event) {
      if (event.modifier?.id !== id || (event.modifier.stacks ?? 0) < param(row, 1)) return [];
      return [{ kind: 'unsupported', reason: '堕神衰腐达到幻身阈值。当前缺少幻身技能替换与解除规则。' }];
    } }, { kind: 'skillEnded', run(event, latest) {
      const current = findModifier(latest, boss.id, 'fallen-corrosion', target);
      if (event.actor !== target || !current || current.id !== id) return [];
      const layers = current.stacks ?? 1;
      return layers <= 1 ? [{ kind: 'removeModifier', id, reason: 'corrosionSpentOnSkill' }]
        : [{ kind: 'modifier', modifier: { ...current, stacks: layers - 1 } }];
    } }],
  });
}

export function fallenProfiles(fallen: EnemyData, sprout: EnemyData): readonly EntityProfile[] {
  fallen = structuredClone(fallen);
  sprout = structuredClone(sprout);
  const owner = fallen.id;
  const summonEvent = eventId(fallen, 'spawn');
  const brokenEvent = eventId(fallen, 'break');
  const response = row(fallen, 503401005);
  const teamwork = row(fallen, 503401007);
  const shieldReduction = (view: BattleView, target: string) => target === owner && findModifier(view, owner, shield, owner)
    ? param(response, 3) : 0;
  return [
    { id: owner, inputKey: inputFingerprint({ fallen, sprout }), skills: [], hit: ({ attack, hit, target }, view) => ({
      boosts: attack.actor === owner ? view.modifiers.filter(modifier => modifier.holder === owner && modifier.key === 'sprout-feedback')
        .reduce((total, modifier) => total + (modifier.values?.damageBoost ?? 0), 0) : 0,
      reductions: hit.elation ? 0 : shieldReduction(view, target),
    }), breakDamage: ({ target }, view) => ({ reductions: shieldReduction(view, target) }), inspection: (source, subject, view) => {
      const barrier = findModifier(view, source, shield, source);
      const boss = entity(view, source);
      return source === subject && barrier?.hpShield && boss ? { resources: [
        { id: shield, name: '血脑屏障', holder: source, value: barrier.hpShield, max: boss.maxHp * param(response, 2) },
        { id: shieldCharge, name: '稳态失衡充能', holder: source, value: counter(view, source, shieldCharge) },
      ] } : {};
    }, listeners: () => [
      { kind: 'hpChanged', run(event, view) {
        const boss = entity(view, owner);
        if (event.target !== owner || !boss?.hp || (boss.phase ?? 1) !== 1 || boss.hp > boss.maxHp * param(response, 1) ||
          !findModifier(view, owner, hardFloor, owner) || counter(view, owner, 'fallen-shield-queued')) return [];
        const attack = event.context?.rootAttack ?? event.context?.attack;
        return [{ kind: 'counter', entity: owner, key: 'fallen-shield-queued', amount: 1, set: true },
          { kind: 'enqueue', request: { actor: owner, kind: 'ability', priority: 'reaction', label: '集群连带应激',
            phase: attack ? { afterAttack: attack } : 'actionEnd', steps: [activateShield(fallen)] } }];
      } },
      { kind: 'attackEnded', run(event, view) {
        const boss = entity(view, owner);
        if (!boss?.hp || !(event.targets ?? []).includes(owner) || (boss.phase ?? 1) !== 1) return [];
        const sprouts = view.entities.filter(({ definition, hp, departed }) =>
          definition.profile === enemyProfileId(sprout) && definition.summoner === owner && hp > 0 && !departed);
        const targets = sprouts.map(({ definition }) => ({ entity: definition.id, ratio: param(response, 0) }));
        const effects: Effect[] = targets.length ? [{ kind: 'advanceBatch', targets }] : [];
        const target = event.actor ? entity(view, event.actor) : undefined;
        if (!target?.hp || target.definition.team !== 'ally' || target.definition.summoner) return effects;
        const existing = view.modifiers.filter(mod => mod.source === owner && mod.key === huntersMark && mod.holder !== target.definition.id);
        return [...effects, ...existing.map(mod => ({ kind: 'removeModifier' as const, id: mod.id, reason: 'targetChanged' })),
          { kind: 'modifier', modifier: { id: modifierId(view, owner, huntersMark, target.definition.id), key: huntersMark,
            name: '猎食标记', source: owner, holder: target.definition.id, inspection: { kind: 'debuff', recipients: [target.definition.id] } } }];
      } },
      { kind: 'entityDied', run(event, view) {
        const killed = event.target ? entity(view, event.target) : undefined;
        const boss = entity(view, owner);
        if (!boss?.hp || killed?.definition.summoner !== owner || killed.definition.profile !== enemyProfileId(sprout)) return [];
        return [
          ...(findModifier(view, owner, shield, owner) ? [{ kind: 'counter' as const, entity: owner, key: shieldCharge, amount: 1 }] : []),
          { kind: 'fixedDamage', source: killed.definition.id, target: owner, amount: boss.maxHp * param(teamwork, 3) },
        ];
      } },
      { kind: 'phaseStarted', run(event, view) {
        if (event.target !== owner) return [];
        const assists = [summonEvent, brokenEvent].filter(id => (entity(view, id)?.hp ?? 0) > 0);
        return assists.map(id => ({ kind: 'depart', entity: id, reason: 'recordedPhaseEnded' }));
      } },
    ] },
    { id: sprout.id, skills: sproutSkills(fallen, sprout), autoSelectSkill: true },
    { id: summonEvent, autoSelectSkill: true, skills: [
      { id: 'summon', name: '破胞分生', category: 'skill', plan: () => [spawnSprouts(fallen, sprout)] },
    ] },
    { id: brokenEvent, autoSelectSkill: true, skills: [
      { id: 'pulse', name: '稳态失衡', category: 'skill', plan: () => [weakenShield(fallen)] },
    ] },
  ];
}
