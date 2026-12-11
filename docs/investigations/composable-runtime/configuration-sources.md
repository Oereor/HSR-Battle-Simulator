# 物竞天择离线配置与来源

## 养成输入

两个验收场景从同一份本地 Enka 快照选取不同编队。快照的 SHA-256 与旧首波产物的 `snapshotSha256` 一致。抽取按角色 ID 选取唯一养成，站位采用录像确认的顺序。解码、规范化和属性合成复用 HSR-Database。生成器以未舍入数值核对静态属性与白值，并记录快照、上游主表、中文文本表和 Database 产物的指纹。生成 JSON 只包含战斗所需的养成和配置字段。 [首波数据](../../../src/battle/data/wave-one.json) · [忆灵队数据](../../../src/battle/data/remembrance-moc.json) · [提取脚本](../../../scripts/extract-wave-one.mjs)

| 站位 | 角色 | 星魂 | 光锥 | 遗器与位面饰品 |
| --- | --- | ---: | --- | --- |
| 1 | 遐蝶 `1407` | 0 | 让告别，更美一些 `23040` 叠影 1 | 哀歌覆国的诗人 4 件，谧宁拾骨地 2 件 |
| 2 | 长夜月 `1413` | 2 | 致长夜的星光 `23049` 叠影 1 | 再创天地的救世主 4 件，谧宁拾骨地 2 件 |
| 3 | 风堇 `1409` | 2 | 愿虹光永驻天空 `23042` 叠影 1 | 烈阳惊雷的女武神 4 件，渊思寂虑的巨树 2 件 |
| 4 | 昔涟 `1415` | 0 | 记忆永不落幕 `24005` 叠影 5 | 再创天地的救世主 4 件，永恒之地翁法罗斯 2 件 |

所有角色及光锥均为 80 级。配装保留实际主词条、副词条和六个部位。行迹保留基础等级，技能行保留计入星魂后查得的配置等级。四名角色与光锥的上游命途字段均为 `Memory`。昔涟的 `configuredSpNeed` 保留主表原值，终结技消费仍按追忆机制结算。 [Enka 规范化](../../../../HSR-Database/api/_player/enka/adapter.ts) · [属性合成](../../../../HSR-Database/src/lib/player/stat-synthesis.ts)

录像 B 开场依次使用昔涟、风堇、长夜月、遐蝶秘技，再以遐蝶的场景普攻进入战斗。遐蝶秘技 `140707` 施加冥茫，场景普攻 `140706` 触发进战。抽取产物分开记录这两次输入。 [遐蝶角色配置](../../../../TurnBasedGameData/Config/ConfigCharacter/Avatar/Avatar_Castorice_00_Config.json)

## 关卡与敌方配置

关卡为混沌回忆「物竞天择」第十二层节点二，组 `1036`，关卡 `5512`，战斗阶段表行 `30126122`，难度组 `3`，敌方等级 95。数据来自 4.7.0 的 `TurnBasedGameData@957e082a26122ad5a9f41d7b7746a363c7fcef25` 与 `HSR-Database@7c14aacfafed74592ecb6cef682a8bbc35a8071c`。第二波数据复用同版本的首波定义。 [阶段主表](../../../../TurnBasedGameData/ExcelOutput/StageConfig.json) · [关卡投影](../../../../HSR-Database/src/lib/generated/views/zh-CN/endgame/moc.json)

| 单位 | 实例 ID | 配置 HP | 速度 | 内部韧性 |
| --- | ---: | ---: | ---: | ---: |
| 堕神之血•亚婆离 | `5034010` | 第一阶段 5106432.898125，第二阶段 10212865.79625 | 237.60 | 开场 1080 |
| 狂兽的胚芽 | `503201002` | 1361715.4395 | 190.08 | 120 |

亚婆离的配置 HP 区分两个阶段。运行时韧性规则取决于阶段和状态，基础韧性只用于初始值核对。胚芽沿用召唤者的精英组 `164`，技能 `503201001` 的首参数由基础 2.2 覆盖为 2，其余参数沿用技能行。 [亚婆离技能](../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_W5_Fallen_00_Ability.json) · [亚婆离 AI](../../../../TurnBasedGameData/Config/ConfigAI/Monster_W5_Fallen_00_AI.json) · [胚芽技能](../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_W5_Witch_00_Ability.json) · [变体参数合成](../../../../HSR-Database/scripts/data/enemy-skill-params.ts)

## 记忆紊流与阿哈

记忆紊流 `3030149` 由阶段行的 `_CreateBattleEvent` 绑定到战斗事件 `30149`。我方每次施放终结技前计入 5 笑点。`OnPhase1` 发起一次固定计入 20 笑点的欢愉时刻，同时保留场地笑点。模拟器在轮次边界触发该请求，首个边界为 150 行动值。两组队伍没有可接续的欢愉技，阿哈施放技能 `7000103`【要有笑声】。有笑点时，阿哈以 `7000102` 的基础速度 80 进入自然行动序列，结算后消耗当轮笑点。 [场地事件配置](../../../../TurnBasedGameData/Config/ConfigAbility/BattleEventAbility_2.json#L29592) · [阿哈行动模板](../../../../TurnBasedGameData/Config/ConfigGlobalTaskListTemplate/GlobalTaskListTemplate.json#L5103) · [技能表](../../../../TurnBasedGameData/ExcelOutput/BattleEventSkillConfig.json#L8401)

【要有笑声】执行十段弹射。每段以相同权重决定阵营，再从该阵营随机选取一个目标。我方命中的 `DamageValue` 为 1，另有 2 点基础普通能量。模拟器按每段扣除 1 点生命处理。录像 A 的四个角色各显示扣除 1 点生命，重复命中的实际生命扣除口径仍待确认。敌方命中采用量子欢愉伤害，倍率为 3，95 级阿哈的欢愉基础伤害为 `9398.516`。 [十段弹射配置](../../../../TurnBasedGameData/Config/ConfigAbility/BattleEvent/StageAbility_Elation.json#L1235) · [选目标模板](../../../../TurnBasedGameData/Config/ConfigGlobalTaskListTemplate/GlobalTaskListTemplate.json#L3281) · [等级基础伤害](../../../../TurnBasedGameData/ExcelOutput/ElationBasicLevelDamage.json#L567)

| 录像及波次 | 转场 PTS | 伤害 PTS | 场地笑点 | 敌方单段跳字 | 总伤害 |
| --- | ---: | ---: | ---: | --- | ---: |
| A 第一波 | `12915107` | `13005157` | 25 | 25375、22838 | 48214 |
| A 第一波，花火终结技后 | `14220137` | `14332590` | 30 | 28508、25657 | 105482 |
| B 第二波 | `16038068` | `16128049` | 40 | 亚婆离 28276、胚芽 22620 | 192277 |
| B 第二波，血脑屏障生效 | `29899477` | `29988020` | 45 | 亚婆离 26000 | 182004 |

录像 A 的首次阿哈有两次敌方命中，分别对应已破韧与未破韧。以 0 量子抗性、`1149.9999` 防御和本次结算的有效倍率 `1.8` 代入伤害公式，得未取整的 $D_{\mathrm{break}} \approx 25375.994$ 与 $D_{\mathrm{intact}} = 0.9 D_{\mathrm{break}} \approx 22838.395$，相加取整为 `48214`。花火第二次终结技结束时，阿哈还剩 `4.57354` AV，录像行动条显示 5。维护者确认接着发生的是消耗 30 笑点的自然行动。按维护者裁定，以录像暂定 30 笑点系数 `2.02222`，得到四次敌方命中合计 `105482.56658`。其他笑点数暂沿用 `1.8`，通用欢愉公式另行研究。每次我方命中发放 2 点基础回能，由接收者的回能效率缩放。 [首波数据](../../../src/battle/data/wave-one.json) · [阿哈定向测试](../../../tests/unit/moc-turbulence.test.ts)

录像 B 首次阿哈演出期间显示 40 笑点，风堇获得选技窗口时笑点与阿哈卡片均隐去。它在清波后先于普通单位行动，符合消耗笑点的自然行动。依维护者允许的校准方式，录像 B 暂用 40 点系数 `2.22857`。候选六次胚芽命中实算各 `22620.87185`，两次亚婆离命中各 `28276.08981`，合计 `192277.41072`。第二次演出期间，行动条另有一张显示 45 笑点、剩余 13 AV 的阿哈卡片。该段可见七次亚婆离命中，屏障从 22% 降至 16%，应与固定演出的触发时点分别核实。配置中的屏障减伤回调只对欢愉伤害以外的攻击生效。 [B 录像观测](../../../scenarios/remembrance-moc/observations.json) · [屏障减伤条件](../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_W5_Fallen_00_Ability.json#L7285)

## 复查离线数据

从模拟器根目录运行下列命令。需使用 Node 24，且同级 HSR-Database 已生成锁定版本的数据产物。默认读取本地 `static/Enka.json`，也可通过 `--input <path>` 传入原件位置。保留 `--check` 会逐字比较现有产物。生成忆灵队数据时省略该选项。

```powershell
node --experimental-transform-types scripts/extract-wave-one.mjs --check
node --experimental-transform-types scripts/extract-wave-one.mjs --scenario remembrance --check
pnpm exec vitest run tests/unit/wave-one-data.test.ts tests/unit/remembrance-moc-data.test.ts
```
