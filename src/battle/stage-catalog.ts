import manifest from './data/stage-manifest.json' with { type: 'json' };
import arbitrationManifest from './data/arbitration-manifest.json' with { type: 'json' };
import { diagnostic, type Result, type SupportDiagnostic } from './build-contract.js';
import type { NodeObjective, NodeTimeLimit } from './node-objective.js';
import { inputFingerprint } from './replay-identity.js';
import type { EnemyData } from './scene-types.js';
import type { MocAhaData } from './profiles/moc-turbulence.js';
import type { PamEvents } from './profiles/pam-king.js';
import type { StageTiming } from './timeline.js';

/** Static content and provenance before any occurrence-level scaling. */
export type EnemyCatalogData = Pick<EnemyData,
  'id' | 'monsterId' | 'name' | 'rank' | 'initialAgRatio' | 'resistances' | 'debuffRes' | 'weaknesses' | 'skills'> & {
  readonly templateId: number;
  readonly base: Readonly<Pick<EnemyData, 'hp' | 'atk' | 'def' | 'spd' | 'toughness' | 'effectRes'>>;
  readonly variant: Readonly<Partial<Record<'hardLevelGroup' | 'eliteGroup' | 'hpRatio' | 'hpDelta' |
    'atkRatio' | 'atkDelta' | 'defRatio' | 'defDelta' | 'spdRatio' | 'spdDelta' | 'toughnessRatio' | 'toughnessDelta', number>>>;
  readonly source: Readonly<Record<string, unknown>>;
};

export interface StageKey {
  readonly mode: 'moc' | 'moc-tierce' | 'arbitration';
  readonly season: number;
  readonly floor: number;
  readonly node: number;
  readonly stageId: number;
}

export interface StageEffectConfig {
  readonly id: number;
  readonly name: string;
  readonly ability: string;
  readonly params: readonly number[];
  readonly source: readonly string[];
}

export interface StageOccurrence {
  readonly occurrenceId: string;
  readonly wave: number;
  readonly monsterId: number;
  readonly slot?: number;
  readonly summonerOccurrenceId?: string;
  readonly hpOwnerOccurrenceId?: string;
  readonly markPartnerOccurrenceId?: string;
  readonly actionFollower?: { readonly occurrenceId: string; readonly interval: number };
  readonly data: EnemyData;
  readonly context: Readonly<Record<string, unknown>>;
}

interface StageSource extends StageKey {
  readonly floorId: number;
  readonly capacity: number;
  readonly level: number;
  readonly hardLevelGroup: number;
  readonly eliteGroup?: number;
  readonly type?: 'knight' | 'king' | 'hard-king';
  readonly name?: string;
  readonly timing?: StageTiming;
  readonly timeLimit?: NodeTimeLimit;
  readonly effects?: readonly StageEffectConfig[];
  readonly quadrantOptions?: readonly StageEffectConfig[];
  readonly rage?: { readonly firstCycle: number; readonly increment: number };
  readonly fallenSummonEventSpeed?: number;
  readonly pamEvents?: PamEvents;
  readonly activityDefaults?: { readonly invasionLevel: 1 | 2 | 3; readonly supportLevel: 1 | 2 | 3;
    readonly elationBaseSpeed: number };
  readonly waves: readonly (readonly {
    readonly occurrenceId: string;
    readonly monsterId: number;
    readonly slot: number;
    readonly position: number;
  }[])[];
  readonly occurrences: readonly StageOccurrence[];
  readonly environment: {
    readonly eventId: number;
    readonly buffId: number;
    readonly ability: string;
    readonly params: readonly number[];
    readonly aha?: MocAhaData;
  };
  readonly source: Readonly<Record<string, unknown>>;
}

export interface StageProfile extends StageSource {
  readonly objective: NodeObjective;
  readonly diagnostics: readonly SupportDiagnostic[];
}

export type StageSelection = StageKey | number;

const sources = [...manifest.stages, ...arbitrationManifest.stages] as unknown as readonly StageSource[];
const byId = new Map(sources.map(source => [source.stageId, source]));
const enemyData = new Map(([...manifest.enemies, ...arbitrationManifest.enemies] as unknown as readonly EnemyCatalogData[])
  .map(entry => [entry.monsterId, entry]));
const dataVersion = inputFingerprint(manifest);
const arbitrationVersion = inputFingerprint(arbitrationManifest);

function provenance(selection?: StageSelection) {
  const source = byId.get(typeof selection === 'number' ? selection : selection?.stageId ?? 0);
  const data = source?.mode === 'arbitration' ? arbitrationManifest : manifest;
  return { identity: data === arbitrationManifest ? arbitrationVersion : dataVersion,
    gameVersion: data.gameVersion, upstreamCommit: data.upstreamCommit, databaseCommit: data.databaseCommit,
    ...(source?.type === undefined ? {} : { type: source.type }) };
}

function keyOf(stage: StageKey): StageKey {
  const { mode, season, floor, node, stageId } = stage;
  return { mode, season, floor, node, stageId };
}

function lookup(stage: StageSelection): Result<StageProfile> {
  const id = typeof stage === 'number' ? stage : stage?.stageId;
  const source = id === undefined ? undefined : byId.get(id);
  if (!source || (typeof stage !== 'number' &&
      (source.mode !== stage.mode || source.season !== stage.season || source.floor !== stage.floor || source.node !== stage.node))) {
    return { ok: false, diagnostics: [diagnostic({ key: 'stage', version: manifest.gameVersion },
      'invalid', 'UNKNOWN_STAGE', 'stage', String(id), '该版本目录中找不到对应关卡')] };
  }
  const objective: NodeObjective = { kind: 'complete-waves', waves: source.waves.length, timeLimit: source.timeLimit ?? { kind: 'none' } };
  const key = { key: String(source.stageId), version: provenance(source.stageId).gameVersion };
  const diagnostics: SupportDiagnostic[] = [];
  if (source.stageId === 30126122) diagnostics.push(diagnostic(key, 'partial', 'STAGE_MECHANISM',
    'stage.waves[1]', 5034010, '亚婆离第二阶段入场后的完整机制尚未实现'));
  return { ok: true, diagnostics, value: structuredClone({ ...source, objective, diagnostics }) };
}

export const stageCatalog = Object.freeze({
  identity: dataVersion,
  gameVersion: manifest.gameVersion,
  upstreamCommit: manifest.upstreamCommit,
  databaseCommit: manifest.databaseCommit,
  provenance,
  keys: (): readonly StageKey[] => sources.map(keyOf),
  enemyData: (monsterId: number): EnemyCatalogData | undefined => {
    const entry = enemyData.get(monsterId);
    return entry && structuredClone(entry);
  },
  lookup,
});

export type StageCatalog = typeof stageCatalog;
