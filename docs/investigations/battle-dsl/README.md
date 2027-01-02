# Phase 7.0 · Battle DSL

当前实现见 [Phase 7.5 敌方迁移](phase-7.5/HANDOFF.md)、[Phase 7.4 玩家侧全实体迁移](phase-7.4/README.md)、[Phase 7.3.1 数值聚合与护盾](phase-7.3.1/README.md)、 [Phase 7.3 完整实体迁移](phase-7.3/README.md) 与 [DSL v2 规格](phase-7.3/SPEC.md)。

后续研究见 [Phase 7.1 战斗语义验证](phase-7.1/README.md)，含跨波恢复、状态重施、目标与 Replay 对照。

本地上游 4.8.0 静态研究。目标是为独立声明式 Profile 与自研引擎提供可验证的机制规格。阶段已交付，未知运行语义留作实验。

首先阅读 [研究结论](report.md)、[普查](census.md)、[分类目录](taxonomy.md) 和 [引擎差距](engine-gap-analysis.md)。维护者补充的缇宝实测已收录在 [OBS-701 与待验证队列](OPEN-QUESTIONS.md)。

[来源](SOURCES.md) · [方法与复现](methodology.md) · [决策](DECISIONS.md) · [进度](PROGRESS.md) · [交接](HANDOFF.md) · [工具](../../../scripts/research/battle-dsl/scan.mjs)

|领域|研究|定位|
|---|---|---|
|A|[技能、能力与任务](domains/A-skill-ability-task.md)|[证据](evidence/A.tsv)|
|B|[状态与属性](domains/B-modifier-property.md)|[证据](evidence/B.tsv)|
|C|[事件与时序](domains/C-event-timing.md)|[证据](evidence/C.tsv)|
|D|[条件与目标](domains/D-predicate-target.md)|[证据](evidence/D.tsv)|
|E|[表达式与模板](domains/E-expression-template.md)|[证据](evidence/E.tsv)|
|F|[通用战斗操作](domains/F-battle-operations.md)|[证据](evidence/F.tsv)|
|G|[AI 与特殊实体](domains/G-ai-entities.md)|[证据](evidence/G.tsv)|
|H|[引擎和历史证据](domains/H-engine-audit.md)|[证据](evidence/H.tsv)|

交叉审查覆盖 [AE](reviews/AE.md)、[BC](reviews/BC.md)、[DG](reviews/DG.md)、[CF](reviews/CF.md)、[FH](reviews/FH.md)。
