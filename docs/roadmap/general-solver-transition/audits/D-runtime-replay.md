# D · Runtime、配置与 Replay

基准 `15fc7e0c39e2391ac948a3d9ab67b19aef04c0a6`。路径从模拟器根目录起算。这里核对本地引擎契约，不据此推断客户端内部实现。

## D-01 · 已确认限制，独立组装和场景恢复采用不同输入

| 链路 | 当前行为及复核位置 | 迁移边界 |
| --- | --- | --- |
| 网页开战 | `src/app/opening.svelte.ts:8–28,73–86` 用场景选择队伍和秘技，切换场景重置 steering。返回从会话复制配置 | 队伍草稿与选关独立，预设一次填入两者 |
| 配置 | `src/battle/scene.ts:68–155,276–289` 的注册记录同时提供 players、defaultPreset、build。无场景键或开场配置时 definitionForReplay 抛错。wave-one 有单独研究入口 | 预设外置。保留场景版本适配器，不靠展示名称反查 |
| 开战 | `src/battle/opening.ts:25–100` 从角色定义取得能力，校验输入键、次数、目标、互斥、攻击者与顺序，重建脱离输入引用的对象。scene.ts:155 以 archer-moc 选择 grouped | 复用 validateOpening，复核 grouped 对被动与装备回调先后的影响，冻结旧预设语义 |
| 组装 | `src/battle/composition.ts:181–213` 校验人数、槽、build.id、avatarId，按站位排序并编排开场。接收内部 OpeningChoice，绕开场景时不能假定已做上述用户输入校验 | 正式入口先生成合法用户开场，再生成内部步骤 |
| 执行 | `src/battle/types.ts:549–572` 的 BattleDefinition 包含可执行 Profile、Step 和 Listener，configuration 仅表示开场。runtime.ts:213–242 构造状态、验证执行选项及实体绑定 | 继续当内部产物，禁止把函数闭包当 JSON 存档 |
| 命令行 | `examples/wave-one.mjs:19–59,147–172` 使用同一引擎，但帮助仅列五场景，默认独立首波，自动策略依赖场景脚本，三类停止均可成功退出 | 研究命令保持明确标签，正式命令接收统一配置和目标 |
| 会话 | `src/app/controller.svelte.ts:142–176` 重开与导入先构造再替换，保留首波隔离。按当前 definition 或注册工厂恢复 | 保留失败不覆盖原会话，增加独立配置路径 |

最小边界例为自定义 definition 不设置 scenarioKey。runtime.ts:388–393 仍能导出空键，调用方持有同定义可直接 replay，scene.ts:284–289 无法从该包独立恢复。这是公共配置缺口。Phase 1、2 建立数据和关卡身份，Phase 4 用脱离注册场景的新进程往返验证。

## D-02 · 已确认限制，位置相同不保证随机轨迹相同

- `src/battle/replay-identity.ts:4–40` 将对象键排序，保留数组顺序，忽略指定展示字段，函数用占位值。有效输入指纹包含配置、波次、队伍、战场和 inputKey。函数逻辑依赖规则版本，闭包参数依赖工厂显式绑定。此处已有身份校验。
- `src/battle/runtime.ts:108–150,388–443` schema 3 导出场景、配置、steering、版本、模式、种子、预算、结束定位和输入。按 tick 推进并逐项比较 revision、trace 计数、上下文、窗口 ID 和选项序列、终结技候选及结束位置。position 排除 rootAttack。没有内嵌完整玩家配置、独立关卡清单、随机日志或终态数值对照。
- `runtime.ts:578–609` 多选 seeded 按种子计算并在 Trace 记录 roll、分布和选中项，单选直接记录，observed 多选打开 observation。后者的 choice 无法充当玩家决策。
- 在 [E-02](E-solver-readiness.md) 的八输入前缀上，仅将导出包 seed 由 1 改为 2 并调用 BattleRuntime.replay，成功恢复，首个不同 Trace 序号为 79。窗口前的随机选中项差异数为 0，snapshot 深比较相同。说明改变输入后位置检查仍可能通过，未见同种子不确定性，也未证明该样本改变了伤害。
- `scenarios/functional.mjs:3–16` 已对合成样本比较重导出、Trace、检查点和终态。这种测试覆盖高于单次 import 内部检查。Phase 4 让便携包携带可独立核对的决策证据和终态，测试改种子、变更单次随机记录与版本错配。

## 历史边界

`docs/investigations/architecture-audit/scenario-and-replay-audit.md:3–11` 提醒区分目击与重演。现有开场已可配置，旧文对操作录制能力的描述不能直接套用。行动调度交接 `docs/investigations/action-scheduling-audit/handoff.md:3–7,24–30` 的 F v4 私有 79 输入仅属暂停前缀，v6 是当时的规则身份。当前 scene.ts:307 已为 v7。下述合成样本与历史人工验收互不替代。
