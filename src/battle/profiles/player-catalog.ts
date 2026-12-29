import manifest from '../data/player-manifest.json' with { type: 'json' };
import phaseSixFour from '../data/player-phase-six-four.json' with { type: 'json' };
import { diagnostic, supportStatus, type NormalizedCharacterBuild, type PartyConfiguration,
  type ProgressionResolver, type ResolvedCharacterBuild, type Result, type SupportDiagnostic } from '../build-contract.js';
import { parseBuild } from '../import-local.js';
import { inputFingerprint } from '../replay-identity.js';
import { composeBuild, composeScenario, ProfileRegistry, type PartyMember, type SceneComposition } from '../composition.js';
import { openingCapabilities, openingChoices, validateOpening, type OpeningConfiguration } from '../opening.js';
import type { EntityProfile, Listener, Step } from '../types.js';
import { resolveSkills } from '../resolve-skills.js';
import { preflightEquipment, resolveProperties } from './resolve-properties.js';
import { coneFactories, setFactories } from './equipment.js';
import { characterDefinitions } from './character-definitions.js';
import { performersFor } from './performers.js';
import { elationOpening, neutral, neutralProfile } from './elation.js';
import type { BattleDefinition } from '../types.js';

const profileRegistry = new ProfileRegistry(characterDefinitions);
const identity = inputFingerprint({ ...manifest, outputs: Object.entries(manifest.outputs)
  .filter(([file]) => file.startsWith('src/')) });
export const phaseSixFourPlayerSource = {
  identity: inputFingerprint({ baseline: identity, phaseSixFour }), upstream: phaseSixFour.upstream,
};

export function usesPhaseSixFourData(input: NormalizedCharacterBuild | undefined): boolean {
  if (!input) return false;
  if (Object.hasOwn(phaseSixFour.forms, `${input.avatarId}/${input.form}`)) return true;
  const cones: Readonly<Record<number, { readonly path: string }>> = phaseSixFour.cones;
  const cone = input.lightCone && cones[input.lightCone.id];
  if (!cone) return false;
  const parsed = parseBuild(input);
  if (!parsed.ok) return false;
  const skills = resolveSkills(parsed.value);
  return skills.ok && skills.value.player.path === cone.path;
}
export const resolveCharacter: ProgressionResolver = (raw, worldLevel) => {
  const parsed = parseBuild(raw);
  if (!parsed.ok) return parsed;
  return resolveNormalized(parsed.value, worldLevel);
};

const resolveNormalized: ProgressionResolver = (input, worldLevel) => {
  if (worldLevel !== undefined && (!Number.isSafeInteger(worldLevel) || worldLevel < 0 || worldLevel > 6))
    return { ok: false, diagnostics: [diagnostic(input, 'invalid', 'WORLD_LEVEL', 'worldLevel', input.avatarId,
      '均衡等级超出范围')] };
  const skills = resolveSkills(input);
  if (!skills.ok) return skills;
  const properties = resolveProperties(input, skills.value.player.path);
  if (!properties.ok) return properties;
  const diagnostics = [...skills.diagnostics, ...properties.diagnostics];
  const player = { ...skills.value.player, ...properties.value };
  const definition = profileRegistry.definition(input.avatarId, input.form);
  if (!definition) diagnostics.push(diagnostic(input, 'unsupported', 'NO_PROFILE', 'avatarId', input.avatarId,
    '缺少该形态的行为定义'));
  else if (definition.maxSupportedEidolon !== undefined && input.eidolon > definition.maxSupportedEidolon)
    diagnostics.push(diagnostic(input, 'partial', 'EIDOLON_BEHAVIOR', 'eidolon', input.avatarId,
      '星魂行为仅验证至 E' + definition.maxSupportedEidolon));
  const source = usesPhaseSixFourData(input) ? phaseSixFourPlayerSource.identity : identity;
  const inputKey = inputFingerprint({ identity: source, input, worldLevel, ...skills.value, player });
  return { ok: true, diagnostics, value: { ...skills.value, player, inputKey } };
};

export interface PlayerCatalog {
  readonly characters: ProfileRegistry;
  readonly resolve: ProgressionResolver;
  readonly cones: typeof coneFactories;
  readonly sets: typeof setFactories;
  readonly identity: string;
}
export const playerCatalog: PlayerCatalog = Object.freeze({
  characters: profileRegistry, resolve: resolveCharacter, cones: Object.freeze(coneFactories),
  sets: Object.freeze(setFactories), identity,
});

type Member = { slot: number; input: NormalizedCharacterBuild } & ResolvedCharacterBuild;
type Prepared = { registry: ProfileRegistry; party: PartyMember[]; members: Member[] };
const trailblazer = (id: number) => id === 8006 || id === 8007 || id === 8008;

function prepare(party: PartyConfiguration, worldLevel?: number): Result<Prepared> {
  const diagnostics: SupportDiagnostic[] = [];
  const members: Member[] = [];
  if (!Array.isArray(party) || party.length < 1 || party.length > 4) return { ok: false,
    diagnostics: [diagnostic({ key: 'party' }, 'invalid', 'PARTY_SIZE', 'party', 'party', '队伍须有 1 至 4 名角色')] };
  for (const entry of party) {
    const parsed = parseBuild(entry?.build);
    if (!parsed.ok) { diagnostics.push(...parsed.diagnostics); continue; }
    const input = parsed.value;
    const slot = entry.slot;
    if (!Number.isInteger(slot) || slot < 1 || slot > 4 || members.some(m =>
      m.slot === slot || m.input.key === input.key || m.input.avatarId === input.avatarId ||
      (trailblazer(m.input.avatarId) && trailblazer(input.avatarId)))) {
      diagnostics.push(diagnostic(input, 'invalid', 'PARTY_MEMBER', 'party', input.avatarId, '站位非法或角色、配置键、站位重复'));
      continue;
    }
    const result = resolveNormalized(input, worldLevel);
    diagnostics.push(...result.diagnostics);
    if (result.ok) members.push({ slot, input, ...result.value });
  }
  members.sort((a, b) => a.slot - b.slot);
  diagnostics.push(...preflightEquipment(members));
  for (const { input } of members) {
    if (input.avatarId === 1407 && worldLevel === undefined && members.every(m => m.player.level < 80))
      diagnostics.push(diagnostic(input, 'partial', 'NEWBUD_LIMIT', 'worldLevel', 1407,
        '队伍最高等级不足 80，无法确定新蕊上限', '提供开战时的均衡等级'));
  }
  if (supportStatus(diagnostics) !== 'full') return { ok: false, diagnostics };
  // Private to this assembly. Factories see only fresh resolver output, never caller-supplied coefficients.
  const registry = new ProfileRegistry(members.map(m => profileRegistry.character(m.player)), (build, servant) => {
    const expected = members.find(m => m.player.avatarId === build.avatarId);
    if (!expected || JSON.stringify([build, servant]) !== JSON.stringify([expected.player, expected.servant]))
      throw new Error('装配期间养成数据发生变化');
    return build;
  });
  return { ok: true, diagnostics, value: { registry, members,
    party: members.map(({ slot, player, servant }) => ({ slot, build: player, ...(servant ? { servant } : {}) })) } };
}

export function instantiateCharacter(build: NormalizedCharacterBuild, slot = 1, worldLevel?: number):
Result<ReturnType<typeof composeBuild>> {
  const result = prepare([{ slot, build }], worldLevel);
  if (!result.ok) return result;
  const { registry, party, members } = result.value;
  const instance = composeBuild(registry, party[0]!, worldLevel);
  return { ok: true, diagnostics: result.diagnostics, value: { ...instance, inputKey: members[0]!.inputKey } };
}

export interface PlayerField {
  readonly profiles: readonly EntityProfile[];
  readonly opening: readonly Step[];
  readonly listeners: readonly Listener[];
  readonly entry?: SceneComposition['fieldEntry'];
  readonly providesAhaSpawn?: boolean;
}

export type PlayerScene = Omit<SceneComposition, 'party'> & {
  readonly elationBaseSpeed?: number;
  readonly openingConfiguration?: OpeningConfiguration;
  readonly composeField?: (aha?: EntityProfile) => PlayerField;
};
export function composePlayerScenario(party: PartyConfiguration, scene: PlayerScene): Result<BattleDefinition> {
  const result = prepare(party, scene.worldLevel);
  if (!result.ok) return result;
  const { members, registry, party: resolved } = result.value;
  const { elationBaseSpeed, openingConfiguration, composeField, ...stage } = scene;
  let configured: Pick<SceneComposition, 'opening' | 'configuration'> = {};
  if (openingConfiguration !== undefined) {
    const team = openingCapabilities(registry, members.map(m => m.player));
    try {
      const configuration = validateOpening(team, openingConfiguration);
      configured = { configuration, opening: openingChoices(team, configuration) };
    } catch (error) {
      return { ok: false, diagnostics: [diagnostic({ key: 'party' }, 'invalid', 'OPENING', 'opening', 'party',
        error instanceof Error ? error.message : String(error))] };
    }
  }
  const performers = performersFor(members.map(m => m.player));
  if (performers.length && scene.enemyProfiles.some(p => p.id === neutral)) return { ok: false,
    diagnostics: [diagnostic({ key: 'party' }, 'invalid', 'DUPLICATE_AHA', 'enemyProfiles', neutral, '中立阿哈重复注册')] };
  const host = performers.length ? neutralProfile(performers) : undefined;
  const field = composeField?.(host);
  const entrance = host ? elationOpening(performers, elationBaseSpeed) : [];
  const definition = composeScenario(registry, {
    ...stage, ...configured, party: resolved,
    inputKey: inputFingerprint({ stage: stage.inputKey, builds: members.map(m => [m.slot, m.inputKey]) }),
    ...(field ? {
      enemyProfiles: [...stage.enemyProfiles, ...field.profiles],
      fieldListeners: [...(stage.fieldListeners ?? []), ...field.listeners],
      ...(field.entry ? { fieldEntry: [...(stage.fieldEntry ?? []), ...field.entry] } : {}),
      fieldOpening: field.providesAhaSpawn
        ? [...field.opening, ...entrance.slice(1), ...(stage.fieldOpening ?? [])]
        : [...entrance, ...field.opening, ...(stage.fieldOpening ?? [])],
    } : host ? {
      enemyProfiles: [...stage.enemyProfiles, host],
      fieldOpening: [...entrance, ...(stage.fieldOpening ?? [])],
    } : {}),
  });
  return { ok: true, value: definition, diagnostics: result.diagnostics };
}
