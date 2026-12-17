# Scenario E 当前交接

2026-12-17 已恢复。main 代码检查点 95932d0，未 push。4321c02 第一波、ad3d0f8 帕姆王、95932d0 共享阿哈和双波集成。旧三项失败已修复。默认种子 84 次合法输入到第二波第二阶段胜利，序列化重放一致，终局拒绝额外输入。仅功能验证。

上次 pnpm test 69 文件 622 项及 lint、typecheck、check:architecture、check:assets 通过。本次 git diff --check 和 pnpm exec vitest run tests/unit/elation-scenario.test.ts tests/unit/pam-labor.test.ts tests/unit/elation-enemies.test.ts tests/integration/invariants.test.ts 通过（4 文件 28 项）。

实际站位为银狼LV.999 / 火花 / 星神★阿哈 / 真珠。赛期 1037/5612/30127123。恢复时核对 git status -sb、git log -5 --oneline，保留 .gitignore 和所有已有修改。

## 证据与数据

- 4.7.0 TurnBasedGameData commit `957e082a26122ad5a9f41d7b7746a363c7fcef25`。
- Gluttony 证据详见 `mechanics/gluttony.md`。链为 `ChallengeMazeConfig 5612 → MazeBuff 3034003`（`StageAbilityBeforeCharacterBorn`，参数 `[0.65,0.3,0.5,1,0.5]`）`→ ChallengePeakBattle_GluttonyAbility_LV3 → MCommon_Gluttony_LV3`。Stage Invasion 参数另为 `[0.6,0.8,1,3,1.44]`，不可混读。
- 角色/提取/敌方报告分别见 `mechanics/data.md`、`mechanics/{silver-wolf-lv999,sparxie,pearl,aeon-aha,equipment,enemies}.md`。
- 帕姆王两阶段 AIFlag/OneMore 决策表已补在 `mechanics/enemies.md`。OneMore 与 Runtime extraActionTurn 的边界等价尚待合成验证。
- 维护者已确认核心 ELA-D013：普攻 ToMonster，战技 ToPlayer 回复战技点；ELA-D014 实机观察确认多目标普攻每个目标受 2% 最大生命真伤，例子 26186。Runtime 按 attackEnded 所有有效目标分别附伤、每回调只授予一次笑点。特殊行动及同一技能跨多个 attack boundary 的消费次数仍待证。没有收到录像文件。
- 维护者确认 ELA-D015：30150 场地阿哈与共享欢愉阿哈是同一行动条单位。`scene.ts` 已将 30150 createBreakTurbulence 场地反应技能合并到唯一共享 Profile，Opening 只生成一个 `aha`。并发时序仍待合成验证。见 `mechanics/turbulence.md`。
- Enka 私有输入 `static/sw999-team-config.json` 被忽略且不可提交。
- 无实机录像，本轮只做配置研究、实现和功能验证。

## 最新检查点（覆盖上文旧步数及待验证项）
main 从 3fb5778 继续，E6.3 D017–018 已实现，E6.4 e854ea0 已验证。保留原 .gitignore 修改，未 push。默认 87 步双波胜利，pnpm test 631 项通过，无已知失败。恢复命令 pnpm exec vitest run tests/unit/gluttony.test.ts tests/integration/invariants.test.ts。下项 E7.3 显示灰血和阈值，补浏览器用例。见 mechanics/gluttony.md、Q7。未完成项仍按 PLANS 与 TASK 验收。
