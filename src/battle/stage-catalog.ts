import manifest from './data/stage-manifest.json' with { type: 'json' };
import { diagnostic, type Result, type SupportDiagnostic } from './build-contract.js';
import type { NodeObjective } from './node-objective.js';
import { inputFingerprint } from './replay-identity.js';
import type { EnemyData } from './scene-types.js';
import type { MocAhaData } from './profiles/moc-turbulence.js';
import type { PamEvents } from './profiles/pam-king.js';

/** Static content and provenance before any occurrence-level scaling. */
export type EnemyCatalogData = Pick<EnemyData,
  'id' | 'monsterId' | 'name' | 'rank' | 'initialAgRatio' | 'resistances' | 'weaknesses' | 'skills'> & {
  readonly templateId: number;
  readonly base: Readonly<Pick<EnemyData, 'hp' | 'atk' | 'def' | 'spd' | 'toughness' | 'effectRes'>>;
  readonly variant: Readonly<Partial<Record<'hardLevelGroup' | 'eliteGroup' | 'hpRatio' | 'hpDelta' |
    'atkRatio' | 'atkDelta' | 'defRatio' | 'defDelta' | 'spdRatio' | 'spdDelta' | 'toughnessRatio' | 'toughnessDelta', number>>>;
  readonly source: Readonly<Record<string, unknown>>;
};

export interface StageKey {
  readonly mode: 'moc' | 'moc-tierce';
  readonly season: number;
  readonly floor: number;
  readonly node: number;
  readonly stageId: number;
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
  readonly eliteGroup: number;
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

const sources = manifest.stages as unknown as readonly StageSource[];
const byId = new Map(sources.map(source => [source.stageId, source]));
const enemyData = new Map((manifest.enemies as unknown as readonly EnemyCatalogData[]).map(entry => [entry.monsterId, entry]));
const dataVersion = inputFingerprint(manifest);

const goal = (stage: StageSource): NodeObjective => {
  if (stage.mode === 'moc-tierce') return { kind: 'unsupported', reason: 'Tierce 单节点目标仍待裁定' };
  return { kind: 'complete-waves', waves: stage.waves.length, timeLimit: { kind: 'none' } };
};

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
  const objective = goal(source);
  const key = { key: String(source.stageId), version: manifest.gameVersion };
  const diagnostics = objective.kind === 'unsupported'
    ? [diagnostic(key, 'unsupported', 'STAGE_OBJECTIVE', 'stage.objective', source.stageId, objective.reason)] : [];
  if (source.stageId === 30126122) diagnostics.unshift(diagnostic(key, 'partial', 'STAGE_MECHANISM',
    'stage.waves[1]', 5034010, '亚婆离第二阶段入场后的完整机制尚未实现'));
  return { ok: true, diagnostics, value: structuredClone({ ...source, objective, diagnostics }) };
}

export const stageCatalog = Object.freeze({
  identity: dataVersion,
  gameVersion: manifest.gameVersion,
  upstreamCommit: manifest.upstreamCommit,
  databaseCommit: manifest.databaseCommit,
  keys: (): readonly StageKey[] => sources.map(keyOf),
  enemyData: (monsterId: number): EnemyCatalogData | undefined => {
    const entry = enemyData.get(monsterId);
    return entry && structuredClone(entry);
  },
  lookup,
});

export type StageCatalog = typeof stageCatalog;
