# Phase 6.1 加强希儿

使用 `TurnBasedGameData` 4.7.0，提交 `957e082a26122ad5a9f41d7b7746a363c7fcef25`。表中的 Ability 行号指 `Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Seele_00_Ability.json`。

## 形态、技能与养成

| 源码坐标 | 证据和实现 |
| --- | --- |
| `ExcelOutput/AvatarConfigEnhanced.json` 155–174 | Avatar `1102`，`EnhancedID=1`，能量上限 120，技能 `1110201–04`、`1110206–07`，星魂 `1110201–06`。角色模板与 AI 均引用 `Avatar_Advanced_Seele_00`，没有继承基础形态技能。 |
| `Config/ConfigCharacter/Avatar/Advanced/Avatar_Advanced_Seele_00_Config.json` 77–194、244–377 | `Skill01/02/03/P01/Maze` 绑定加强 Ability。`ReadInfo` 按触发键读取技能、追加能力和星魂参数。 |
| `ExcelOutput/AvatarSkillConfig.json` `SkillID=1110201–04,1110206–07`；Ability `/AbilityList/1/OnStart/1,3`、`/AbilityList/3/OnStart/3,5,7,9`、`/AbilityList/6/OnStart/4` | 普攻伤害权重 30/70，战技 20/10/10/60，终结技单段。普攻和战技末段显式 `CanTriggerLastKill`，普通分段共用攻击和死亡结算边界。战技先施加速度，终结技先进入增幅。 |
| `ExcelOutput/AvatarSkillTreeConfig.json` `AvatarID=1102,EnhancedID=1` | `11102001–04,11102007` 提供技能等级。`11102201–10` 提供攻击、暴伤和防御属性，经通用养成与属性合成。 |
| `Config/ConfigAI/ComplexSkillAIGlobalGroup/Avatar/Advanced/Avatar_Advanced_Seele_00_ComplexSkillAI.json` `/SkillMap/Skill02`；Ability 2633–2774 | AI 文件给普通主动技能提供评分，自动归刃使用 Ability 自己的 `Retarget` 与 `AutoCastTargetType`。正式模拟的普通技能与目标由玩家或求解器选择，自动归刃没有输入窗口。 |

## 再现与自动归刃

- Ability 1920–2023、2177–2281 在 `OnTriggerDeath` / `OnTriggerDeathrattle` 检查角色当前活跃技能及技能类型，立即进入增幅并置位。`OnAfterSkillUse` 在 2282–2449 消费标记申请 `TurnInsertAction`。Profile 用技能施放身份关联死亡事实，同次施放最多置位一次。最终死亡、阶段耗尽与强制离场分别使用 Runtime 对应事件。
- Ability 2451–2608 的再现标签标识额外回合开始和结束。维护者裁定自动归刃及奇袭复制均可触发再现，自己的再现额外回合内不再触发。模型按执行上下文的回合身份检查，包括再现回合内插入的技能。额外回合与终结技在相同合法窗口按入队顺序调度，保留父自然回合与持续时间行为。普通追击仍采用已有优先级。 [行动序列](../design/action-order.md) · [既有裁定](../design/runtime-decisions.md)
- Ability 2650–2774 在任意我方单位逻辑攻击后，从该攻击的目标中筛 `当前 HP/最大 HP <= Skill02[3]`。`ParamEntityAttackTargetList.SortByHP` 与 `SortByHPRatio` 是不同目标别名。以当前绝对 HP 排序，同值按阵型顺序选取。原目标失去资格时重选全场最低 HP。无法直接选取的 Limbo 可促成预约，实际施放仍需合法敌方目标。
- Ability 2776–2795、3927–4080、4170–4339 初始化归刃次数，实际自动施放后消耗，希儿自然回合开始重置。`IgnoreBPDec` 和 `ModifySkillPropertyByType SPBase` 免去扣点和基础技能回能，击杀回能由各自来源处理。控制或目标失效可取消预约，随后重试会重选全场。自动归刃使用标准插入行动优先级。
- `Config/ConfigAbility/Avatar/Avatar_Cerydra_00_Ability.json` 8079–8109 为军功持有者写入 `MCommon_Windfury` 与 `_ReplaySkill`。`Config/ConfigGlobalModifier/GlobalModifier_Common_Specific.json` 10834、11124 使用持有者施放 `Windfury` 插入，保留实际技能类型。Runtime 的奇袭保护和复制、原技各自的技能身份共存。此次维护者裁定解决击杀资格，现有机制保留奇袭连续结算。

## 星魂、追加能力和秘技

| 项目 | 配置入口及实现 |
| --- | --- |
| E1 | `AvatarRankConfig` `1110201`，Ability 3287–3364。目标 HP 比例不高于 `0.8` 时，本次命中暴击率 `+0.15`、防御无视 `+0.20`。每段命中读取当时目标值。 |
| E2 | `1110202`，Ability 989–1089、3857–3917。归刃速度 Buff 上限从一层变为两层，增加一层并刷新持续时间。 |
| E3、E5 | `1110203` 提升战技与天赋各 2 级；`1110205` 提升普攻 1 级与终结技 2 级。通用养成按 `SkillAddLevelList` 应用。 |
| E4 | `1110204`，Ability 3366–3431。希儿击杀时增加 15 基础能量，与一般击杀回能分开记录。 |
| E6 | `1110206`，Ability 3433–3587、4341–4388。终结技快照 `SeeleUltraDamage` 的 `Result_FinalDamageBase`，按 30% 绑定三回合目标标记。已标记目标在一次攻击后受一次真实伤害，跳过额外攻击钩子以及二次伤害倍率。希儿死亡清除其标记。标记保留于死亡事实，任意单位完成击杀均可请求再现。维护者裁定同一标记击杀满足两个入口时只请求一次。 |
| 追加能力一 | `11102101`，Ability 3165–3285、4085–4158。击杀时增伤 0.5，动态最大层数读取 `PointB1[1]=3`，覆盖 Modifier 模板的静态默认值；持续时间读取 `PointB1[2]=3`。 |
| 追加能力二 | `11102102`，Ability 3615–3670。增幅期间增加 0.25 量子抗性穿透。 |
| 追加能力三 | `11102103`，Ability 173–198、380–491。普攻将下次自然行动提前 0.20；自身自然行动在本次施放结尾调整其下一自然时槽，自身插入回合路径在对应回合结束调整，其他回合内插入普攻即时尝试调整。 |
| 秘技 | `1110207`，Ability 2918–3157。主动接触开战时，第一波 `OnEnterBattle -80` 施加增幅，`-60` 从敌方中随机一名造成战技倍率的必暴伤害。秘技本身不花战技点，也不使用再现的普通技能入口。 |

## 验证边界

- 增强形态再现采用当前规则的清波取消。历史维护者报告基础希儿末敌击杀后待执行的再现在转波时消失。加强 Ability 提供再现中止清理，未找到与自动归刃相同的再现重发；仍可用中间波末敌与同波非末敌对照确认 4.7 加强形态的可见行为。
- `Result_FinalDamageBase` 当前取已结算终结技伤害公式值，独立于目标实际损失的 HP。测试核对快照与后续真伤比例。若要验证原生口径，可对同一目标用护盾或临界 HP 改变损失而保持终结技公式数值，随后读取同一标记的首次真伤。
- 同 HP 的原生二级排序、秘技击杀的普通击杀能量与同窗自施归刃关系仍缺直接实机观测。普通场景攻击的公共韧性任务位于 `Config/ConfigAbility/Level/Level_MazeCommon_Ability.json` 的 `StageTemplate_MazeCommon_EnterBattle_DamageStance`，属于通用进入战斗流程。幻身附伤本身无明示削韧参数。
- 共用生命池战斗采用 Runtime 的实体死亡记录。生命所有者可形成一次实际击杀，部件强制离场不产生独立击杀。E6 标记需要在实际死者的死亡记录上，标记部件与实际死者不一致时不触发。可分别对所有者和部件施加乱蝶，再通过未标记目标耗尽共享血条，用是否获得再现区分原生标记跟随与独立持有。
