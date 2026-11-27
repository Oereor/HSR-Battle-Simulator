# 战斗运行时证据登记

## 研究基线

仓库内的 Ability、表达式、复杂案例及波次调查基于 `TurnBasedGameData` 的 4.6.0 快照 `724b139d8c9c32d12552eb95745a4fee72bfe48b`。独立审计基于标记为 4.7.0 的数据修订 `2c8a218502ebfccaf6e01675b0bdf6948d723bbb`。本轮核对使用审计的本地 checkout `f94da7eecc63deff048f51f92fe8029df119812d`，以及相邻 4.7.0 dump `25cf028e97b54a640c674bd8ce0c8a4d65805c8d`。位置与计数随数据版本变动。 [Ability 调查](investigations/phase-0-combat-runtime/combat-ability-reconnaissance.md) · [独立审计](https://github.com/Oereor/HSR-Battle-Engine-Audit/blob/f94da7eecc63deff048f51f92fe8029df119812d/SUMMARY.md)

**配置证据**限于原始字段、分支、引用和可复核的静态关联。**游戏观察**注明来自既有报告或用户观察，记录可见现象。**推断**保留与同一配置相容的解释。**模拟器契约**由设计文档和人工 fixture 定义，涉及调度、上下文、资源和寿命的规则以本项目验收为准。 [架构](architecture.md) · [战斗语义](battle-semantics.md) · [调度](scheduling.md) · [假设](assumptions.md)

## 证据与实现边界

| 领域 | 配置证据与观察 | Phase 0–5 契约及待证实项 |
| --- | --- | --- |
| 实体与技能 | 丹恒配置的 `SkillList` 给出 `EntryAbility`，另有 `SkillAbilityList` 与 `SkillParam`。原始路径分别为 `Config/ConfigCharacter/Avatar/Avatar_DanHeng_00_Config.json` 与 `Config/ConfigAbility/Avatar/Avatar_DanHeng_00_Ability.json`。召唤案例提供 BattleEvent 和 Servant 的独立配置入口。 | 定义、实例和执行身份分开。召唤实例可具有独立行动进度。官方 ID 命名空间、加载覆盖、技能映射及召唤生命周期的完整规则待证实。 [实体及技能审计](https://github.com/Oereor/HSR-Battle-Engine-Audit/blob/f94da7eecc63deff048f51f92fe8029df119812d/01-entity-ability/report.md) · [召唤案例](https://github.com/Oereor/HSR-Battle-Engine-Audit/blob/f94da7eecc63deff048f51f92fe8029df119812d/07-case-studies/10-summons.md) |
| 调度与待处理请求 | 配置有 `ModifyActionDelay`、`TriggerAbility`、`TurnInsertAction`、`TurnInsertAbility`，另有队首和未使用请求查询、预检、激活和终止字段。既有案例支持零速实体可以通过显式请求行动的推断。 | 自然进度、普通子能力帧、插入行动与插入能力分别建模。追加能力优先于额外行动，额外行动优先于未开始的自然行动，同类 FIFO。抢占和推进由显式窗口决定。官方调度容器、比较法、打断点与同速排序待证实。 [资源与调度审计](https://github.com/Oereor/HSR-Battle-Engine-Audit/blob/f94da7eecc63deff048f51f92fe8029df119812d/06-resource-scheduling/report.md) · [复杂案例 §4.6、§6](investigations/phase-0-combat-runtime/complex-combat-runtime-case-studies.md) |
| 多段命中和非攻击能力 | 丹恒普攻分别配置两处 `DamageByAttackProperty` 与 `HitSplitRatio`，另有 `DamagePerformFinish` 和 `SkillPerformFinish`。风堇战技链声明 `HealHP` 与 `SkillPerformFinish`。攻击、命中和技能使用具不同的回调选择器。 | 技能开始和结束由技能流程发出，攻击和命中由对应 Task 发出。治疗可作为完整技能执行。官方攻击聚合、默认分段倍率、命中去重和结算时序待证实。 [丹恒普攻 §11](investigations/phase-0-combat-runtime/combat-ability-reconnaissance.md) · [纯治疗 §4.1](investigations/phase-0-combat-runtime/complex-combat-runtime-case-studies.md) · [Callback 审计](https://github.com/Oereor/HSR-Battle-Engine-Audit/blob/f94da7eecc63deff048f51f92fe8029df119812d/04-callback-trigger/report.md) |
| 表达式、目标、上下文 | 目标别名、成功和失败任务列表、模板实参、技能参数桥梁和分层作用域均有直接实例。分支写值后读值、循环自读改写、回调读状态支持可变槽在消费位置读取的推断。 | 使用自有类型化 AST、显式帧及作用域，模板入参与实例变量的所有权由项目定义。官方 `PostfixExpr` 指令、`Stance_One` 数值绑定、作用域默认值和快照时机待证实。 [表达式调查 §6、§9、§11](investigations/phase-0-combat-runtime/postfix-expression-dynamic-input-contract.md) · [复杂案例 §8](investigations/phase-0-combat-runtime/complex-combat-runtime-case-studies.md) |
| Modifier 与 Callback | `ReplaceByCaster`、`Multiple`、`LifeStepMoment`、独立变量和回调选择器均有配置实例。审计可定位不同状态分别供给或管理限制旗标，也可看到回调优先级和 Recall 配置。 | 保留实例 ID、所有者、来源、生命周期和每实例变量。同一限制可由多个实例提供。回调的优先级、可见性和重入遵循项目调度契约。官方刷新与回收、缺省递减时机、并发监听和 Recall 待证实。 [Modifier 调查 §8](investigations/phase-0-combat-runtime/combat-ability-reconnaissance.md) · [Modifier 审计](https://github.com/Oereor/HSR-Battle-Engine-Audit/blob/f94da7eecc63deff048f51f92fe8029df119812d/03-modifier/report.md) |
| 资源与替代支付 | 配置区分 `ModifySPNew`、`ModifySpecialSP`、`ModifyTeamBoostPoint`、`ModifyEntityBoostPoint`。费用、可用条件、变更事件和终止清理分别可见。饮月、花火、火花的案例显示不同存储和费用覆盖。 | 资源以显式身份访问。技能执行前检查整个支付计划并一次提交，技能内部产出的资源供后续执行使用。成功消费事件以提交为依据。官方替代资源分配、扣费与退款时点、资源截断和去重待证实。 [资源审计 §SCH-001–004](https://github.com/Oereor/HSR-Battle-Engine-Audit/blob/f94da7eecc63deff048f51f92fe8029df119812d/06-resource-scheduling/report.md) |
| 数值与阶段变化 | 伤害、HP、治疗、护盾和韧性具有各自配置入口。首领换相配置中可见 `SetMonsterPhase`、`TurnInsertAbility`、`Monster_ChangePhase`、设定 HP 和重置韧性。 | 通过可替换计算策略和状态系统表达伤害、回复、击破、死亡及人工阶段切换。官方公式、阈值竞争、Limbo 与动画相关的死亡提交顺序待证实。 [复杂案例 §3、§8](investigations/phase-0-combat-runtime/complex-combat-runtime-case-studies.md) · [敌方换相审计](https://github.com/Oereor/HSR-Battle-Engine-Audit/blob/f94da7eecc63deff048f51f92fe8029df119812d/07-case-studies/14-enemy-phase.md) |

## 换波与取消的证据限度

4.7.0 的 `Config/ConfigAbility/Avatar/Avatar_Seele_00_Ability.json` 中，`TurnInsertAction` 与 `ByHaveEnemyAlive` 条件任务同级，条件分支闭合后才出现请求。可见的游戏现象来自既有用户观察，击杀本波最后敌人后，行动序列上的额外行动在换波时消失。仅凭图标无法确认请求的接受状态。`Config/Level/StageCommonTemplate.json` 与公共模板分别提供等待和波次创建步骤。`MCommon_Windfury` 有 `OnInsertAbort` 后留存重试标记并在 `OnWaveMonster` 再发请求的配置。候选解释包括入口拒绝、已接受请求在启动前失效及行动上下文终止。官方回调是否执行、取消时机、跨波归属和清理机制仍待证实。验收以人工 fixture 的请求、取消和清理轨迹为准。 [波次调查 §2、§6、§10–13](investigations/wave-transition-mechanic/hsr-wave-transition-insert-action.md) · [波次证据表](investigations/wave-transition-mechanic/evidence.csv)

## 对照验收

- Phase 1 测试产生并追踪独立请求，覆盖优先级、同类 FIFO、推进窗口、取消和显式异常。
- Phase 2 测试多段攻击与纯治疗事件、独立执行变量、模板参数和条件分支，分别观察子能力与插入请求。
- Phase 3 测试多个来源持有同一限制、移除其中一个来源、寿命递减和回调增删及重入。
- Phase 4 测试资源身份、失败无部分扣费、替代方案、支付与效果的先后、死亡和实体移除。
- Phase 5 运行完整人工对战，验证需求组合、稳定的因果 ID、相同输入的重放，以及观察轨迹的有无对结果无影响。 [验收要求](spec/ENGINE_SPEC.md)
