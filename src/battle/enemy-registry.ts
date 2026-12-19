import { acheronEnemyProfile } from './profiles/acheron-wave.js';
import { blackSamProfiles } from './profiles/black-sam.js';
import { breakEnemyProfile } from './profiles/break-wave.js';
import { elationEnemyProfile } from './profiles/elation-enemies.js';
import { brandEnemyProfile, enemyDefinition, enemyProfileId, type BoundEnemyData } from './profiles/enemies.js';
import { fallenOpening, fallenProfiles } from './profiles/fallen.js';
import { hearseEncounter } from './profiles/hearse.js';
import { pamKingWave, type PamEvents } from './profiles/pam-king.js';
import { inputFingerprint } from './replay-identity.js';
import type { EnemyData } from './scene-types.js';
import type { EntityDefinition, EntityProfile, Step } from './types.js';

export interface EnemyRelations {
  readonly summons?: readonly string[];
  readonly markPartner?: string;
  readonly proxy?: string;
  readonly hpOwner?: string;
  readonly actionFollower?: { readonly entity: string; readonly interval: number };
}

export interface EnemyOccurrence {
  readonly id: string;
  readonly data: EnemyData;
  /** A missing slot declares a bound template, available only after summoning. */
  readonly slot?: number;
  readonly relations?: EnemyRelations;
}

export interface EnemyWaveContext {
  readonly namespace?: string;
  readonly enemyCapacity?: number;
  readonly pamEvents?: PamEvents;
  readonly fallenSummonEventSpeed?: number;
}

export class EnemyBindingError extends Error {
  constructor(readonly code: string, readonly occurrence: string, message: string) {
    super(message);
  }
}

const summonIds = new Map<number, readonly number[]>([
  [402301001, [402201001]], [5034010, [503201002]], [4033030, [403205002]], [3024030, [8022012]],
  [5023010, [5023011]], [5023011, [5023012]], [5014020, [5012120]], [4013010, [4012010]], [4014020, [4012060]],
]);

/** Bridges the locked pre-Phase-2 fixtures. New occurrences supply relationships by occurrence ID. */
export function legacyEnemyOccurrences(enemies: readonly EnemyData[], summons: readonly EnemyData[],
  slots?: readonly number[]): EnemyOccurrence[] {
  const boss = enemies.find(enemy => enemy.monsterId === 4014020);
  const proxy = summons.find(enemy => enemy.monsterId === 4014012);
  const bossIndex = boss ? enemies.indexOf(boss) : -1;
  const slotFor = (data: EnemyData, index: number) =>
    slots?.[index] ?? ([3024030, 4014020].includes(data.monsterId) ? 3 : index + 1);
  return [...enemies, ...summons].map((data, index) => {
    const summonRefs = summonIds.get(data.monsterId)?.flatMap(id => summons.filter(s => s.monsterId === id).map(s => s.id));
    const partnerId = data.monsterId === 402301001 ? 402302001 : data.monsterId === 402302001 ? 402301001 : undefined;
    const partner = partnerId && enemies.find(enemy => enemy.monsterId === partnerId);
    const slot = index < enemies.length ? slotFor(data, index) : data === proxy && boss ? slotFor(boss, bossIndex) : undefined;
    const relations: EnemyRelations = {
      ...(summonRefs?.length ? { summons: summonRefs } : {}),
      ...(partner ? { markPartner: partner.id } : {}),
      ...(data === boss && proxy ? { proxy: proxy.id } : {}),
      ...(data === proxy && boss ? { hpOwner: boss.id, actionFollower: { entity: boss.id, interval: 2 } } : {}),
    };
    return { id: data.id, data, ...(slot === undefined ? {} : { slot }), relations };
  });
}

type Node = Omit<EnemyOccurrence, 'data'> & { readonly data: BoundEnemyData };
type SimpleFactory = (data: EnemyData, dependent?: EnemyData) => EntityProfile;

const simpleFactories = new Map<number, SimpleFactory>([
  [4013010, acheronEnemyProfile], [4012010, acheronEnemyProfile], [5023020, acheronEnemyProfile],
  [5013010, breakEnemyProfile], [4033030, breakEnemyProfile], [403205002, breakEnemyProfile],
  [5023010, elationEnemyProfile], [5023011, elationEnemyProfile], [5023012, elationEnemyProfile],
  [3003050, elationEnemyProfile],
]);

export const enemyRegistry = Object.freeze({
  has(id: number) {
    return simpleFactories.has(id) ||
      [402301001, 402302001, 402201001, 3024030, 8022012, 5034010, 503201002, 4014020, 4014012, 4012060,
        5014020, 5012120].includes(id);
  },
});

export function bindEnemyWave(occurrences: readonly EnemyOccurrence[], context: EnemyWaveContext = {}) {
  const nodes = new Map<string, Node>();
  const capacity = context.enemyCapacity ?? 5;
  for (const occurrence of structuredClone(occurrences)) {
    const { id, data, slot } = occurrence;
    if (!id || nodes.has(id)) throw new EnemyBindingError('ENEMY_OCCURRENCE_ID', id, '敌方 occurrence ID 为空或重复');
    if (!enemyRegistry.has(data.monsterId))
      throw new EnemyBindingError('NO_ENEMY_PROFILE', id, `未注册敌方行为 ${data.monsterId}`);
    if (slot !== undefined && (!Number.isInteger(slot) || slot < 1 || slot > capacity))
      throw new EnemyBindingError('ENEMY_SLOT', id, `敌方站位 ${slot} 超出容量 ${capacity}`);
    const key = encodeURIComponent(id);
    nodes.set(id, { ...occurrence, data: context.namespace === undefined ? { ...data, id } : {
      ...data, id: `${context.namespace}/entity/${key}`, profileId: `${context.namespace}/profile/${key}`, occurrenceId: id,
    } });
  }
  function linked(owner: Node, id: string | undefined, expected?: number): Node {
    const result = id && nodes.get(id);
    if (!result || (expected !== undefined && result.data.monsterId !== expected))
      throw new EnemyBindingError('ENEMY_RELATION', owner.id, `缺少有效敌方关联 ${id ?? expected}`);
    return result;
  }
  function summon(owner: Node, expected: number): Node {
    const related = owner.relations?.summons?.map(id => linked(owner, id)) ?? [];
    const matches = related.filter(node => node.data.monsterId === expected);
    if (matches.length !== 1 || matches[0]?.slot !== undefined)
      throw new EnemyBindingError('ENEMY_SUMMON', owner.id, `召唤模板 ${expected} 缺失、重复或已在场`);
    return matches[0]!;
  }

  const occupied = new Set<number>();
  const dependents = new Map<string, string>();
  for (const node of nodes.values()) {
    const { id, slot, relations, data } = node;
    if (slot !== undefined && data.monsterId !== 4014020) {
      if (occupied.has(slot)) throw new EnemyBindingError('ENEMY_SLOT_CONFLICT', id, `敌方站位 ${slot} 重复`);
      occupied.add(slot);
    }
    const expected = summonIds.get(data.monsterId) ?? [];
    const summons = relations?.summons ?? [];
    if (expected.length !== summons.length || summons.some(target => !expected.includes(linked(node, target).data.monsterId)))
      throw new EnemyBindingError('ENEMY_SUMMON', id, '召唤关联与敌方行为要求不符');
    const proxy = relations?.proxy;
    if (proxy && (data.monsterId !== 4014020 || linked(node, proxy).data.monsterId !== 4014012))
      throw new EnemyBindingError('ENEMY_PROXY', id, '敌方行为不支持此在场代理');
    for (const target of [...summons, ...(proxy ? [proxy] : [])]) {
      if (target === id || dependents.has(target))
        throw new EnemyBindingError('ENEMY_RELATION_OWNER', id, `敌方关联 ${target} 存在多个来源或自引用`);
      dependents.set(target, id);
    }
    if (relations?.markPartner) {
      const other = linked(node, relations.markPartner, data.monsterId === 402301001 ? 402302001 : 402301001);
      if (![402301001, 402302001].includes(data.monsterId) || slot === undefined || other.slot === undefined ||
          other.relations?.markPartner !== id)
        throw new EnemyBindingError('ENEMY_MARK_PARTNER', id, '双精英印记关联须指向彼此且同时在场');
    }
    for (const relationship of ['hpOwner', 'actionFollower'] as const) {
      let cursor: Node = node;
      const seen = new Set([node.id]);
      while (true) {
        const next = relationship === 'hpOwner' ? cursor.relations?.hpOwner : cursor.relations?.actionFollower?.entity;
        if (!next) break;
        if (seen.has(next)) throw new EnemyBindingError('ENEMY_RELATION_CYCLE', id, `敌方关联 ${relationship} 存在循环`);
        cursor = linked(cursor, next);
        if (cursor.slot === undefined)
          throw new EnemyBindingError('ENEMY_RELATION_NOT_PRESENT', id, `敌方关联 ${next} 不在初始阵型`);
        seen.add(next);
      }
    }
    const follower = relations?.actionFollower;
    if (follower && (!Number.isInteger(follower.interval) || follower.interval < 1))
      throw new EnemyBindingError('ENEMY_ACTION_INTERVAL', id, '关联行动间隔必须为正整数');
  }

  const ordered = [...nodes.values()].sort((a, b) =>
    (a.slot ?? capacity + 1) - (b.slot ?? capacity + 1) || a.id.localeCompare(b.id, 'en'));
  const inputKey = inputFingerprint(ordered);
  const entities: EntityDefinition[] = [];
  const profiles = new Map<string, EntityProfile>();
  const opening: Step[] = [];
  function register(profile: EntityProfile) {
    const node = ordered.find(candidate => candidate.data.id === profile.id);
    const id = node ? enemyProfileId(node.data) : profile.id;
    if (profiles.has(id)) throw new EnemyBindingError('ENEMY_PROFILE_ID', id, '重复敌方绑定 Profile');
    profiles.set(id, { ...profile, id,
      ...(profile.inputKey || context.namespace === undefined ? {} : { inputKey }) });
  }

  for (const node of ordered) {
    const { data, slot, relations } = node;
    const monster = data.monsterId;
    if ([4014012, 4012060, 8022012, 503201002, 5012120].includes(monster)) {
      if (!dependents.has(node.id)) throw new EnemyBindingError('ENEMY_RELATION', node.id, '敌方从属行为缺少来源');
      continue;
    }
    if ([4014020, 3024030, 5034010, 5014020].includes(monster) && slot === undefined)
      throw new EnemyBindingError('ENEMY_ENCOUNTER_SLOT', node.id, '遭遇的主实体缺少初始站位');

    if (monster === 4014020) {
      const proxy = linked(node, relations?.proxy, 4014012);
      if (proxy.slot === undefined || proxy.relations?.hpOwner !== node.id ||
          proxy.relations.actionFollower?.entity !== node.id)
        throw new EnemyBindingError('ENEMY_HEARSE_LINK', node.id, '天谴之矛缺少代理的共享 HP 或关联行动');
      const encounter = hearseEncounter(data, proxy.data, summon(node, 4012060).data, slot!, proxy.slot, data.id,
        { entity: data.id, interval: proxy.relations.actionFollower.interval });
      entities.push(...encounter.entities);
      encounter.profiles.forEach(register);
      opening.push(...encounter.opening);
      continue;
    }
    if (monster === 5014020) {
      if (!context.pamEvents) throw new EnemyBindingError('ENEMY_PAM_EVENTS', node.id, '帕姆王缺少会场事件');
      const encounter = pamKingWave(data, summon(node, 5012120).data, context.pamEvents, slot);
      entities.push(...encounter.entities);
      encounter.profiles.forEach(register);
      opening.push(...encounter.opening);
      continue;
    }
    if (slot !== undefined) {
      const hp = data.phases?.slice(1).map(phase => phase.hp);
      entities.push({ ...enemyDefinition(data, slot), ...(hp?.length ? { phaseHp: hp } : {}),
        ...(monster === 5034010 ? { natural: false } : {}),
        ...(relations?.hpOwner ? { hpOwner: linked(node, relations.hpOwner).data.id } : {}),
        ...(relations?.actionFollower ? { actionFollower: {
          interval: relations.actionFollower.interval, entity: linked(node, relations.actionFollower.entity).data.id,
        } } : {}),
      });
    }
    if (monster === 3024030) {
      blackSamProfiles(data, summon(node, 8022012).data).forEach(register);
    } else if (monster === 5034010) {
      const speed = context.fallenSummonEventSpeed;
      if (speed === undefined) throw new EnemyBindingError('ENEMY_FALLEN_EVENTS', node.id, '亚婆离缺少破胞分生速度');
      const sprout = summon(node, 503201002).data;
      fallenProfiles(data, sprout).forEach(register);
      opening.push(...fallenOpening(data, sprout, speed));
    } else if ([402301001, 402302001, 402201001].includes(monster)) {
      const partner = relations?.markPartner ? linked(node, relations.markPartner, monster === 402301001 ? 402302001 : 402301001).data : undefined;
      register(brandEnemyProfile(data, partner, monster === 402301001 ? summon(node, 402201001).data : undefined));
    } else {
      const [dependent] = summonIds.get(monster) ?? [];
      register(simpleFactories.get(monster)!(data, dependent === undefined ? undefined : summon(node, dependent).data));
    }
  }
  return { entities: entities.sort((a, b) => a.slot - b.slot || a.id.localeCompare(b.id, 'en')), profiles: [...profiles.values()],
    opening, enemyData: ordered.map(({ data }) => ({ ...data, id: enemyProfileId(data) })) };
}
