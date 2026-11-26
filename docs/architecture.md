# 引擎架构

Phase 0–5 使用严格 TypeScript、pnpm 和 Vitest。源码为纯 ES modules，战斗运行时只使用 JavaScript 标准库。命令行入口负责选取人工 fixture、运行战斗和输出 JSON。公共入口与运行示例见 [README](../README.md)。

| 模块 | 职责 |
| --- | --- |
| [model.ts](../src/model.ts) | 定义 IR、战斗状态、输入和事件载荷。配置可以用 JSON 传输。 |
| [scheduler.ts](../src/scheduler.ts) | 挑选自然行动候选，管理两类待处理请求，落实结算窗口。 |
| [runtime.ts](../src/runtime.ts) | 可复现 RNG、诊断、目标解析、谓词、表达式、作用域及类型化任务注册表。 |
| [combat.ts](../src/combat.ts) | 生命、护盾、韧性和资源交易。提交修改后返回真实差量，供引擎发布事件。 |
| [engine.ts](../src/engine.ts) | 调度与系统集成。推进显式帧，管理实体及 Modifier，检查技能合法性，分发 Callback。 |
| [synthetic.ts](../src/synthetic.ts) | 使用公共 IR 编写的人工对战及行动策略。 |

## 定义、请求和运行实例

- Entity Definition 描述可组合组件。每次生成获得新 Entity ID、独立资源池和可选行动进度，并保留定义及召唤者引用。Avatar、Monster、BattleEvent 和 Servant 共享组件接口。
- Skill Definition 描述技能类别、目标、费用及入口 Ability。Ability Definition 描述任务列表，可由 Skill、任务或 Callback 驱动。每次 Ability Execution 获得新执行 ID 和变量。
- Action Request 表示未来要处理的插入意图。启动后有独立 Action ID。自然回合由行动进度保留，可等待提交输入。
- Modifier Definition 描述叠加、寿命、属性、旗标和 Callback。Modifier Instance 保存独立 ID、所有者、来源者、来源执行、层数、寿命及变量。
- ExecutionContext 传递当前行动者、目标、来源事件和因果标识。任务帧保存任务列表及游标，事件帧保存监听器及游标。内部延续帧连接行动、技能、能力、攻击、命中和清理边界。
- Task 指定状态操作或控制流。Target 解析实例集合，Predicate 决定分支，Expression 产生标量，Template 给可复用任务列表传值。
- Event 是类型化状态或生命周期通知。Event Hook 是这类事件可触发逻辑的发布点。Callback 在独立任务帧中运行，经统一系统接口写状态。结构化轨迹和观察者接收事件副本。

## 公共运行边界

构造时复制输入配置。战斗过程中通过 `step`、`submit`、`request` 和 `cancel` 输入指令。`run` 负责循环推进，可按快照向行动选择器索取合法输入。每次读取 `snapshot`、`trace` 或 `diagnostics` 都返回副本。事件分发独立于轨迹记录。回放可使用相同配置、种子和输入序列重新执行。原生 RNG 或伤害策略由调用方负责提供可复现的行为。

前置非法输入返回诊断，调用者可以继续提交合法输入。执行错误和超预算会保留诊断以及截至错误时的状态和轨迹，并使当前实例停止推进。预算统计规则操作和帧步骤，覆盖循环 Callback、能力重入和调度循环。已提交的变更保留供诊断。

更多规则见 [战斗语义](battle-semantics.md) 与 [调度语义](scheduling.md)。
