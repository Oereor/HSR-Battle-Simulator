# Scenario E 当前交接

main，功能验收检查点 bfaefb9，随后仅更新报告与规格。未 push，保留原有 .gitignore。先看 [交付报告](functional-report.md)，git status -sb、git log -5、git diff，再运行 pnpm exec vitest run tests/unit/gluttony.test.ts tests/integration/invariants.test.ts。完整测试 644 项、浏览器 10 项通过。旧 Archer 差异保留。下一单元为收到实机素材后按 [观测卡](video-validation-pending.md) 做差分，优先 V20、V24–26、V29–30。目前没有 Scenario E 录像。

## 证据与数据

- 4.7.0 TurnBasedGameData commit `957e082a26122ad5a9f41d7b7746a363c7fcef25`。
- Gluttony 证据详见 `mechanics/gluttony.md`。链为 `ChallengeMazeConfig 5612 → MazeBuff 3034003`（`StageAbilityBeforeCharacterBorn`，参数 `[0.65,0.3,0.5,1,0.5]`）`→ ChallengePeakBattle_GluttonyAbility_LV3 → MCommon_Gluttony_LV3`。Stage Invasion 参数另为 `[0.6,0.8,1,3,1.44]`，P1–P5 来自 Invasion，详见 D019。
- 角色/提取/敌方报告分别见 `mechanics/data.md`、`mechanics/{silver-wolf-lv999,sparxie,pearl,aeon-aha,equipment,enemies}.md`。
- 帕姆王两阶段 AIFlag/OneMore 决策表已补在 `mechanics/enemies.md`。OneMore 与 Runtime extraActionTurn 的边界等价尚待合成验证。
- 维护者已确认核心 ELA-D013：普攻 ToMonster，战技 ToPlayer 回复战技点；ELA-D014 实机观察确认多目标普攻每个目标受 2% 最大生命真伤，例子 26186。Runtime 按 attackEnded 所有有效目标分别附伤、每回调只授予一次笑点。特殊行动及同一技能跨多个 attack boundary 的消费次数仍待证。没有收到录像文件。
- 维护者确认 ELA-D015：30150 场地阿哈与共享欢愉阿哈是同一行动条单位。`scene.ts` 已将 30150 createBreakTurbulence 场地反应技能合并到唯一共享 Profile，Opening 只生成一个 `aha`。并发时序合成测试见 e854ea0。见 `mechanics/turbulence.md`。
- Enka 私有输入 `static/sw999-team-config.json` 被忽略且不可提交。
- 无实机录像，本轮只做配置研究、实现和功能验证。
