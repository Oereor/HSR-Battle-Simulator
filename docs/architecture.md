# 引擎架构

项目使用严格 TypeScript 和 Node.js ES modules。战斗运行与源数据编译有各自入口。 [运行方法](../README.md) · [Hardening 决策](hardening/architecture-decisions.md)

| 模块 | 职责 |
| --- | --- |
| [model.ts](../src/model.ts) | 类型化配置 IR、BattleState、输入与事件契约。 |
| [state.ts](../src/state.ts) | 实体定义索引、生成、实例身份和移除。 |
| [scheduler.ts](../src/scheduler.ts) | 排队请求、顺序、资格及抢占策略、自然候选。 |
| [actions.ts](../src/actions.ts) | 技能与目标合法性、可复现费用报价及可用输入。 |
| [execution.ts](../src/execution.ts) | 指令、任务及事件帧和可读的结算边界。 |
| [runtime.ts](../src/runtime.ts) · [extensions.ts](../src/extensions.ts) | RNG、诊断、上下文、解析器、作用域、任务注册表及扩展协议。 |
| [events.ts](../src/events.ts) | 事件身份、记录和订阅快照。 |
| [modifiers.ts](../src/modifiers.ts) | 状态实例生命周期、计时、叠加和所有权。 |
| [resources.ts](../src/resources.ts) · [resolution.ts](../src/resolution.ts) | 资源账本、原子交易、伤害与来源可追踪的护盾。 |
| [engine.ts](../src/engine.ts) | 协调系统与帧执行、公共战斗 API。 |
| [adapter.ts](../src/adapter.ts) · [battle-adapter.ts](../src/battle-adapter.ts) | 严格 JSON、限定符号和原创配置到战斗 IR 的转换。 |

## 领域身份

Entity Definition 可生成多个 Entity Instance。Skill 记录合法性及费用并引用 Ability。Ability Definition 可由 Skill、Task 或 Callback 启动，每次执行绑定独立参数和变量。请求有单独的排队身份和序号，已开始行动获取 Action ID。Turn、Action、Skill、Ability Execution、Attack 与 Hit 分别发布生命周期事件。

Modifier Definition 描述状态规则和钩子。实例持有独立身份、持有者、施加者、来源执行、所有权、层数、计时和值。Task 指定行为或控制流，Target 解析实例集合，Predicate 决定分支，Expression 产生标量。Callback 订阅事件，使用独立局部变量并通过相同的 Task 系统提交变更。结算 Hook 有显式的调整或阻止能力。

配置构建、运行上下文、结算事件和观察性轨迹采用不同生命周期。类型化数据帧保存程序和下一步，`inspectExecution()` 返回分离副本。完整存档、任意点恢复及官方内部实现仍属于未知或后续范围。 [实际战斗契约](hardening/semantic-contracts.md)
