# 接续入口

Phase 7.4 完成。工作区以 3e17059 为基线，未自动提交或推送。已停在玩家侧边界。

- 从 [验收](VALIDATION.md)、[矩阵](MIGRATION-MATRIX.md)、[通用能力](ENGINE-GAPS.md)、[正式规格](../phase-7.3/SPEC.md) 和 [行为修正](BEHAVIOR-DIFFS.md) 开始。
- 直接维护 src/battle/profiles/rules 中的 JSON。角色经 createRuleCharacter 装配，装备经 compileEquipment 装配，诗篇与欢愉使用共享库。旧场景沿用同一角色目录。测试不依赖本地转换脚本。
- 先 pnpm build:headless，再运行 node node_modules/vitest/vitest.mjs run --maxWorkers=3，避免独立 Replay 进程使用旧构建。规则身份为 dsl-runtime-2.2、endgame-node-11 与 arbitration-node-5。不要重写历史归档。
- [未决边界](OPEN-QUESTIONS.md) 包括 E2 与赠诗盾倍率的拟合及既有场景限制。敌方继续使用当前实现，等待维护者另行启动 Phase 7.5。
