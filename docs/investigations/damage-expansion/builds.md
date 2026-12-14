# Scenario C 可信输入与关卡配置

以 2026-12-14 Enka 原件为输入，沿用 HSR-Database 的解码、属性贡献合成、星魂技能等级与敌方变体解析。生成器逐项核对白值与有效属性。角色顺序暂按任务附件排列，待录像确认实际站位、秘技与进战操作。没有把展示位或角色出场顺序当作录像证据。

| 角色与形态 | 星魂 | 普攻 / 战技 / 终结技 / 天赋（已计星魂） | 光锥与叠影 | 套装 |
| --- | ---: | --- | --- | --- |
| 流萤 1310 强化 1 | 1 | 6 / 10 / 10 / 10 | 梦应归于何处 23025 叠 1 | 铁骑 4、铸炼宫 2 |
| 大丽花 1321 | 0 | 3 / 6 / 10 / 10 | 决心如汗珠般闪耀 21015 叠 5 | 铁骑 4、铸炼宫 2 |
| 忘归人 1225 | 0 | 3 / 10 / 8 / 10 | 孤独的疗愈 24003 叠 5 | 铁骑 4、铸炼宫 2 |
| 开拓者·同谐 8006 | 6 | 4 / 7 / 10 / 12 | 追逐风的时候 21056 叠 2 | 钟表匠 4、翁瓦克 2 |

角色及光锥均为 80 级。流萤的强化形态取 AvatarConfigEnhanced 的 SkillList 与 RankIDList，强化普攻和强化战技为 1131008、1131009。开拓者的原始技能等级为 3 / 5 / 8 / 10，800603、800605 两个星魂提供额外等级。生成器按已激活的 AvatarRankConfig.SkillAddLevelList 记录沿用当前技能数据的最低星魂。因此 E5 可在移除 E6 参数后复用同谐主的技能等级，E4 及以下需另行生成。可信目录已登记四个角色，未实现的角色行为仍由 ProfileRegistry 拒绝。

## 漆黑残响第十二层节点一

4.7.0 的 ChallengeGroupConfig 组 1037 对应日程 201037，开始于 2026-12-14 04:00。ChallengeMazeConfig 5612 的 EventIDList1 指向 StageConfig 30127121。难度组 3，精英组 166，等级 95。每行的内部韧性为显示值的 3 倍。完整技能参数、抗性和精确属性见 [生成数据](../../../src/battle/data/break-moc.json)。

| 波次 | 敌人 | MonsterID | TemplateID | HP | 速度 | 基础内部韧性 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 摇滚狂徒 | 5013010 | 5013010 | 4462236.74790 | 174.24 | 360 |
| 1 | 黑日狮鹫 | 4033030 | 4033030 | 3718530.62325 | 190.08 | 480 |
| 1 召唤 | 黑日弓手 | 403205002 | 4032050 | 743706.12465 | 204.6 | 90 |
| 2 | 示死祸源：深魇蝗灾 | 3024030 | 3024030 | 19832163.32400 | 190.08 | 600 |
| 2 召唤 | 幼蛰虫 | 8022012 | 8022012 | 1735314.29085 | 174.24 | 180 |

召唤物的精英组继承来自 Database 的 inferred 结果。黑萨姆的韧性带有 runtime-unclear 标记，仅可将 600 用作配置基值。主表血条数量不足以确定技能状态或阶段切换。记忆紊流 3030150 与战斗事件 30150 的六项参数经交叉核对，绑定 BattleEventAbility_Challenge_Month_50。此处只提供输入，敌方 AI、场地执行与录像差分仍需单独验收。

## 复查

使用 Node 24，从模拟器根目录运行以下命令。去掉 `--check` 会重新生成脱敏数据与技能行迹索引。默认原件位于同级 Codex-Prompt/Battle-Simulator-Character-Config/Enka-2026-12-14.json。改用 `--input` 仍须匹配 [独立锁文件](../../../scripts/break.lock.json) 的原件 SHA-256。A/B 继续沿用原锁文件。

```sh
node --experimental-transform-types scripts/extract-wave-one.mjs --scenario break --check
pnpm exec vitest run tests/unit/wave-one-data.test.ts tests/unit/remembrance-moc-data.test.ts tests/unit/break-moc-data.test.ts tests/unit/composition.test.ts
```

已用 Node 24.19.0 生成并逐字复查，A/B 数据单测通过 7 项。旧快照未在当前工作区找到，A/B 未从原件重新生成。Node 26.5.0 缺少上述转换开关，仅剥除类型无法加载现有 TypeScript 参数属性。
