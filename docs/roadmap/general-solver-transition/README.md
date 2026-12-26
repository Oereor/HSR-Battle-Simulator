# General Solver Transition

目标是让合法养成、自由编队和关卡选择独立组合，手动模拟与自动求解共用同一套战斗规则。Phase 0 只交付审计和设计。

从 [进度](progress.md)、[基线](baseline.md)、[决策](decisions.md) 和 [实施计划](PLANS.md) 恢复工作。

## 审阅入口

当前规则与支持范围见 [Phase 6.1 交付](phase-six-one.md)、[21 张光锥叠影矩阵](audits/phase-six-one-equipment.md) 和 [Phase 6.2 既有角色审计与补齐计划](phase-six-two-plan.md)。长夜、死龙和旧轴重投见 [Phase 5.2](phase-five-two.md)。维护者实机复现的漆黑残响 12-2 0T 及原始产物见 [Phase 5.1 验收及实验](phase-five-one.md)。

Phase 4 的维护者验收见 [Phase 4R 最终验收](phase-four-remediation.md#4r4-正式用户流程)，Phase 5 的求解器与初始结果见 [Phase 5 实验](phase-five-experiments.md)。历史阶段保留 [Phase 1](phase-one.md)、[Phase 2](phase-two.md)、[Phase 3](phase-three.md) 和 [Phase 4 原交付](phase-four.md)。当前行为以版本化实现和 [验证记录](validation-log.md) 为准。首次阅读可从 [22 项发现](audits/findings.tsv)、[总体设计](design/target-architecture.md)、[接口草案](design/interfaces.md) 和 [裁定清单](maintainer-questions.md) 开始。

|领域|报告与结构化依据|目标设计|
|---|---|---|
|历史|[原问题复核](audits/historical-findings.md)|[分层验收](design/acceptance-strategy.md)|
|A|[实例化](audits/A-character-instantiation.md) · [历史 18 个形态及附属单位](audits/character-support.tsv) · [Phase 6.1 扩充](phase-six-one.md)|[养成管线](design/progression-pipeline.md)|
|B|[数据与装备](audits/B-progression-equipment.md) · [装备与效果档](audits/equipment-support.tsv)|[数据共享](design/progression-pipeline.md)|
|C|[敌方与关卡](audits/C-enemy-stage.md) · [既有敌方条目](audits/enemy-support.tsv) · [六预设](audits/scenario-matrix.tsv) · [v4.8 异相仲裁三关](../../investigations/phase-six-three-arbitration.md)|[关卡组装](design/enemy-stage-composition.md)|
|D|[配置与回放](audits/D-runtime-replay.md)|[统一配置](design/battle-configuration-replay.md)|
|E|[求解基础](audits/E-solver-readiness.md)|[决策与搜索](design/solver-runtime.md)|
|F|[展示缺口](audits/F-ui-playback.md)|[播放游标](design/ui-playback.md)|
|G|[结构审计](audits/G-repository-structure.md) · [831 项文件](audits/repository-inventory.tsv)|[整理方案](design/repository-layout.md)|

## 阶段索引

[PLANS](PLANS.md) 依次列出 Phase 1 养成实例、2 敌方与关卡、3 整理、4 自由配置与播放、5 有限预算求解和 6 按批扩充。阶段交接先读 [handoff](handoff.md)。TSV 中的状态限于每行声明的范围，空缺证据不视为通过。

[Phase 2 交付](phase-two.md) 说明关卡目录、通用装配入口和四个节点的正式结果限制。
