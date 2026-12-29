# 与 Simulator 现行规格的差异

对照 `aefcf6de9a06a550fe0629e23a328bdd79cddd99` 的设计、已提交源码和回归。带有同名文件未提交改动的工作区只用于辨认是否混淆基线；以下代码位置按提交内行号。应用本报告时保留每个已确认用例和其规则身份。

| 议题 | 现行规格与实现 | 4.8 配置或实机证据的适用边界 | 后续需用的验证 |
| --- | --- | --- | --- |
| 请求家族及分级 | `src/battle/runtime.ts` L193、1813–1815：`phaseChange → reaction → chain → standard → afterUltimate`，同级按 `sequence`。`action-order.md` 按边界、资格、工程优先级选择 | **结构差异。** 上游至少有 Action/Ability 两组键、回调 `Priority`、条件改键、阶段映射以及待用 Ability 门控。工程层级能覆盖已有对照，缺从上游键到统一等级的全量对应 | 保留 `sourceKind`、原始键、字段存在性、重映射适用阶段、回调/请求序号和真正启动边界，等证据表支持跨家族比较后再提实现方案。 [入口索引](entry-index.md#附加的比较输入与优先级作用域) |
| 追击对普通终结技及获授回合 | `battle-runtime.md` 和 `runtime-decisions.md` 的追击先行主要有姬子和风堇组合；引擎以机制优先登记 | **适用范围差异。** 同一个 `AvatarInsertAttackSelf` 可由多个事件产生，追击的请求任务与目标/资格并不统一。风堇与昔涟的可见顺序对比不能固定 `Character_ChainSkill` 的全局位次 | 同窗记录两者是否均可启动。测同键三件追击、B 等待时 C 新生、昔涟的 `PendingInsertAbilityPriority=Highest` 和头像时差。 [实验 1、2、5](experiments.md) |
| 真珠、再现、小伊卡、德谬歌 | `pearl.ts` L170–171 为 `standard`、`retain`；`seele.ts` L47 为 `standard/actionEnd/cancel`，自动归刃另有 `extraAction/retain`；`hyacine.ts` L309 为 `chain/exclusive`；`cyrene.ts` L160、219 给德谬歌手动回合和故事 `chain` | **结构差异和未决映射。** 真珠及基础再现省略 `InsertActionPriority`，不能由此证明 `standard`；小伊卡、德谬歌的部分路径都显式 `Character_ChainSkill`，路径的 prepare、目标和发生阶段不同；故事还有省略优先级的原生请求。真珠授予和自然拉条分开，清理回调不能证明普遍跨波保留 | 带上源任务分支和请求身份，比较回合计时和同窗释放选择。用实际四欢愉阵容验证真珠，风堇组合留在规格的合成对照中 |
| 终结技取得执行权与支付 | 回合后停点、同窗接受多笔、请求被选中后目标窗口保留执行权、合法目标确认时扣能是 `action-order.md` 和 `battle-runtime.md` 的工程接口，`runtime.ts` L1751 起提交开始和费用 | **待证细节。** `WaitOrder/Prepare`、事件计数、技能费用字段和角色特殊资源支持分阶段概念，不能精确对齐同一提交中的扣费或全部输入接受时点。显式的 `CanInsertUltraSkill`、部分 Ultra 的 `PendingInsertAbilityPriority`、自动入口说明机制之间需保留差异 | 用同一目标集交换 U1/U2 接受顺序与后置请求，记录目标确认前后能量；等实际线索再研究多请求重选/退还 |
| 连续执行保护与作用域 | 已提交 Runtime L1795–1815 包括物理攻击、exclusive 和 `deferredAttack`；匹配 `afterAttack` 的附着工作、普通开放点和 waveEnd 有各自路径。L1880 起先选可执行实体，否则取消当前边界的老候选 | **适用范围差异。** OBS-AS-001 支持逻辑攻击保护；Archer 连发明确配允许 Ultra，子技能 OneMore 另有接口。原生是否统一把所有暂失资格条目立即取消、保留失败边界或按机制重试仍未知 | 捕获保护开始/结束、附属任务、正式发行和恢复父位置。显式区分当前无合法目标、永久失效、计划重发和单次事件去重 |
| 阶段恢复与阈值反击 | `phaseChange` 在合法边界先选择；`arbitration-king.ts` L103 将阈值技列为 `reaction/actionEnd`；回归先预约 U、两段打完、王棋反击再 U | **有配置链、比较尚待证。** `MonsterChangePhase`、`MonsterInsertAttackSelf`、`MonsterChangeState` 与条件覆盖明确不同。目标进入 Limbo 的资格阻挡本身就能解释某些顺序，王棋测试是工程 witness | 用目标仍有效的终结技或追击做同边界对照，记录部件清理、相位写入、恢复 HP 和出手；必要时按条件状态检查铁墓改键。 [王棋回归](../../../tests/integration/arbitration.test.ts) |
| 自然 AV 同值与连续两动 | `action-order.md` 规定精确 AV、拉条批次偏序、同值延续与自然动作的世代；敌方后续行动附属同一父回合，第一动结束开放边界 | **范围差异。** 星期日 `After`、Hearse link 和神君计时转独立请求给出局部原生结构。没有证据将自然批次、起始建立顺序或显示 AV 推广为插入同级决定键；DoT 轮限及其他 BattleEvent 也需按其载体核对 | 固定精确同刻条件，独立交换自然拉条与预约，确认敌方第二动的父回合身份及倒计时的作用域 |
| 阿哈时刻和支援 | 场景 E 已有场地、阿哈和波次的模拟器处理，王棋 Profile 登记可操作 60051 | **结构差异。** 上游有 `GlobalModifyInsertAbilityPriority` 及 reset、阶段开始/重启 Action、暂停期间资格谓词，另有动态 `TurnInsertAssistantAbility`；它们与普通队列的竞争规则缺实机 | 优先测旧请求是否被重映射、晚请求是否重发，以及 60051 申请和实际执行是否占独立窗口 |

目前能确认的是配置接口比现行五级模型更细，以及若干已有人工个案限定了可见顺序。尚无同版本、同窗口且两侧均合格的反例，足以据此改动某条已确认的排序。优先后续取证是扩展可观察的请求来源、阶段和资格元数据；保持现有生产行为，等同条件下的实机差分确认后另开实施任务。
