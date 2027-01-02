import { relicSetId } from './profiles/resolve-properties.js';
import { inputFingerprint } from './replay-identity.js';
import { createStatSeedFromPropertyContributions } from '../stat/database-seed.js';
import { statKeys, whiteStatKeys } from '../stat/types.js';
import { composeEquipment, coneIsEligible } from './profiles/equipment.js';
import { withAbilityTargets, withEnemyAbilityTargets } from './profiles/ability-targets.js';
import type { PlayerData, ServantData } from './scene-types.js';
import type { BattleDefinition, EntityDefinition, EntityProfile, Step } from './types.js';

export interface OpeningPart {
  readonly phase: 'initialize' | 'start' | 'enter';
  readonly priority?: number;
  readonly steps: readonly Step[];
}

export interface CharacterDefinition {
  readonly trackEnergyOverflow?: boolean;
  readonly observeTargets?: boolean;
  readonly openingRules?: import('./opening.js').TechniqueRules;
  readonly entryParts?: (choice: OpeningChoice, build: PlayerData, servant?: ServantData, worldLevel?: number) => readonly OpeningPart[] | undefined;
  readonly avatarId: number;
  readonly form: number;
  readonly maxSupportedEidolon?: number;
  readonly profiles: (build: PlayerData, servant: ServantData | undefined, worldLevel?: number) => readonly EntityProfile[];
  readonly passive?: (build: PlayerData, servant: ServantData | undefined) => readonly Step[];
  readonly technique?: (build: PlayerData, servant: ServantData | undefined, target?: string) => readonly Step[];
  readonly attack?: (build: PlayerData, servant: ServantData | undefined) => readonly Step[];
  readonly enter?: (build: PlayerData, servant: ServantData | undefined, worldLevel?: number) => readonly Step[];
}

export class ProfileRegistry {
  private readonly characters = new Map<string, CharacterDefinition>();

  constructor(definitions: readonly CharacterDefinition[],
    readonly verify?: (build: PlayerData, servant?: ServantData) => PlayerData) {
    for (const definition of definitions) {
      const key = `${definition.avatarId}/${definition.form}`;
      if (this.characters.has(key)) throw new Error(`重复角色定义 ${key}`);
      this.characters.set(key, Object.freeze({ ...definition,
        ...(definition.openingRules ? { openingRules: Object.freeze({ ...definition.openingRules }) } : {}),
      }));
    }
  }

  definition(avatarId: number, form: number): CharacterDefinition | undefined {
    return this.characters.get(avatarId + '/' + form);
  }

  character(build: PlayerData): CharacterDefinition {
    const key = `${build.avatarId}/${build.form}`;
    const result = this.characters.get(key);
    if (!result) throw new Error(`尚未支持角色形态 ${key}／${build.id}`);
    if (result.maxSupportedEidolon !== undefined && build.eidolon > result.maxSupportedEidolon) {
      throw new Error(`尚未支持角色星魂效果 ${build.id}／E${build.eidolon}（已实现至 E${result.maxSupportedEidolon}）`);
    }
    return result;
  }
}

export interface PartyMember {
  readonly slot: number;
  readonly build: PlayerData;
  readonly servant?: ServantData;
  readonly initialEnergy?: number;
}

export interface OpeningChoice {
  readonly starter?: string;
  readonly actor: string;
  readonly kind: 'passive' | 'equipment' | 'technique' | 'attack' | 'entry';
  readonly target?: string;
}

export interface SceneComposition extends Omit<BattleDefinition, 'entities' | 'profiles' | 'opening'> {
  readonly party: readonly PartyMember[];
  readonly enemies: readonly EntityDefinition[];
  readonly enemyProfiles: readonly EntityProfile[];
  readonly opening?: readonly OpeningChoice[];
  readonly fieldOpening?: readonly Step[];
  readonly fieldEntry?: readonly (OpeningPart & { readonly label: string })[];
}

function normalizedBuild(input: PlayerData): PlayerData {
  const pieceCounts = new Map<number, number>();
  const occupied = new Set<number>();
  for (const relic of input.relics) {
    if (!Number.isInteger(relic.type) || relic.type < 1 || relic.type > 6 || occupied.has(relic.type)) {
      throw new Error(`遗器部位无效或重复 ${input.id}／${relic.type}`);
    }
    if (!/^\d{5}$/.test(relic.tid)) throw new Error(`遗器 ID 无效 ${input.id}／${relic.tid}`);
    occupied.add(relic.type);
    const set = relicSetId(relic.tid);
    if (set === undefined) throw new Error(`遗器 ID 无效 ${input.id}／${relic.tid}`);
    pieceCounts.set(set, (pieceCounts.get(set) ?? 0) + 1);
  }
  const relicIds = new Set(input.relics.map(relic => relic.tid));
  const traceIds = new Set(input.traces.filter(point => point.rawLevel > 0).map(point => point.pointId));
  const equippedCone = String(input.lightCone?.id ?? '');
  const eligible = coneIsEligible(input);
  const properties = input.properties.filter(({ source, sourceId }) => {
    if (source === 'lightConeAbility') return eligible && sourceId === equippedCone;
    if (source === 'lightCone') return sourceId === equippedCone;
    if (source === 'trace') return traceIds.has(sourceId);
    if (source === 'relicMain' || source === 'relicSub') return relicIds.has(sourceId.split(':')[0] ?? '');
    if (source === 'relicSet') {
      const [set, required] = sourceId.split(':');
      return (pieceCounts.get(Number(set)) ?? 0) >= Number(required);
    }
    return true;
  });
  const relicSets = input.relicSets.map(set => ({ ...set, count: pieceCounts.get(set.id) ?? 0 }));
  for (const [id, count] of pieceCounts) {
    if (count > 1 && !relicSets.some(set => set.id === id)) {
      throw new Error(`缺少已激活遗器套装数据 ${id}／${input.id}`);
    }
  }
  return { ...input, properties, relicSets };
}

function validateBuild(build: PlayerData): void {
  if (!build.id || !Number.isInteger(build.level) || build.level < 1 ||
      !Number.isInteger(build.promotion) || build.promotion < 0 || build.promotion > 6 ||
      !Number.isInteger(build.eidolon) || build.eidolon < 0 || build.eidolon > 6) {
    throw new Error(`角色养成无效 ${build.id}`);
  }
  if (build.lightCone && (!Number.isInteger(build.lightCone.rank) ||
      build.lightCone.rank < 1 || build.lightCone.rank > 5)) throw new Error(`光锥叠影无效 ${build.id}`);
}

export function composeBuild(registry: ProfileRegistry, input: PartyMember, worldLevel?: number, observeTargets = false) {
  if (worldLevel !== undefined && (!Number.isSafeInteger(worldLevel) || worldLevel < 0 || worldLevel > 6)) {
    throw new Error('均衡等级无效');
  }
  // Profiles capture build and servant data before a runtime exists.
  const member = structuredClone(input);
  const normalized = normalizedBuild(member.build);
  validateBuild(normalized);
  const definition = registry.character(normalized);
  const data = registry.verify?.(normalized, member.servant) ?? normalized;
  const equipment = composeEquipment(data);
  const builtProfiles = definition.profiles(data, member.servant, worldLevel);
  const profiles = observeTargets || equipment.some(behavior => behavior.observeTargets)
    ? builtProfiles.map(profile => withAbilityTargets(profile, data, observeTargets)) : builtProfiles;
  if (!profiles.some(profile => profile.id === data.id)) throw new Error(`角色 Profile 缺失 ${data.id}`);
  const energy = data.energyMax === undefined ? {} : {
    energyMax: data.energyMax, initialEnergy: member.initialEnergy ?? data.energyMax / 2,
  };
  const white = new Set<string>(whiteStatKeys);
  const zero = { mode: 'split' as const, convertible: 0, converted: 0 };
  const defaults = Object.fromEntries(statKeys.filter(key => !white.has(key)).map(key => [key, zero]));
  const entity: EntityDefinition = {
    id: data.id, name: data.name, profile: data.id, team: 'ally', slot: member.slot, avatarId: data.avatarId,
    path: data.path, element: data.element, level: data.level, ...energy,
    ...(definition.trackEnergyOverflow ? { trackEnergyOverflow: true } : {}),
    stats: { ...defaults, ...createStatSeedFromPropertyContributions(data.id, data.properties).stats },
  };
  function openingSteps(choice: OpeningChoice): readonly Step[] {
    switch (choice.kind) {
      case 'passive': return definition.passive?.(data, member.servant) ?? [];
      case 'equipment': return equipment.flatMap(behavior => behavior.opening ?? []);
      case 'entry': return definition.enter?.(data, member.servant, worldLevel) ?? [];
      case 'technique':
        if (definition.technique) return definition.technique(data, member.servant, choice.target);
        break;
      case 'attack':
        if (definition.attack) return definition.attack(data, member.servant);
        break;
    }
    throw new Error(`尚未支持开场操作 ${data.id}／${choice.kind}`);
  }
  function entryParts(choice: OpeningChoice): readonly OpeningPart[] {
    return definition.entryParts?.(choice, data, member.servant, worldLevel) ?? [{
      phase: choice.kind === 'passive' || choice.kind === 'equipment' ? 'initialize' : 'enter',
      steps: openingSteps(choice),
    }];
  }
  return {
    entity,
    inputKey: inputFingerprint({ avatarId: data.avatarId, form: data.form, level: data.level,
      promotion: data.promotion, eidolon: data.eidolon, ranks: data.ranks, ...(data.exRanks ? { exRanks: data.exRanks } : {}), lightCone: data.lightCone,
      relics: data.relics, sets: data.relicSets.filter(set => set.count > 0).map(set => ({
        id: set.id, bonuses: set.bonuses.filter(b => b.required <= set.count),
      })), skills: data.skills, ascension: data.ascension, traces: data.traces.map(t => [t, data.traceParameters[t.pointId]]),
      servant: member.servant }),
    profiles: profiles.map(profile => profile.id === data.id
      ? { ...profile, behaviors: [...(profile.behaviors ?? []), ...equipment] } : profile),
    entryParts,
    opening: (choice: OpeningChoice) => entryParts(choice).flatMap(part => part.steps),
  };
}

export function composeScenario(registry: ProfileRegistry, scene: SceneComposition): BattleDefinition {
  const { party, enemies, enemyProfiles, opening, fieldOpening, fieldEntry, ...rules } = scene;
  if (party.length < 1 || party.length > 4) throw new Error('初始队伍须有 1 至 4 名角色');
  const duplicates = [
    party.map(member => member.slot), party.map(member => member.build.id), party.map(member => member.build.avatarId),
  ] as const;
  if (party.some(({ slot }) => !Number.isInteger(slot) || slot < 1 || slot > 4) ||
      duplicates.some(keys => new Set<number | string>(keys).size !== keys.length)) {
    throw new Error('编队角色或站位无效');
  }
  const observeTargets = party.some(member => registry.character(member.build).observeTargets);
  const members = party.toSorted((a, b) => a.slot - b.slot).map(member => composeBuild(registry, member, scene.worldLevel, observeTargets));
  const defaultOpening = members.flatMap(({ entity }): OpeningChoice[] => [
    { actor: entity.id, kind: 'passive' }, { actor: entity.id, kind: 'equipment' }, { actor: entity.id, kind: 'entry' },
  ]);
  const parts = (opening ?? defaultOpening).flatMap(choice => {
    const member = members.find(({ entity }) => entity.id === choice.actor);
    if (!member || (choice.target !== undefined && !members.some(({ entity }) => entity.id === choice.target))) {
      throw new Error(`开场操作的角色或目标缺失 ${choice.actor}／${choice.target ?? ''}`);
    }
    const declared = member.entryParts(choice);
    return declared.filter(part => part.steps.length).map(part => ({ ...part, label: `${choice.actor}／${choice.kind}` }));
  });
  // Only compare callbacks with configured priorities. Preserve opaque operations in their original slots.
  const callbacks = [...(fieldEntry ?? []), ...parts.filter(part => part.phase === 'enter')];
  const ranked = callbacks.filter(part => part.priority !== undefined).sort((a, b) => a.priority! - b.priority!);
  let rank = 0;
  const steps = [
    ...parts.filter(part => part.phase === 'initialize'),
    ...parts.filter(part => part.phase === 'start'),
    ...callbacks.map(part => part.priority === undefined ? part : ranked[rank++]!),
  ].map(({ label, steps }) => ({ kind: 'call' as const, label, steps }));
  return {
    ...rules, inputKey: inputFingerprint({ scene: scene.inputKey, builds: members.map(m => m.inputKey),
      opening: (opening ?? defaultOpening).map(({ actor, kind, target }) => ({ actor, kind, target })) }),
    entities: [...members.map(member => member.entity), ...enemies],
    profiles: [...members.flatMap(member => member.profiles),
      ...(observeTargets ? enemyProfiles.map(withEnemyAbilityTargets) : enemyProfiles)],
    opening: [...(fieldOpening ?? []), ...steps],
  };
}
