# Scenario E 当前交接

main，基线 eb7fa1e，本轮成果已按工作单元本地提交，未 push。实录在 ../GameVideo/MoC-SW999.mp4。两波动作索引到帧 5316 的胜利页，非全局共同见证。先按 [恢复命令](video-verification/README.md) 重验。

E15/E16 · [search-supreme.json](video-verification/search-supreme.json) 的 prefix 可由 BattleRuntime.replay 从头恢复，202 输入到帧 1464（01:00.567）第二盒结算后。父检查点 57 项和本段 7 项比较通过。不要从旧的零前沿重新枚举。Q-E003 确认配装一致及活动援助，Q-E004 确认七个累计值并补充第三盒虚数击破 5029。

Q-E005 · 两次 Supreme 分别位于第二盒前和下轮第一盒前，分裂镜头不能用于判断右敌死亡。新候选复现先天人后此刻归零，第二轮首盒前的五个累计相符。帧 1480、1544 仍各高 1，严格通过仅至 1464。单敌时无随机选敌窗口，202 输入重放会自动推进至第三盒选种，不能把自动推进区间计为通过。优先查累计精度和单击取值证据。见 [差异](video-verification/discrepancies.md)。保留旧检查点，机制变更另存，功能路径单独维护。

## 证据与数据

- 4.7.0 TurnBasedGameData commit `957e082a26122ad5a9f41d7b7746a363c7fcef25`。
- Gluttony 证据详见 `mechanics/gluttony.md`。链为 `ChallengeMazeConfig 5612 → MazeBuff 3034003`（`StageAbilityBeforeCharacterBorn`，参数 `[0.65,0.3,0.5,1,0.5]`）`→ ChallengePeakBattle_GluttonyAbility_LV3 → MCommon_Gluttony_LV3`。Stage Invasion 参数另为 `[0.6,0.8,1,3,1.44]`，P1–P5 来自 Invasion，详见 D019。
- 角色/提取/敌方报告分别见 `mechanics/data.md`、`mechanics/{silver-wolf-lv999,sparxie,pearl,aeon-aha,equipment,enemies}.md`。
- 帕姆王两阶段 AIFlag/OneMore 决策表已补在 `mechanics/enemies.md`。OneMore 与 Runtime extraActionTurn 的边界等价尚待合成验证。
- 维护者已确认核心 ELA-D013：普攻 ToMonster，战技 ToPlayer 回复战技点；ELA-D014 实机观察确认多目标普攻每个目标受 2% 最大生命真伤，例子 26186。Runtime 按 attackEnded 所有有效目标分别附伤、每回调只授予一次笑点。特殊行动及同一技能跨多个 attack boundary 的消费次数仍待证。后续已收到录像。
- 维护者确认 ELA-D015：30150 场地阿哈与共享欢愉阿哈是同一行动条单位。`scene.ts` 已将 30150 createBreakTurbulence 场地反应技能合并到唯一共享 Profile，Opening 只生成一个 `aha`。并发时序合成测试见 e854ea0。见 `mechanics/turbulence.md`。
- Enka 私有输入 `static/sw999-team-config.json` 被忽略且不可提交。
- 本节上游引用来自功能验收阶段。当前实录继续使用已锁定数据。
