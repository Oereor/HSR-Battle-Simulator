# Phase 7.4 六场景战斗事实差分

六场均未发现战斗事实差异。两套构建分别完成 684 个输入窗口、928 条行动记录、7123 条伤害记录、8558 条决策记录和 37879 条事件记录的逐项核对。12 次同版本严格回放全部一致，6 次向新版提交旧版回放全部被拒绝。

## 结果

表中两版数值相同。行动数含系统开场，伤害合计采用 actionHistory 各行动的 damage 之和，含双方和系统记账。它与玩家对敌的实际扣血量口径不同。展示时 AV 保留六位小数，伤害保留两位。实际比较使用原始数值，无容差。

| 场景 | 窗口 | 行动 | 伤害记录 | 决策 | 事件 | 记账伤害合计 | 终局 AV | 战技点/上限 | 波次/周期 | 终局 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| archer-moc | 78 | 87 | 168 | 215 | 1843 | 8136285.41 | 235.259793 | 1/9 | 1/1 | waveCleared |
| remembrance-moc | 119 | 173 | 1770 | 1893 | 8605 | 26374237.16 | 316.059175 | 2/5 | 2/1 | scenarioCompleted |
| acheron-moc | 190 | 261 | 928 | 1176 | 6069 | 51210401.58 | 671.014500 | 7/7 | 2/4 | victory |
| break-moc | 124 | 150 | 663 | 543 | 3332 | 36228871.19 | 598.497044 | 4/5 | 2/4 | victory |
| elation-moc | 53 | 96 | 1182 | 2234 | 5682 | 56517685.66 | 195.232608 | 8/8 | 2/0 | victory |
| remembrance-black-echo-moc | 120 | 161 | 2412 | 2497 | 12348 | 53888053.36 | 235.368026 | 3/5 | 2/1 | victory |

Archer 的单波目标到 waveCleared 为止，原记忆队以 scenarioCompleted 结束。其余四场均打完两波，节点状态 won。该结论限定于下列固定种子与验收策略，不覆盖其他 Build、历史 0T 轴或所有搜索分支。

## 复核口径

- 基线取 dist/74-baseline/headless，归档头记录 3e17059e83d02929b19b9d766934ec03b1730bb5，执行语义 dsl-runtime-2.1。候选取目标观测元数据迁移后的最终 dist/headless，执行语义 dsl-runtime-2.2。以 battleScenarios 确认两版注册列表相同。分别调用 createScenarioDefinition，在 BattleRuntime 使用 seed 1、checkpoints false 独立运行。
- 与 [六场景不变量测试](../../../../tests/integration/invariants.test.ts) 采用同一策略。Archer 与黄泉用 functional-inputs.json 的逐步选择，击破队使用 break-moc 的 play，两个记忆场景均使用 remembrance-black-echo-moc 的 play。欢愉优先首个可用终结技，否则按 enhancedSkill、enhancedBasic、skill、basic 选择合法技能，其他窗口取首项。独立核对两端实际提交的选项与终结技序列。
- 在每次 advance 返回时比较窗口类型、操作者、选项顺序、AI 与终结技候选、自然队列和剩余 AV。比较全场资源、战技点和上限、各实体生命周期、召唤关系、行动关联、HP、能量、韧性、阶段与计数器，以及按内容排序的 Modifier 来源、持有者、键、层数、寿命、参数和护盾余量。AV 同速候选按实体对齐。
- 按顺序比较行动类型、行动者、AV 及增量、各目标伤害和随机次数。逐事件比较技能、目标、类别、元素、资源和 HP 收支；逐段比较伤害种类、来源、命中目标、公式伤害及结算前后生命和韧性。比较决策的候选、选择、概率和分布。终局另核对 nodeResult。跨版比较忽略内部帧、事件 ID、任务路径、展示标签和原始 Trace 长度。
- 对每个构建单独导出 Replay，经 JSON 往返后用同版新建定义严格重放，完整历史、最终快照和导出 Replay 均以 isDeepStrictEqual 校验。另在每个场景创建初始旧版 Replay，直接交给新版原场景重放，六次均返回“回放场景、版本或执行范围不匹配”。未改写版本或转移内部 ID。

## 输入身份

各列为本次构建 Replay.version 的 inputs-2 后缀。此处保留本次实验身份，后续修改任一被绑定声明均可能改变对应值。

| 场景 | 基线 | 候选 |
| --- | --- | --- |
| archer-moc | 4e9fa4020e011f1b | 010c47c0f903ad6c |
| remembrance-moc | 28f113a06c829586 | 12784f2c264483f1 |
| acheron-moc | b173e94a471f4fde | aad12f368fe2d306 |
| break-moc | 146f9e67e5fd005f | fa597dfd56c1d4ca |
| elation-moc | 6e52f0d691c94dfc | 394990efd46b00af |
| remembrance-black-echo-moc | 4010be49e2ebea32 | 9bf449b505858b79 |
