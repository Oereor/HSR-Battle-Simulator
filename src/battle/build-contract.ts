import type { PlayerData, ServantData, RelicInstance } from './scene-types.js';

export const buildVersion = '4.7.0/player-1';

export type SupportStatus = 'full' | 'partial' | 'unsupported' | 'invalid'
export interface SupportDiagnostic {
  readonly key: string;
  readonly status: SupportStatus;
  readonly code: string;
  readonly path: string;
  readonly contentId: string;
  readonly version: string;
  readonly affectsResult: boolean;
  readonly reason: string;
  readonly remedy: string;
}
export type Result<T> = { ok: true, value: T, diagnostics: readonly SupportDiagnostic[] }
  | { ok: false, diagnostics: readonly SupportDiagnostic[] }
export interface NormalizedCharacterBuild {
  readonly key: string;
  readonly version?: string;
  readonly avatarId: number;
  readonly form: number;
  readonly level: number;
  readonly promotion: number;
  readonly eidolon: number;
  readonly exRankIds: readonly number[];
  readonly traces: PlayerData['traces'];
  readonly lightCone?: { id: number, level: number, promotion: number, rank: number };
  readonly relics: readonly RelicInstance[];
}
export type PartyConfiguration = readonly {
  slot: number, build: NormalizedCharacterBuild
}[]
export interface ResolvedCharacterBuild {
  readonly player: PlayerData;
  readonly servant?: ServantData;
  readonly levels: readonly { skillId: number, raw: number, delta: number, effective: number, source: string }[];
  readonly inputKey: string;
}
export type ProgressionResolver = (input: NormalizedCharacterBuild,
  worldLevel?: number) => Result<ResolvedCharacterBuild>

export function diagnostic(input: Pick<NormalizedCharacterBuild, 'key' | 'version'>, status: SupportStatus,
  code: string, path: string, contentId: string | number, reason: string, remedy = '核对配置或补充对应版本的机制支持'): SupportDiagnostic {
  return { key: input.key, status, code, path, contentId: String(contentId), version: input.version ?? buildVersion,
    affectsResult: status !== 'full', reason, remedy };
}

export function supportStatus(diagnostics: readonly SupportDiagnostic[]): SupportStatus {
  return (['invalid', 'unsupported', 'partial'] as const).find(s => diagnostics.some(d => d.status === s)) ?? 'full';
}
