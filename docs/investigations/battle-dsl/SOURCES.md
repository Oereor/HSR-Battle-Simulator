# 基线

HSR-Battle-Simulator d0fbb22c3f58fcbcad17e918edf9927bb95bcf96。相邻 TurnBasedGameData dde48a7383175f4f12782d145f57c3054d3a5c93，4.8.0，与 scripts/arbitration.lock.json 及 Phase 6.4 一致。历史 4.7.0 的 957e082a26122ad5a9f41d7b7746a363c7fcef25 单独标注。两仓启动时工作树干净。
## 扫描环境与数据选择

Windows，Node.js v24.21.0，使用 Git 本地对象。最终主扫描时间为 2026-12-31T11:48:22.415Z 至 11:49:01.231Z。上游版本标识 OSPRODWin4.8.0_D17736805_A17718909_L17718909。扫描身份与 20 张表的完整文件名主干见 [summary](statistics/summary.json)，表路径为 ExcelOutput/主干.json。

七个目录均递归，含非战斗、活动、历史变体和布局，见 [普查](census.md)。Excel 选择依据为 scripts/player-skills.mjs、scripts/data/generate-phase-six-four.mjs 及既有角色、装备、关卡审计的关联对象。Avatar 系列表核对技能、等级、行迹、星魂、LD 和忆灵链接；EquipmentSkillConfig 与 RelicSetSkillConfig 核对装备入口；Monster 系列核对模板、技能及特殊变体；StageConfig、BattleEventConfig 和 SummonUnitData 核对关卡、事件与单位边界。未纳入全库文本、试用表及其他模式表。历史证据只按原记录引用。

## 验证记录

三项合成扫描测试通过；全量重算一致。回读类型、事件、键的代表坐标以及研究 TSV，H 索引另查文件和行号。定向回归命令如下。首次跳过构建时 Phase 6.4 独立子进程读到 endgame-node-8，输入为 endgame-node-8-profiles-6.4。按以下顺序 10 文件 153 项均通过。未运行整套 CI。
    node node_modules/typescript/bin/tsc -p tsconfig.build.json && node node_modules/vitest/vitest.mjs run tests/unit/battle-runtime.test.ts tests/unit/battle-scheduler.test.ts tests/unit/damage.test.ts tests/unit/energy.test.ts tests/unit/damage-presentation.test.ts tests/unit/solver-driver.test.ts tests/unit/phase-six-two-acheron.test.ts tests/acheron.test.ts tests/integration/portable-replay.test.ts tests/integration/phase-six-four.test.ts --maxWorkers=2
