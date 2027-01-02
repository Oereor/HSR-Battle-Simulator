# Phase 7.5 接续入口

在 cc0a966 上完成 [十批迁移](MIGRATION-MATRIX.md)，正式目录 31/31 个 MonsterID、6/6 个辅助事件。覆盖范围与现有已接入阶段一致。亚婆离等范围限制见 [裁决与边界](OPEN-QUESTIONS.md)。未提交、未推送。

- 维护 src/battle/profiles/rules/enemies 下的 JSON，入口通过 createRuleEnemy 装配。common 提供共享行为，目录 enemy-catalog.ts 声明拓扑。正式场景和历史场景均通过薄接口调用同一批声明，不需要生成器。共用文件的批次同步切换。
- 新敌人先从 [上游证据](AI-EVIDENCE.md) 的锁定提交与实际实例出发。十份批次审计记录配置指针与迁移前问题。结合 [决策语义](AI-MODEL.md)、[引擎能力](ENGINE-GAPS.md) 和 [正式规格](../phase-7.3/SPEC.md) 阅读生产实现。
- 现行规则身份为 dsl-runtime-2.3、endgame-node-12、arbitration-node-6。先构建再执行跨进程 Replay。原始版本仅用于对应构建。勿重写历史身份、录像或合法输入。
- [行为修正](BEHAVIOR-DIFFS.md) 包含首动与二动、横扫回退、准备标志、胚芽状态和护盾裁决。[验收报告](VALIDATION.md) 记录全部检查、固定六场差分、可复用脚本和环境限制。
