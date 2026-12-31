# C · 事件目录与执行时序

沿用 [版本](../SOURCES.md)。[217 个 Event 值](../statistics/events.tsv)、[独立 On* 键](../statistics/struct.tsv)、[代表坐标](../evidence/C.tsv)。以下次数统计显式 Event 字段的出现，结构均 Confirmed；执行解释另行评级。样本覆盖活动与角色，不能假设活动细则适用于全部常规战斗。

## C-001 先识别注册位置

35,486 处 Event 中，35,483 处属于 _CallbackList 下的 216 种事件。另三处同名音频事件，包括幻胧的 LevelAudioTrigger，归入表现。只搜 On 前缀又会漏掉 CheckParamFlagCallBack 的 15 处。回调 1,537 处带显式 Priority，OnEnterBattle 同时见 -90 和 999999。High confidence：保留回调归属、局部优先级和上下文。Unknown：缺省值、升降序、同值平局及监听注册快照。对照异速入场增益与快照读取，交换站位并观察首动数值，避免将行动队列优先级套用到回调。参见 tests/unit/battle-runtime.test.ts:57–80。

## C-002 监听范围和上下文

85 种 OnListen 共 8,607 处，去掉 Listen 后仅 41 种能找到同名普通事件。OnListenAfterSkillUse 375 处，样例同时出现 ParamEntity 与 Caster；普通 OnAfterSkillUse 759 处，样例也引用 ParamEntity。因此以是否出现该参数区分广播的判据为 Contradicted。OnListenTurnEnd 样例同时访问持有者、事件实体列表和参数，另有 OnActionEnd。Hypothesis：监听入口可跨实体过滤，作用范围由入口和谓词共同决定。Unknown：是否含自身及召唤物、同一动作是否双派发。让同一被动持有者、队友、忆灵依次施放，按行动末和回合末分别计数。模拟器 src/battle/runtime.ts:843–850 的派发集合仅为对照。

## C-003 生命周期及实体边界

OnBeforeWaveMonster 的样例移除 Caster 上的状态；另有 OnWaveMonster。OnListenCharacterCreate、OnBeforeDying、OnBeingLimbo、OnListenCharacterDie、OnListenCharacterEscape、OnMonsterPhaseChanged 均有独立记录。阶段变化样例比较动态值后创建 BattleEvent。High confidence：波次清理、暂时不可选、死亡、离场和阶段切换需独立观察。Unknown：是否互斥，及阶段切换时旧状态何时失效。tests/unit/battle-runtime.test.ts:31–56,151–199 覆盖共享血量、濒死后攻击收尾和主从清理。以同一多段攻击分别耗尽普通敌人和多阶段代理，观察后续选取与击杀触发，避免仅看血条。

## C-004 技能、攻击、命中和伤害

技能入口之外，存在 OnBeforeHit（215，样例直接 ModifyDamageData）、OnBeforeHitAll（892）、OnAfterHit、OnAfterAttack、OnAfterAttackEnd 以及罕见的 OnAttackerPrepareDamageData（6）。High confidence：伤害修正可以依附于命中上下文。Unknown：All 是全目标、全段还是不同监听范围，两个攻击后事件的顺序也不能由后缀推定。src/battle/runtime.ts:1442–1447,1627 对比逐目标与攻击收尾；tests/unit/battle-runtime.test.ts:125–150 验证逐目标决策。固定技能，交叉改变目标数与命中段数，记录可见被动计数、逐段数值和攻击收尾触发。

## C-005 插入请求、执行与中止

OnInsertAbilityAbort 的 FightFest 样例比较动态值后写两个动态值。进阶希儿 OnInsertActionStart 比较参数字符串后也写动态值。另有 OnListenInsertAbilityFinish 与 OnInsertActionFinish。High confidence：中止可伴随状态修订，不能当作无副作用的丢弃。Unknown：两类插入是否一一关联、谁先结束。与 A 的 OnInsertAbort 任务字段分开记录。既有 [调度审计](../../action-scheduling-audit/decisions.md) 区分接受输入、建请求、资格与执行，tests/unit/battle-scheduler.test.ts:135–162,183–257 涵盖保留、逻辑连续攻击与等待。令已预约技能在末段命中前后失去合法目标，观察资源、关联状态和后续行动；当前测试不证明上游的同优先级顺序。

## C-006 状态与资源变化

OnStack 8,652 处，OnModifierOnStack 256，OnListenModifierOnStack 222。最后一类样例同时使用 ParamEntity、ParamEntity2 和 ModifierOwnerEntity，条件成功后 AddModifier 和 SetDynamicValue。另见 OnCreate、OnDestroy 与 OnModifierAdd、OnModifierRemove。High confidence：区分状态自身回调与外部变化通知有必要。Unknown：达到上限时是否发送，重施是否触发销毁。对照 B-002，依次首次、未满、满层重施及驱散，比较层数、剩余时间与旁观者收益。

OnListenBpChange 的样例先判队伍后读取变量，另有 OnListenHPChange 与 OnEnergyPointChange。Hypothesis：资源通知可携带来源上下文，不能仅凭名称将 Bp 或 SP 绑定至模拟器指定资源。比较封顶前后相同回复，区分尝试与实际增量。tests/unit/battle-runtime.test.ts:222 起的能量提交测试仅限定本地扣费边界。
