# 断点交接

本轮研究完成。读 [总览](README.md)、[总进度](PROGRESS.md)、[报告](report.md) 及 [实验清单](OPEN-QUESTIONS.md)。先保留 OBS-701 已确认的可见顺序；旧调度审计和 H 早期进度里的肖像问题已补证。Phase 7.1 尚未启动。

- 基线不变时直接查 statistics 和 evidence；本地索引位于 test-results/battle-dsl/上游SHA/，可能被测试工具清理。按 [方法](methodology.md) 恢复。日常不用 --repeat。
- 上游变化时保留本轮基线，独立记录新 SHA、对应锁及差异，按对象身份筛出变化文件，再评估受影响证据。禁止悄然混用旧规则 Replay 与新行为。
- 新反证先记录到问题与决策，更新受影响编号、交叉审查和进度。无已分配未交付的域。当前仍需实机的事项不构成引擎修改授权。
