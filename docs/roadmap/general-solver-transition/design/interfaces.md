# TypeScript 契约草案

这是 Phase 0 接口草案，Phase 1 已实现的类型以 src/index.ts 导出为准，见[使用说明](../phase-one.md)。下面四段按顺序视作同一虚拟模块，导入路径相对 src/battle。已有类型用 type import 表示。配置和回放以 JSON 传递，Map、工厂、投影函数和运行中实例只在进程内。所有 ID 在输入时检查，不能把 TypeScript 断言当成数据校验。

## 1 · 导入与组合

```ts
import type { PlayerData, ServantData, RelicInstance, SkillData,
  EnemyData as LegacyEnemy } from './scene-types.js'
import type { BattleDefinition, EntityProfile, BattleSnapshot, EntityDefinition,
  BattleWave, Step, Listener } from './types.js'
import type { EquipmentBehavior } from './profiles/equipment.js'
import type { ProfileRegistry } from './composition.js'
import type { BattleReplay, BattleRuntime, ReplayInput } from './runtime.js'
import type { OpeningConfiguration } from './opening.js'
import type { BattleCheckpointSummary } from './inspection.js'

type SupportStatus = 'full' | 'partial' | 'unsupported' | 'invalid'
interface SupportDiagnostic {
  status: SupportStatus
  code: string
  path: string
  contentId: string
  version: string
  affectsResult: boolean
  reason: string
  remedy: string
}
type Result<T> = { ok: true, value: T, diagnostics: readonly SupportDiagnostic[] }
  | { ok: false, diagnostics: readonly SupportDiagnostic[] }
interface NormalizedCharacterBuild {
  key: string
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
type PartyConfiguration = readonly {
  slot: number, build: NormalizedCharacterBuild
}[]
interface ResolvedCharacterBuild {
  player: PlayerData & { ascension?: readonly SkillData[] }
  servant?: ServantData
  levels: readonly { skillId: number, raw: number, delta: number,
    effective: number, source: string }[]
  inputKey: string
}
type ProgressionResolver = (input: NormalizedCharacterBuild,
  worldLevel?: number) => Result<ResolvedCharacterBuild>
interface InstanceContext {
  owner: string
  slot: number
  worldLevel?: number
  build: ResolvedCharacterBuild
}
type EquipmentEntry = { kind: 'static' } | {
  kind: 'dynamic'
  create(ctx: InstanceContext, params: readonly number[]): EquipmentBehavior
}
interface PlayerCatalog {
  characters: ProfileRegistry
  resolve: ProgressionResolver
  cones: ReadonlyMap<number, EquipmentEntry>
  sets: ReadonlyMap<string, EquipmentEntry> // setId/件数阈值
}
declare function importLocal(raw: unknown): Result<{
  worldLevel?: number, entries: readonly Result<NormalizedCharacterBuild>[]
}>
```

角色库按条目保留诊断。key 在库内唯一且不含 UID，选中后作为稳定 owner，开场引用同一键。晋阶和光锥原始字段只从规范输入读。解析器绑定版本化只读表，内部构造带来源的贡献和派生系数，禁止用户填入 ResolvedCharacterBuild。普通静态档必须有显式记录。找不到条目或行为未全覆盖按[诊断规则](progression-pipeline.md)处理。

## 2 · 关卡与组装

```ts
interface EnemyData {
  monsterId: number
  templateId: number
  base: Readonly<Record<string, number>>
  skills: LegacyEnemy['skills']
  source: string
}
interface EnemyOccurrence {
  key: string
  monsterId: number
  wave: number
  role: 'initial' | 'summon'
  slot?: number
  level: number
  difficulty: number
  eliteGroup?: number
  initialAgRatio?: number
  phaseHp: readonly number[]
  stats: Readonly<Record<string, number>>
  links: Readonly<Record<string, string>>
  source: string
}
interface StageKey {
  mode: string, season: number, floor: number, node: number, stageId: number
}
interface StageProfile {
  key: StageKey
  capacity: number
  waves: readonly (readonly string[])[]
  occurrences: readonly EnemyOccurrence[]
  environment: readonly { id: string, params: readonly number[] }[]
  objective: { scope: 'node', rule: string,
    complete: boolean, cycleBudget?: number, optional: readonly string[] }
}
type EnemyFactory = (data: EnemyData, occurrence: EnemyOccurrence) =>
  Result<{ profile: EntityProfile, entity: EntityDefinition }>
interface StageCatalog {
  enemies: ReadonlyMap<number, EnemyFactory>
  stages: ReadonlyMap<string, StageProfile>
  data(id: number): Result<EnemyData>
  bind(stage: StageProfile): Result<{ waves: readonly BattleWave[],
    profiles: readonly EntityProfile[], opening: readonly Step[],
    listeners: readonly Listener[] }>
}
interface Rules {
  engine: string, upstream: string, database: string, manifest: string,
  random: string, environmentPolicy: string
}
interface BattleConfiguration {
  schema: 1
  rules: Rules
  party: PartyConfiguration
  worldLevel?: number
  stage: StageKey
  opening: OpeningConfiguration
  seed: number
  tickBudget: number
}
type Goal = 'pending' | 'won' | 'lost' | 'unsupported'
interface Session {
  definition: BattleDefinition
  stage: StageProfile
  runtime: BattleRuntime
  goal(): Goal
}
declare function assemble(config: BattleConfiguration, players: PlayerCatalog,
  stages: StageCatalog): Result<Session>
```

目录按 manifest 加载，关卡索引按 StageKey 字段顺序编码。waves 仅列初始引用，召唤在触发时用模板绑定新实例。links 按关系名引用出现键，显式区分 HP 所有者、行动关联和召唤者。旧 EnemyData 用作数值适配，不二次缩放。检查缺失、重复和冲突后将首波和后续波次送入 composeScenario。每次 assemble 新建 Runtime。goal 以该会话的已提交事实和目标评估，单节点配置无法证明跨节点目标时返回 unsupported。研究停止点不进入正式配置。

## 3 · Replay 和搜索

```ts
interface RandomEvidence {
  id: string, tick: number, options: readonly { id: string, probability: number }[],
  selected: string, roll?: number
}
interface Replay4 {
  schema: 4
  config: BattleConfiguration
  inputKey: string
  occurrences: readonly EnemyOccurrence[]
  mode: 'seeded'
  inputs: readonly { by: 'player' | 'environment', input: ReplayInput }[]
  random: readonly RandomEvidence[]
  end: Pick<BattleReplay, 'end' | 'endTrace' | 'endPosition' | 'endStatus'>
  goal: Goal
  summary: string
}
declare function restore(pack: Replay4, players: PlayerCatalog,
  stages: StageCatalog): Result<Session>
type PlayerDecision =
  | { kind: 'submit', window: string, option: string }
  | { kind: 'ultimate', actor: string, skill: string, window?: string }
  | { kind: 'pass', tick: number }
interface SearchBudget {
  ms: number, nodes: number, depth: number, branches: number,
  width: number, prefixBytes: number
}
interface SearchNode {
  prefix: Replay4
  depth: number
  score: number
}
type SearchResult = { used: SearchBudget, diagnostics: readonly SupportDiagnostic[] } &
  ({ status: 'verified', replay: Replay4 } | {
    status: 'budget' | 'exhausted' | 'unsupported' | 'cancelled' | 'error'
  })
declare function enumerate(session: Session): Result<readonly PlayerDecision[]>
declare function branch(node: SearchNode, decision: PlayerDecision): Result<Session>
declare function solve(config: BattleConfiguration, budget: SearchBudget,
  cancelled: () => boolean): Promise<SearchResult>
```

restore 与 branch 绑定同一只读目录，重新创建会话和环境驱动器。pass 仅表示此 tick 放行，实际 continue 使用窗口选项。强制输入由环境重算并核对，不由策略提供。前缀保存自己的结束位置。summary 为版本化终态摘要，不能单独证明胜利。used 记录累计时间、扩展数及其他维度峰值。正式 schema 4 先支持 seeded，观测和 steering 使用独立研究入口。旧 schema 3 不改写。

## 4 · 展示

```ts
interface PlaybackNode {
  session: string
  checkpoint: BattleCheckpointSummary
  parentAction?: string
  continuations: readonly string[]
}
declare function collect(sessionId: string, runtime: BattleRuntime,
  after?: BattleCheckpointSummary): readonly PlaybackNode[]
declare function display(session: Session, node: PlaybackNode): Result<BattleSnapshot>
```

按 trace 和原检查点顺序收取，session 与 checkpoint.id 去重。展示读取对应快照，拒绝旧会话节点。只有实时会话能消费 PlayerDecision，播放游标不改变搜索或回放状态。
