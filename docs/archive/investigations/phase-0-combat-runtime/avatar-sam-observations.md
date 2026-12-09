# Avatar_Sam_00_Ability.json 人工调查报告

> 历史研究材料。现行项目规范见[单次常规伤害计算](../../../design/damage-calculation.md)。

本报告不覆盖所有的技能配置 (因为技能太多了), 仅选取若干个关键技能阐述. 值得注意的是, 流萤存在加强, 本配置经人工确认, 为加强前的技能配置; 加强后的技能配置文件尚未被发现.

由于人类注意力机制的缺陷, 本报告不保证提到的 "未发现" 或 "未观测到" 的配置一定不存在, 仅代表人工观察未发现, 有可能是忽略了.

## Skill02 (普通战技)

1. 观测到技能有两个 `HitSplitRatio`, 分别为 `0.4` (line 1375) 和 `0.6` (lin 1437), 与游戏内萨姆的普通战技二段攻击的表现一致.
2. 观测到 `RPG.GameCore.LoseHPByRatio` 出现 (line 1291), 使用的 `RatioType` 为 `MaxHP` (line 1296), 符合萨姆普通战技烧血 40% 的表现.
3. 观测到 `RPG.GameCore.ModifySPNew` (line 1315), 且下方出现 `FixedAddMaxSPRatio` (line 1320), 按照字面含义理解为固定比例回能, 符合萨姆普通战技的文案描述 **固定恢复 X% 的能量**, 其中 X 是一个随技能等级成长的参数, 而 line 1326 恰好有一个 dynamic hash. 

> 未人工观测到的配置: 萨姆的普通战技会使自身下一次行动提前 25%, 未在技能配置中找到相关 (或疑似相关) 的字段.

## Skill21 (强化战技)

1. 观测到 `RPG.GameCore.HealHP` (line 1666), 对应萨姆的强化战技回复最大生命值 25% 的生命值.
2. 观测到攻击目标分别为 `AbilityTargetEntity` (line 1736) 和 `AbilityTargetAdjoinEntity` (line 1829), 推测其分别为主目标和相邻目标, 符合强化战技的攻击范围 **扩散**. 
3. 观测到 `HitSplitRatio` 仅出现 `0.15` 和 `0.4`, 似乎总和不为 `1`; 但是注意到 line 1719 出现 `RPG.GameCore.LoopExecuteTaskListWithInterval`, 且 `MaxLoopCount` 为 `4` (line 1723), 其 `TaskList` 仅包含了 `HitSplitRatio` 为 `0.15` 的攻击, 推测其为强化战技前四段攻击, 总比例为 `0.15 * 4 + 0.4 = 1`, 具有高置信度, 且符合游戏内观测到的萨姆强化战技攻击段数. 

> 未发现: 将削韧值转化为超击破伤害的相关配置. 

## Skill03 (终结技)

1. 观测到 `RPG.GameCore.CreateBattleEvent` (line 2412), 表明施放终结技后添加了新的战斗事件. 已知: 游戏内流萤施放终结技后, 行动序列上会出现 "完全燃烧" 倒计时, 推测此新增战斗事件 `BattleEvent_Sam_00_BaseSpeed` (line 2420) 即为 "完全燃烧" 倒计时; 已知此倒计时有固定的速度 `70`, 但尚不能确定技能配置中是否体现这一点. 此事件属于 `TeamLight` (line 2431), 表明其为我方战斗事件, 与游戏内表现一致. 
2. 施放终结技后添加了若干 Modifier. 
    - 其中 `MAvatar_Sam_00_PassiveSkill_RedMode` (line 2440) 推测为萨姆的 "完全燃烧" 状态, 包含若干效果: `MDF_SpeedUP` 为加速, `MDF_StatusResistance` 为效果抵抗提高, 均符合技能文案描述; 另有 `MDF_PropertyValue` 含义未知, 但已知文案中有 "弱点击破效率提高 50%" 字样, 若能证明此 MDF 的 DynamicValue 为类似 `0.5` 的数值, 则有充足的理由推测其为弱点击破效率提高. 
    - `RPG.GameCore.ModifyActionDelay` (line 2477) 为萨姆的行动提前效果. 已知施放终结技使萨姆行动提前 100%, 技能配置中有 `FixedValue: -1` (line 2485), 二者相关性极强. 

## 其他技能

萨姆还有天赋 "生命值越低受到的伤害越低", 以及额外能力根据击破特攻的不同造成超击破伤害倍率不同, 超出 `1800` 的攻击力可以按比例转化为击破特攻等. 人工调查未继续深入, 后续需要进一步调查这些技能的配置. 