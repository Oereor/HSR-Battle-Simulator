# 架构

[Phase 7.0 引擎映射](../engine-gap-analysis.md) 与 [7.1 语义](../phase-7.1/SEMANTICS.md) 是复用边界。入口和调用关系分开建模。所有实现模块位于 [battle/dsl](../../../../src/battle/dsl)。

1. ast 和 builders 描述普通数据。schema 负责递归结构，validation 先建立冻结快照，再校验声明图并计算 inputKey。词典按 ID 索引，引用只在当前 Profile 内解析。
2. adapter 将声明包装成 EntityProfile 或附加 Behavior。技能使用引擎的资格、候选、目标事实、支付和执行入口。绑定不会改写全局注册表。
3. evaluate 只访问 Context 和 BattleView。interpreter 对每条任务生成延迟 compute，交给引擎的帧和随机窗口。effects、modifier 和 request 只构造引擎已有的操作，trigger 通过 Hooks 连接解释器，避免运行时循环依赖。
4. 解释器的局部帧在运行中的 compute 内创建。每次调用有自己的 locals、只读 params 和共享的入口计数预算。分支结束只回写已有局部键。上下文快照不持有可变的 Runtime 或战斗状态。
5. 身份计算包含语义版本、完整声明和绑定。相同装配定义可重建 Replay 与 Solver 前缀。包入口导出构造器、编译、适配、类型和 DslError。核心引擎不导入 DSL。

## 引擎调整

- counter.initial 提供首次写入前的默认值。同批写入两次时，第二次从第一次写入的结果继续累加，资源事件记录实际差值。
- 请求可选 dedupeKey，原子去重后才分配序号。targetPolicy 附在每次请求上，避免把旧目标写入共享 Skill。目标检查仍调用 skillTargets 和 skillEligible。
- Listener.onceStepsPerAttack 仅对非空后续步骤声明限次，复用攻击级占用集合。已有同步响应限次保留原义。
- Modifier.clearOnFinalWave 用于终波待办。先处理清波反应与过期请求，再移除标记并派发移除事件。中途重新出现敌方时退出清波。普通状态和资源不参与该清理。
- 可选 originPath 记录最近的解释任务或监听，用于排查执行预算耗尽。
