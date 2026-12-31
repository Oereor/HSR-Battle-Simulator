# 交付状态

主 Agent 已完成初始化、扫描、交叉整合、问题归档与验收。按 ABH、CDE、FG 和 H 复审分配，空余槽位按前置成果滚动接续。八域均无交付阻塞。结论按稳定编号检索，待验证项不阻塞静态研究。

|作者与范围|成果|状态|下一步|
|---|---|---|---|
|[A](progress/A.md) 技能、能力与任务|[领域文档](domains/A-skill-ability-task.md) · [证据](evidence/A.tsv)|已交付 6 项|中止与入口|
|[B](progress/B.md) 状态与属性|[领域文档](domains/B-modifier-property.md) · [证据](evidence/B.tsv)|已交付 6 项|重施时钟|
|[C](progress/C.md) 事件与时序|[领域文档](domains/C-event-timing.md) · [证据](evidence/C.tsv)|已交付 6 项|监听重入|
|[D](progress/D.md) 条件与目标|[领域文档](domains/D-predicate-target.md) · [证据](evidence/D.tsv)|已交付 6 项|随机消耗|
|[E](progress/E.md) 表达式与模板|[领域文档](domains/E-expression-template.md) · [证据](evidence/E.tsv)|已交付 6 项|传值隔离|
|[F](progress/F.md) 通用战斗操作|[领域文档](domains/F-battle-operations.md) · [证据](evidence/F.tsv)|已交付 7 项|资源映射|
|[G](progress/G.md) AI 与特殊实体|[领域文档](domains/G-ai-entities.md) · [证据](evidence/G.tsv)|已交付 7 项|继承与离场|
|[H](progress/H.md) 引擎和历史证据|[领域文档](domains/H-engine-audit.md) · [证据](evidence/H.tsv)|已交付 12 项|同资格对照|

## 里程碑

- 2026-12-31 两仓基线核实，明确写入边界、统计接口和研究分工，初始化后启动并行研究。
- 校正 TargetAlias.Alias 的引用识别，重新扫描 8,859 个文件。索引重复计算一致。
- ABH 交付后 CDE 复核模板和监听；FG 与 H 复核目标、操作和时序。五份审查均采纳，黄泉转移坐标已补正。各 progress 的待复审记录为作者交付时快照，以本表为准。
- 维护者答复已更新 H-004 和 [OBS-701](OPEN-QUESTIONS.md)。无待答复的阻塞问题。完成 56 个领域编号、五份复核及 177 行证据（154 条上游，23 条本地）。
- 首次直接调用 Vitest 有一项独立 Replay 检查遭旧构建身份拒绝。按仓库流程重建忽略目录 dist/headless 后原组 153/153 通过。无回放或规则改动。

- 最终验收通过。重算一致，回读 1874 处上游坐标（含重复抽查），本地 23 项路径和行号存在，相对链接可达。仅新增研究文档、精简统计与脚本，上游干净。
