# HSR-Battle-Simulator · Engine Foundation

## 任务目标

重新启动 HSR-Battle-Simulator 项目，构建一个独立、确定性、数据驱动、可测试的 HSR 战斗模拟引擎地基。

本阶段目标不是复现大量真实游戏角色，而是建立能够表达复杂战斗机制的公共领域抽象和执行系统。

参考研究资料：

- https://github.com/Oereor/HSR-Battle-Engine-Audit
- 本仓库已有的 docs/investigations/ 及其他历史研究资料。
- 本地 TurnBasedGameData，请在你的工作目录下通过 `../TurnBasedGameData/` 访问。

保留已有研究文件，不要丢弃历史研究成果。

官方 dump 只能提供配置结构和部分行为证据。对于无法恢复的运行时实现，应设计我们自己的明确、可测试、可替换的模拟规则，不得将自行设计的模型宣称为官方真实实现。

## 技术栈

优先使用 TypeScript strict mode、pnpm、Vitest。

构建纯 headless battle engine，不依赖 SvelteKit、React、DOM 或其他 UI 框架。

如现有项目存在需要保留的技术栈约束，先调查并记录。

本任务只允许修改 HSR-Battle-Simulator 仓库。其他项目、研究仓库和 dump 数据均为只读参考资料。

所有联网命令通过本地代理 127.0.0.1:7890。

## 阶段 0：架构与语义规范

首先阅读现有研究资料，建立：

- docs/architecture.md
- docs/battle-semantics.md
- docs/scheduling.md
- docs/assumptions.md
- PLAN.md
- PROGRESS.md

明确区分：

- Entity Definition 与 Entity Instance；
- Skill 与 Ability；
- Action Request 与 Ability Execution；
- Modifier Definition 与 Modifier Instance；
- Turn、Action、Attack、Hit；
- Task、Predicate、Target、Expression；
- Event Hook、Callback 与观察性日志；
- 自然行动、额外行动和追加能力。

记录哪些规则有 dump 证据，哪些来自游戏观察，哪些是当前模拟器自行采用的设计。

不要试图在缺乏证据时恢复官方引擎的具体内部实现。

## 阶段 1：Engine Kernel

实现基础战斗状态和确定性执行环境。

至少包括：

- BattleState；
- Entity ID 和运行时实例身份；
- Avatar、Monster、BattleEvent、Servant 等可区分的实体类型；
- 可组合的生命值、属性、资源、技能及行动进度组件；
- Battle Clock；
- 可注入、可复现的随机数发生器；
- 结构化诊断；
- BattleEventScheduler。

Scheduler 应明确区分：

1. 自然行动进度；
2. TurnInsertAction 待处理请求；
3. TurnInsertAbility 待处理请求；
4. 当前结算窗口；
5. 实际执行上下文。

采用以下初始模拟器规则：

- 追加能力请求优先于待处理额外行动；
- 额外行动优先于尚未开始技能执行的普通回合；
- 同一优先级暂按 FIFO；
- 正在执行的行为能否被抢占由明确的结算窗口决定，而不是仅由优先级决定；
- 支持请求取消、预检、激活条件及取消后的清理；
- 只有不存在阻止时间推进的请求或执行帧时，才能推进自然行动值。

以上规则中尚未经充分游戏实测验证的部分，应标注为模拟器设计假设。

不要使用任意递归深度限制来静默丢弃战斗效果。循环或执行预算异常必须产生可诊断的错误。

## 阶段 2：Ability 与 Task Runtime

建立类型化、可序列化的中间表示 IR。

实现：

- AbilityDefinition；
- SkillDefinition；
- AbilityExecution；
- ExecutionContext；
- 显式执行帧；
- Task Registry；
- Task Executor；
- Target Resolver；
- Predicate Evaluator；
- Expression Evaluator；
- 变量声明、读取、写入及作用域；
- 参数化 TaskList Template。

明确区分 TriggerAbility 与 TurnInsertAbility、TurnInsertAction。

不要让插入请求直接变成任意同步函数调用。

Expression 第一版采用自行设计的类型化 AST，不要求恢复全部官方 PostfixExpr 指令。

Task 的第一版应覆盖基本状态、资源、属性、行动、能力调用、条件分支及变量操作。

避免使用角色 ID 特判。

## 阶段 3：Modifier 与 Callback

建立统一 Modifier 系统。

运行时 Modifier Instance 至少具有：

- 独立实例 ID；
- Definition ID；
- Owner；
- Caster / Source；
- Source Execution；
- 层数；
- 生命周期；
- 行为旗标；
- 独立变量；
- Callback 注册关系。

支持基础叠加策略、刷新、移除、生命周期递减及属性修正。

使用独立 Modifier 实例表达行为限制。移除某个状态不得解除其他状态来源仍然提供的限制。

建立类型化事件契约，区分技能、攻击、命中、资源变化、状态变化、回合与插入请求生命周期。

明确规定 Callback 的优先级、分发期间的状态可见性、监听器增删规则及重入行为。

Callback 不得绕开统一战斗状态修改接口。

## 阶段 4：Combat Systems

实现基础：

- 属性系统；
- 生命值；
- 伤害；
- 治疗；
- 护盾；
- 韧性与击破接口；
- 标准能量；
- 特殊资源；
- 队伍 BP；
- 实体 BP；
- 技能费用；
- 资源交易；
- 技能合法性；
- 死亡与实体移除。

未知的完整 HSR 数值公式允许先通过简化、可替换的计算策略实现，但必须明确记录。

资源操作必须区分资源身份，不能将标准能量直接解释为特殊资源。

支付需要完整检查及明确提交边界。不要根据战斗日志反向推断费用，也不要允许支付失败后仍然发出成功消费事件。

所有涉及战斗状态的修改都应经过明确的系统接口。

## 阶段 5：Synthetic Battle 与验收

不要急于实现真实角色。

建立一组人工测试实体和 Ability、Modifier 定义，验证引擎能够通过公共抽象表达：

- 普通攻击及多段命中；
- 普通战技与终结技；
- 属性增益及持续时间；
- 行动提前；
- 额外行动；
- 追加能力；
- 独立召唤行动实体；
- 特殊资源；
- 替代支付；
- 回调触发的后续 Ability；
- 请求取消及状态清理；
- 敌方死亡及阶段变化。

构造至少一场完整的人工战斗，可通过命令行或程序接口运行。

提供结构化战斗轨迹，能够追踪 Action ID、Ability Execution ID、Event ID、Modifier Instance ID 以及父子因果关系。

日志必须是观察结果，不能反向改变战斗逻辑。

相同初始状态、随机种子和行动输入应得到一致的战斗结果。

## 测试要求

除正常路径测试外，重点建立：

- 不变量测试；
- 边界条件测试；
- 多机制组合测试；
- 调度顺序测试；
- 资源支付测试；
- 状态所有权测试；
- 回调重入测试；
- 确定性重放测试；
- 观察性模块不影响结果的测试。

尤其防止此前 feifeifox-toolbox 审计发现的架构缺陷：

- 非攻击技能发出攻击事件；
- 不同技能实例的状态相互污染；
- 技能使用自身结算后才生成的资源支付；
- 超额消费被静默截断；
- 不同状态来源相互覆盖；
- 日志类型决定资源支付；
- 公共资源接口发生语义混淆；
- 递归上限静默丢弃效果。

不要求所有实际 HSR 机制都得到验证，但必须验证自行定义的公共契约。

## 工程要求

建议按实际职责划分模块，而不是按角色组织核心引擎。

不要引入不必要的框架、复杂插件体系、大量抽象基类或完整 ECS。

使用小规模、清晰、可替换的实现。

主动使用 subagents 进行有边界的并行工作。主代理负责确定公共接口、架构一致性、跨模块集成和最终验收。

在核心接口尚未确定前，不要让多个子代理各自实现不兼容的子系统。

持续维护 PLAN.md 和 PROGRESS.md，允许在 context compaction 或额度耗尽后从 checkpoint 继续。

## 本轮不做

- Web UI；
- 全角色支持；
- 自动编队；
- 自动寻找最优排轴；
- 完整伤害公式考据；
- 完整官方 JSON 解释器；
- 全量 dump 转换；
- 完整 PostfixExpr 指令集；
- 修改 HSR-Database 或 Action Planner。

## 最终完成条件

- Phase 0–5 全部完成；
- 具有可以实际运行的 headless engine；
- 核心公共抽象已经实现，而非只有接口和占位代码；
- 至少一场人工战斗能够完整执行；
- 战斗行为由可组合的 Ability、Modifier、Task 和 Callback 表达；
- 所有新增测试通过；
- TypeScript 类型检查通过；
- 具有明确的运行及测试命令；
- 架构、语义及未验证假设得到完整记录；
- 原有研究资料得到保留。

不要在完成架构文档后提前结束任务。需要实际实现、运行、测试和审查引擎。

不要 push 或创建远程 PR。

现在开始阶段 0，并持续推进至最终验收。