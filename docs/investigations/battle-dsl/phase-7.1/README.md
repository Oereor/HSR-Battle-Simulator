# Phase 7.1 · 战斗语义验证

[规格](SEMANTICS.md) · [跨波专题](WAVES.md) · [观察](OBSERVATIONS.md) · [假设](HYPOTHESES.md) · [实验](EXPERIMENTS.md) · [决策](DECISIONS.md) · [未决问题](OPEN-QUESTIONS.md) · [验证](PROGRESS.md) · [交接](HANDOFF.md)

**核心结果**。可观察的跨波结算和原请求存续必须分开。自研真我之诗在有、无旧请求两条路径都能完成一次射箭。对照 4.8.0 配置，显式重试、层数重查和重选可以并存。现有证据尚不能把所有追击统一设为保留。赐福完全刷新也不能唯一确定状态实例身份。

|方向|研究|证据|复现|
|---|---|---|---|
|跨波与来源|[A1](WAVES.md)|[W](evidence/waves.tsv)|[SIM-W1](PROGRESS.md)|
|边界与收尾|[A2](domains/A.md)|[A](evidence/A.tsv)|[A](progress/A.md)|
|状态与监听|[B](domains/B.md)|[B](evidence/B.tsv)|[B](progress/B.md)|
|目标与搜索|[C](domains/C.md)|[C](evidence/C.tsv)|[C](progress/C.md)|

基线 HSR-Battle-Simulator `71a93f8de9d5a7389019d37b961f2b9f471c6c13`，TurnBasedGameData `dde48a7383175f4f12782d145f57c3054d3a5c93`，4.8.0，与仲裁锁、[上期来源](../SOURCES.md)一致。上期 d0fbb22 至本期基线 src、tests 无差异。使用本地 Git、既有索引和局部配置，未重做全量普查。TSV 行号从 1 开始，指针按 RFC 6901，A 表引用上期证据时相对本阶段根目录。实机版本未知，不能混用配置版本。
