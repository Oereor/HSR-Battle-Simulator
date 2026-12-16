# 架构与正确性强化
[交付报告](report.md) · [问题清单](audits/findings.md) · [验证记录](validation-log.md) · [进度](progress.md)

从 [计划](PLANS.md) 和 [交接](handoff.md) 恢复。每个阶段更新进度与验证记录，禁止 push。

契约索引（相对 docs）：architecture.md 与 design/battle-runtime.md 定义单一提交和执行栈；design/action-order.md、runtime-decisions.md 规定自然时间、插入和执行边界；modifier-system.md、in-combat-stat.md、break-mechanism.md 规定状态时钟、面板和削韧。investigations 下 architecture-audit 与 architecture-hardening 为历史反例与裁定；energy-regeneration.md 规定能量归属，opening/report.md 定义 Schema 3，damage-expansion 与 scenario-d 保存独立录像证据。
同级 TurnBasedGameData（Config、ExcelOutput）、StarRailRes（image、icon）、HSR-Battle-Engine-Audit、HSR-Database 在场，未据此推定版本匹配。static/acheron-team-config.json 在场，旧 Enka 缺。A/B/C 的 scenarios 观测与操作在场，D 的 actions、observations、random、witness、report 在 scenario-d/video-verification，操作与约束在 scenarios。旧模拟回放在本地 .video-evidence，勿提交本地配置。
