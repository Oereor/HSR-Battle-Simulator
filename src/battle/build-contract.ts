import type { PlayerData, ServantData, RelicInstance, SkillData } from './scene-types.js';

export const buildVersion = '4.7.0/player-1';

export type SupportStatus = 'full' | 'partial' | 'unsupported' | 'invalid'
export interface SupportDiagnostic {
  key: string
  status: SupportStatus
  code: string
  path: string
  contentId: string
  version: string
  affectsResult: boolean
  reason: string
  remedy: string
}
export type Result<T> = { ok: true, value: T, diagnostics: readonly SupportDiagnostic[] }
  | { ok: false, diagnostics: readonly SupportDiagnostic[] }
export interface NormalizedCharacterBuild {
  key: string
  version?: string
  avatarId: number
  form: number
  level: number
  promotion: number
  eidolon: number
  exRankIds: readonly number[]
  traces: PlayerData['traces']
  lightCone?: { id: number, level: number, promotion: number, rank: number }
  relics: readonly RelicInstance[]
}
export type PartyConfiguration = readonly {
  slot: number, build: NormalizedCharacterBuild
}[]
export interface ResolvedCharacterBuild {
  player: PlayerData & { ascension?: readonly SkillData[] }
  servant?: ServantData
  levels: readonly { skillId: number, raw: number, delta: number,
    effective: number, source: string }[]
  inputKey: string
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
