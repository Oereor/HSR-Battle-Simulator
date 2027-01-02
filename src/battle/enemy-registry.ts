import { enemyCatalog, type EnemyBinding } from './profiles/enemy-catalog.js';
import { acheronEnemyProfile } from './profiles/acheron-wave.js';
import { blackSamProfiles } from './profiles/black-sam.js';
import { breakEnemyProfile } from './profiles/break-wave.js';
import { elationEnemyProfile } from './profiles/elation-enemies.js';
import { brandEnemyProfile, enemyDefinition, enemyProfileId, type BoundEnemyData } from './profiles/enemies.js';
import { fallenOpening, fallenProfiles } from './profiles/fallen.js';
import { hearseEncounter } from './profiles/hearse.js';
import { pamKingWave, type PamEvents } from './profiles/pam-king.js';
import { inputFingerprint } from './replay-identity.js';
import { aurumatonProfile, dragonfishProfile, shellProfile, stellaronSamProfile } from './profiles/arbitration-knight.js';
import { bindArbitrationKing } from './profiles/arbitration-king.js';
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

type Node = Omit<EnemyOccurrence, 'data'> & { readonly data: BoundEnemyData; readonly binding: EnemyBinding };

interface Assembly {
  readonly node: Node;
  readonly summons: readonly BoundEnemyData[];
  readonly partner: BoundEnemyData | undefined;
  readonly proxy: Node | undefined;
  readonly context: EnemyWaveContext;
}

interface Encounter {
  readonly profiles: readonly EntityProfile[];
  readonly entities?: readonly EntityDefinition[];
  readonly opening?: readonly Step[];
}

// Adapters only bind validated data to rule entry points. The catalog decides
// which occurrences share an entry point and which need their own profile.
const factories: Record<Exclude<EnemyBinding['factory'], 'member'>, (input: Assembly) => Encounter> = {
  acheron: ({ node, summons }) => ({ profiles: [acheronEnemyProfile(node.data, summons[0])] }),
  break: ({ node, summons }) => ({ profiles: [breakEnemyProfile(node.data, summons[0])] }),
  elation: ({ node, summons }) => ({ profiles: [elationEnemyProfile(node.data, summons[0])] }),
  aurumaton: ({ node, summons }) => ({ profiles: [aurumatonProfile(node.data, summons[0]!)] }),
  dragonfish: ({ node }) => ({ profiles: [dragonfishProfile(node.data)] }),
  shell: ({ node }) => ({ profiles: [shellProfile(node.data)] }),
  stellaronSam: ({ node }) => ({ profiles: [stellaronSamProfile(node.data)] }),
  brand: ({ node, partner, summons }) => ({ profiles: [brandEnemyProfile(node.data, partner, summons[0])] }),
  blackSam: ({ node, summons }) => ({ profiles: blackSamProfiles(node.data, summons[0]!) }),
  arbitrationKing: ({ node, summons }) => bindArbitrationKing(node.data, summons.slice(0, 2), summons.slice(2)),
  fallen({ node, summons, context }) {
    const speed = context.fallenSummonEventSpeed;
    if (speed === undefined) throw new EnemyBindingError('ENEMY_FALLEN_EVENTS', node.id, '亚婆离缺少破胞分生速度');
    return { profiles: fallenProfiles(node.data, summons[0]!), opening: fallenOpening(node.data, summons[0]!, speed) };
  },
  pamKing({ node, summons, context }) {
    if (!context.pamEvents) throw new EnemyBindingError('ENEMY_PAM_EVENTS', node.id, '帕姆王缺少会场事件');
    return pamKingWave(node.data, summons[0]!, context.pamEvents, node.slot);
  },
  hearse({ node, summons, proxy }) {
    if (proxy?.slot === undefined || proxy.relations?.hpOwner !== node.id ||
        proxy.relations.actionFollower?.entity !== node.id)
      throw new EnemyBindingError('ENEMY_HEARSE_LINK', node.id, '天谴之矛缺少代理的共享 HP 或关联行动');
    return hearseEncounter(node.data, proxy.data, summons[0]!, node.slot!, proxy.slot, node.data.id,
      { entity: node.data.id, interval: proxy.relations.actionFollower.interval });
  },
};

export const enemyRegistry = Object.freeze({
  has: (id: number) => enemyCatalog.get(id) !== undefined,
});

export function bindEnemyWave(occurrences: readonly EnemyOccurrence[], context: EnemyWaveContext = {}) {
  const nodes = new Map<string, Node>();
  const capacity = context.enemyCapacity ?? 5;
  for (const occurrence of structuredClone(occurrences)) {
    const { id, data, slot } = occurrence;
    if (!id || nodes.has(id)) throw new EnemyBindingError('ENEMY_OCCURRENCE_ID', id, '敌方 occurrence ID 为空或重复');
    const binding = enemyCatalog.get(data.monsterId);
    if (!binding)
      throw new EnemyBindingError('NO_ENEMY_PROFILE', id, `未注册敌方行为 ${data.monsterId}`);
    if (slot !== undefined && (!Number.isInteger(slot) || slot < 1 || slot > capacity))
      throw new EnemyBindingError('ENEMY_SLOT', id, `敌方站位 ${slot} 超出容量 ${capacity}`);
    const key = encodeURIComponent(id);
    nodes.set(id, { ...occurrence, binding, data: context.namespace === undefined ? { ...data, id } : {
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
    const { id, slot, relations, binding } = node;
    if (slot !== undefined && binding.occupiesFormation !== false) {
      if (occupied.has(slot)) throw new EnemyBindingError('ENEMY_SLOT_CONFLICT', id, `敌方站位 ${slot} 重复`);
      occupied.add(slot);
    }
    const expected = binding.summons ?? [];
    const summons = relations?.summons ?? [];
    if (expected.length !== summons.length || summons.some(target => !expected.includes(linked(node, target).data.monsterId)))
      throw new EnemyBindingError('ENEMY_SUMMON', id, '召唤关联与敌方行为要求不符');
    const proxy = relations?.proxy;
    if (proxy && (binding.proxy === undefined || linked(node, proxy).data.monsterId !== binding.proxy))
      throw new EnemyBindingError('ENEMY_PROXY', id, '敌方行为不支持此在场代理');
    for (const target of [...summons, ...(proxy ? [proxy] : [])]) {
      if (target === id || dependents.has(target))
        throw new EnemyBindingError('ENEMY_RELATION_OWNER', id, `敌方关联 ${target} 存在多个来源或自引用`);
      dependents.set(target, id);
    }
    if (relations?.markPartner) {
      const other = linked(node, relations.markPartner, binding.markPartner);
      if (binding.markPartner === undefined || slot === undefined || other.slot === undefined ||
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
  // Retain the compiled rule identity even when the wave supplies its own
  // occurrence links. Both can affect the replay independently.
  const waveKey = inputFingerprint({ ordered, capacity });
  const entities: EntityDefinition[] = [];
  const profiles = new Map<string, EntityProfile>();
  const opening: Step[] = [];
  function register(profile: EntityProfile) {
    const node = ordered.find(candidate => candidate.data.id === profile.id);
    const id = node ? enemyProfileId(node.data) : profile.id;
    if (profiles.has(id)) throw new EnemyBindingError('ENEMY_PROFILE_ID', id, '重复敌方绑定 Profile');
    profiles.set(id, { ...profile, id, inputKey: inputFingerprint({ binding: waveKey, profile: profile.inputKey }) });
  }

  for (const node of ordered) {
    const { data, slot, relations, binding } = node;
    if (binding.factory === 'member') {
      if (!dependents.has(node.id)) throw new EnemyBindingError('ENEMY_RELATION', node.id, '敌方从属行为缺少来源');
      continue;
    }
    if (binding.requiresSlot && slot === undefined)
      throw new EnemyBindingError('ENEMY_ENCOUNTER_SLOT', node.id, '遭遇的主实体缺少初始站位');

    const encounter = factories[binding.factory]({
      node, context,
      summons: (binding.summons ?? []).map(expected => summon(node, expected).data),
      partner: relations?.markPartner ? linked(node, relations.markPartner, binding.markPartner).data : undefined,
      proxy: binding.proxy === undefined ? undefined : linked(node, relations?.proxy, binding.proxy),
    });
    if (encounter.entities) entities.push(...encounter.entities);
    else if (slot !== undefined) {
      const hp = data.phases?.slice(1).map(phase => phase.hp);
      entities.push({ ...enemyDefinition(data, slot), ...(hp?.length ? { phaseHp: hp } : {}),
        ...(binding.natural === false ? { natural: false } : {}),
        ...(relations?.hpOwner ? { hpOwner: linked(node, relations.hpOwner).data.id } : {}),
        ...(relations?.actionFollower ? { actionFollower: {
          interval: relations.actionFollower.interval, entity: linked(node, relations.actionFollower.entity).data.id,
        } } : {}),
      });
    }
    encounter.profiles.forEach(register);
    if (encounter.opening) opening.push(...encounter.opening);
  }
  return { entities: entities.sort((a, b) => a.slot - b.slot || a.id.localeCompare(b.id, 'en')), profiles: [...profiles.values()],
    opening, enemyData: ordered.map(({ data }) => ({ ...data, id: enemyProfileId(data) })) };
}
