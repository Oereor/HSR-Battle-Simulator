import type { OpeningChoice, ProfileRegistry } from './composition.js';
import type { PlayerData } from './scene-types.js';

export interface TechniqueUse {
  readonly actor: string;
  readonly target?: string;
}
export type BattleInitiation = { readonly kind: 'entry' }
  | { readonly kind: 'attack' | 'technique'; readonly actor: string };
export interface OpeningConfiguration {
  readonly techniques: readonly TechniqueUse[];
  readonly initiation: BattleInitiation;
}

export interface TechniqueRules {
  readonly initiates?: boolean;
  readonly fieldAttack?: boolean;
  readonly requiresAttack?: boolean;
  readonly target?: 'party';
  readonly exclusiveGroup?: string;
  readonly maxUses?: number;
  readonly afterAttack?: boolean;
}

export function openingCapabilities(registry: ProfileRegistry, players: readonly PlayerData[]) {
  return players.map(player => {
    const rules = registry.character(player).openingRules;
    return { actor: player.id, avatarId: player.avatarId, rules: rules && { ...rules },
      targets: rules?.target === 'party' ? players.map(p => p.id) : [] };
  });
}
export type OpeningMember = ReturnType<typeof openingCapabilities>[number];

function record(value: unknown, keys: string[]): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).every(k => keys.includes(k));
}

// Rebuild a detached, canonical input even when called with untrusted replay JSON.
export function validateOpening(team: readonly OpeningMember[], input: unknown): OpeningConfiguration {
  if (!record(input, ['techniques', 'initiation']) || !Array.isArray(input.techniques) ||
      !record(input.initiation, ['actor', 'kind'])) throw new Error('开战配置格式无效');
  const { kind, actor } = input.initiation;
  let initiation: BattleInitiation;
  if (kind === 'entry' && !('actor' in input.initiation)) initiation = { kind };
  else if ((kind === 'attack' || kind === 'technique') && typeof actor === 'string') {
    const rules = team.find(m => m.actor === actor)?.rules;
    if (!(kind === 'attack' ? rules?.fieldAttack : rules?.initiates)) throw new Error('不支持该角色的开战方式');
    initiation = { kind, actor };
  } else throw new Error('开战方式或角色无效');
  const counts = new Map<string, number>();
  const groups = new Set<string>();
  const techniques = Array.from(input.techniques, (use: unknown): TechniqueUse => {
    if (!record(use, ['actor', 'target']) || typeof use.actor !== 'string') throw new Error('秘技操作无效');
    const member = team.find(m => m.actor === use.actor);
    if (!member?.rules) throw new Error('角色不在队伍中或秘技尚未支持');
    const { rules, actor } = member;
    const count = (counts.get(actor) ?? 0) + 1;
    if (count > (rules.maxUses ?? 1)) throw new Error('重复秘技超过支持次数');
    counts.set(actor, count);
    if (rules.exclusiveGroup) {
      if (groups.has(rules.exclusiveGroup)) throw new Error('不能同时启用互斥领域');
      groups.add(rules.exclusiveGroup);
    }
    if (rules.requiresAttack && (initiation.kind !== 'attack' || initiation.actor !== actor))
      throw new Error('此秘技需要本人场景攻击开战');
    if (rules.target) {
      if (typeof use.target !== 'string' || !member.targets.includes(use.target)) throw new Error('请选择合法秘技目标');
      return { actor, target: use.target };
    }
    if ('target' in use) throw new Error('此秘技无需目标');
    return { actor };
  });
  const attacks = techniques.filter(use => team.find(m => m.actor === use.actor)?.rules?.initiates);
  if (kind === 'technique' ? attacks.length !== 1 || attacks[0]?.actor !== actor || attacks[0] !== techniques.at(-1)
    : attacks.length !== 0) throw new Error('攻击型秘技必须作为最后一次操作并由本人开战');
  return { techniques, initiation };
}

export function openingChoices(team: readonly OpeningMember[], config: OpeningConfiguration, grouped = false): OpeningChoice[] {
  const { techniques, initiation } = config;
  const context = initiation.kind === 'entry' ? {} : { starter: initiation.actor };
  const passive = team.map(({ actor }) => ({ actor, kind: 'passive' as const }));
  const equipment = team.map(({ actor }) => ({ actor, kind: 'equipment' as const }));
  const choices: OpeningChoice[] = grouped ? [...passive, ...equipment]
    : passive.flatMap((part, i) => [part, equipment[i]!]);
  for (const { actor } of team) {
    if (initiation.kind !== 'attack' || actor !== initiation.actor) choices.push({ actor, kind: 'entry', ...context });
  }
  // Keep automatic skill uses after contact without changing the recorded player sequence.
  const uses = techniques.map(use => ({ ...use, ...context, kind: 'technique' as const }));
  const deferred = (use: TechniqueUse) => team.find(m => m.actor === use.actor)?.rules?.afterAttack;
  choices.push(...uses.filter(use => !deferred(use)));
  if (initiation.kind === 'attack') choices.push({ kind: 'attack', actor: initiation.actor });
  choices.push(...uses.filter(deferred));
  return choices;
}
