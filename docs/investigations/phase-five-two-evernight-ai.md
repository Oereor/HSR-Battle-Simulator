# 长夜普通忆灵技的自动选敌

上游锁定为 `TurnBasedGameData` 的 `957e082a26122ad5a9f41d7b7746a363c7fcef25`（正式服 4.7.0）。配置路径按上游仓库根目录定位。

## 技能和配置引用

| 路径与位置 | 可直接确认的配置 |
| --- | --- |
| `Config/ConfigCharacter/Servant/Servant_EvernightServant_00_Config.json:41–96` | 普通技为 `Skill01`，候选类型是 `EnemySelect`，入口为 `Servant_EvernightServant_00_Skill01_Phase01`。 |
| `Config/ConfigAI/ComplexSkillAIGlobalGroup/Servant/Servant_EvernightServant_00_ComplexSkillAI.json:4–32` | `Skill01` 预检查引用 `DefaultNormalSkill_PreCheck` 和 `BaseWeight`，目标评分引用 `BaseWeight`、`DefaultNormalSkill` 和 `Add_Evernight_00_MasterAttack`。同文件 34–99 行里 `Skill11` 的 `Add_Evernight_00_MonsterRank`、弱点击破和自身邻位因素属于强化技。 |
| `Config/ConfigAbility/Avatar/Avatar_Evernight_00_Ability.json:294–318,7816–7819` | 长夜月普攻从整个敌方阵容移除原有 `MAvatar_Evernight_00_ServantTarget`，随后将标记附在本次目标上。标记声明 `RemoveWhenCasterDead`。 |
| `Config/ConfigAI/ComplexSkillAIGlobalGroup/Avatar/Avatar_Evernight_00_ComplexSkillAI.json:166–255` | 此标记检查具有 `Player_Specified` 上层优先级。`TargetNeighbourCount` 的整数输入 0、1、2 分别映射为 1、50、100。计数区间交界为 0.5、1.5，不会与这些整数输入重合。 |
| `Config/GlobalConfig/PriorityConfig.json:180–191` | `Game_Force`、`Player_Specified`、`PROG_Default` 的名次值依次是 99999、1200、0。 |
| `Config/ConfigAI/ComplexSkillAIGlobalGroup/Global_FactorGroups.json:1184–1221,1943–1995` | `BaseWeight` 的映射和 Clamp 都产出 100。`DefaultNormalSkill_PreCheck` 中随机来源映射两端均省略输出值。同组 `SpotLight_100306_NormalPriority` 属于普攻技能预检查。 |
| `Config/ConfigAI/ComplexSkillAIGlobalGroup/Global_FactorGroups.json:1996–2092` | `DefaultNormalSkill` 将 `Random01` 映射至 0–100，随后用来自施法方的 `NeedChaosTargeting` 映射做 `Mul`。来源开启时第一处后处理设置 `Game_Force`，下一处 `Mul` 及后处理执行 `Break`。普通输入的乘数为零。 |
| `Config/ConfigAI/ComplexSkillAIGlobalGroup/Global_FactorGroups.json:2093–2164` | 非混乱分支继续读取两个目标行为标志。`STAT_AITargetHigherPriority` 贡献 16406250。`STAT_AITargetLowerPriority` 贡献 −100，命中 `LessEqual(−100)` 后可中止并用 0.01 覆盖最终分数。 |

## 常规选敌的实现

在忆灵使用 `Skill01` 时读取当前敌方阵型，候选须存活、可选中并占用阵位。先比较上层优先级，再比较普通分数。合法的长夜月普攻标记优先。其余候选按基础分、阵型邻接和生效中的目标优先级修正评分。邻接复用 Runtime 的相邻阵位规则，当前可选才计入。自动选择在同一 Runtime 内直接进入忆灵技能，保留目标于攻击记录与 Replay 的伤害 Trace。

`STAT_AITargetLowerPriority` 已定位到黑萨姆的 `MMonster_W3_Sam_01_Enhance`，在进入基因复制的配置中附加。`STAT_AITargetHigherPriority` 在征服部件的 `Monster_W4_HearsePart_00_AttackListener` 中声明，尚未定位正式服当前 occurrence 的附着入口，所以保留为未确认。 [黑萨姆配置](../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_W3_Sam_01_Ability.json#L5477) · [征服部件配置](../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_W4_HearsePart_00_Ability.json#L1040)

## 实机对照和残余不确定性

- 漆黑残响十二层第二节点第一波的两名初始敌人分别为站位 1 的天谴先锋和站位 2 的吞神子嗣，双方各有一个相邻目标。锁定版本中两名敌人的 `ConfigCharacter`、`ConfigAbility` 和 `ConfigAI` 无上述两个优先级标志。维护者最初多次观察到未普攻时选择吞神子嗣，随后补充实机裁定：**场上只有两只精英敌人、长夜月未施放过普攻时，长夜始终攻击右侧。** 实现用右往左的稳定阵位顺序处理同分。该顺序在双精英场景得到验证。其他阵型与同阵位的原生顺序仍待证。 [第一波模板与行为调查](scenario-d/mechanics/first-wave.md) · [生成后的关卡清单](../../src/battle/data/stage-manifest.json)
- 四名同类、无优先级状态的敌人可构造两个邻接数量相同的中间位。开场不使用长夜月普攻，重复记录普通忆灵技目标，可以检验右侧优先的范围。
- `NeedChaosTargeting` 是原生状态查询。当前支持内容中尚无可确认的开启入口和可辨别的随机实机观测。常规选择不提交随机输入。待找到能触发该查询的战斗状态后，应在相同候选和标记下对照开启前后，确认随机读取次数、`Break` 的作用域及与标记的组合，然后接入已确认的混乱分支。直接阅读配置无法确定条件为假时原生引擎是否仍读取一次随后归零的随机数。
- 分组累加、标志重叠时的 `Break` 作用域，以及不可选中占位是否阻断原生邻接，仍属于静态解释。专项回归覆盖常规可选阵型、标记优先、无效标记重新选择和分开生效的高低优先级。
