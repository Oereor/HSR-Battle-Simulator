# 加强瓦尔特的技能和结算

上游 `TurnBasedGameData` 锁定在 `957e082a26122ad5a9f41d7b7746a363c7fcef25`。`ExcelOutput/AvatarConfigEnhanced.json:231–254` 将 Avatar `1004` 的 `EnhancedID=1` 指向 `ConfigCharacter/Avatar/Advanced/Avatar_Advanced_Welt_00_Config.json` 及 `ConfigAI/ComplexSkillAIGlobalGroup/Avatar/Advanced/Avatar_Advanced_Welt_00_ComplexSkillAI.json`。下文的 Ability 坐标均指 `Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Welt_00_Ability.json`。

## 养成和选技

`ExcelOutput/AvatarSkillConfig.json#/6821–6877` 给出 `1100401` 普攻、`1100402` 战技、`1100403` 终结技、`1100404` 天赋、`1100406` 场景普攻及 `1100407` 秘技。有效技能等级由养成解析器根据实际 RankID 的增级表求值。`ExcelOutput/AvatarSkillTreeConfig.json#/5258–5307` 提供普通技能点、晋阶 2／4／6 的三项额外能力以及虚数增伤、效果命中、效果抵抗的属性点。

角色模板的 `SkillList` 定义普攻和战技的首目标为敌方单体，终结技为全体敌方。加强 AI 的 `Skill01` 使用 `DefaultNormalSkill`、单攻及击破评分组，`Skill02` 使用 `DefaultBPSkill`、单攻及击破评分组，并叠加 `AddNP_Common_BPSkill` 和 `Add01_Common_CompareEnemyDPT`，`Skill03` 使用 `DefaultUltra`、`Ultra_Common_ImmediateRelease`。这些评分服务于原生自动战斗。模拟器从相同技能映射生成合法玩家输入，弹射交给 Runtime 抽取。

## 攻击与减益

| 机制 | 锁定依据与顺序 |
| --- | --- |
| 普攻 | Ability `#/AbilityList/1/OnStart`，单段虚数普通伤害。伤害倍率和削韧读取当前技能行，恢复 1 战技点及 20 基础能量。 |
| 战技 | Ability `#/AbilityList/3/OnStart`，先执行指定单体命中，再对 `AllEnemy` 调用四次 `Bounce_SelectTarget`，每段读取同一倍率、削韧和 6 基础能量。`ConfigGlobalTaskListTemplate/GlobalTaskListTemplate.json:3281–3328` 的模板随机取一名候选，存在活目标时剔除零生命候选。每段正常伤害完成后，`#/AbilityList/3/Modifiers/Avatar_Advanced_Welt_Skill02_ListenModifier/_CallbackList/0` 按战技 p1 概率施加 p2 速度降低，持续 p3 回合。 |
| 天赋 | Ability `#/AbilityList/7/Modifiers/Avatar_Welt_Passive01Modifier/_CallbackList/0` 对正常命中的敌方目标读取 `STAT_SpeedDown`。技能减速、失重、禁锢及已注册带减速标志的溃败可满足判定。一次符合条件的命中结算一段虚数附加伤害，倍率天赋 p0。附伤独立出伤，不再开启普通攻击回调。战技减速与天赋都声明 `OnAfterHit`，无显式优先级。维护者裁定同段成功新挂的减速可供该段天赋读取，因此对耐打且每次必挂减速的同一目标，未预先挂减速的一次战技也触发五次天赋。 |
| 终结技 | Ability `#/AbilityList/6/OnStart` 先对全体结算 p0 倍率的 10% 和 90% 两段，再以 p2 概率对剩余目标施加 `MCommon_Confine`。天赋的 `OnAfterSkillUse` 回调随后向敌方目标施加失重。新挂的禁锢、失重不回溯本次终结技的两段伤害。 |
| 禁锢 | `ConfigGlobalModifier/GlobalModifier_Common_Specific.json:3334–3442` 给出控制和减速标志，施加时减少速度、延后一次行动，状态在受体回合开始阶段结束时解除。终结技使用 p1 延后和 p3 减速。与普通击破的时间轴调整分别标记，受体在延后的下一回合开始时解除控制，随后正常行动。 |
| 失重 | Ability `#/GlobalModifiers/MAvatar_Advanced_Welt_00_Weightless`。受体持有各自的计数和时长，防御和速度分别减少天赋 p1／p2；施法者死亡移除状态。每次攻击首次命中该受体之前消耗一次计数并执行终结技 p4 延后，受体 `OnPhase2` 恢复每回合 p5 次上限，时长为终结技 p6。`GlobalTaskListTemplate.json:4073–4159` 针对当前回合拥有者区分行动成本修改和普通计时条调整。Runtime 自然回合开始即建立下一行动槽，证据对应的当前回合延后可修改该锁定槽。 |
| 秘技 | `ConfigAdventureAbility/LocalPlayer/LocalPlayer_Welt_00_Ability.json:260–421` 召唤冒险区域 `10041`，`ConfigSummonUnit/SummonUnit_Welt_00_Config.json#/TriggerConfig` 给范围内 NPCMonster 添加迷宫 Buff `100401`，`ExcelOutput/AvatarMazeBuff.json:1206–1227` 将其绑定 `SkillMaze`。Ability `#/AbilityList/8` 在所影响波次的入场阶段以优先级 −80 施加禁锢，参数为 p0 基础概率、p1 延后、p2 减速。模拟器开场配置使用互斥领域及首波一次入场结算。 |

正式关卡的 `MonsterConfig.DebuffResist` 跟随敌方出现实例进入 Runtime。例如堕神之血•亚婆离及「征服或被征服」的 `STAT_CTRL` 为 100%，天谴之矛、纷争化身、深魇蝗灾和帕姆王为 50%。这些概率与效果抵抗在禁锢判定中相乘。具有 `STAT_Confine` 专项档时读取该档。当前关卡目录没有同时定义两档的出现实例。

## 额外能力与普通星魂

| 点位 | 锁定依据与实现 |
| --- | --- |
| 惩戒 `11004101` | Ability `#/GlobalModifiers/MAvatar_Advanced_Welt_SkillTree01Listen`。第一波入场瓦尔特获得 30 基础能量；攻击失重目标前，造成攻击的非战斗事件我方单位获得一层增伤。每层 10%，上限 10 层，持续 2 回合。 |
| 审判 `11004102` | Ability `#/AbilityList/11/Modifiers/M_Welt_SkillTree02`。普攻和战技首次命中每个目标后增加附伤，倍率分别为对应技能倍率的 80% 和 120%。同目标去重标记在技能使用后移除，与 E1 的标记独立。 |
| 裁决 `11004103` | Ability `#/AbilityList/10/Modifiers/MAvatar_Advanced_Welt_Ultra_ExtraSP` 终结技使用前恢复 5 基础能量。Ability `#/GlobalModifiers/MAvatar_Advanced_Welt_00_SkillTree03_StatusProbabilityShow` 监听 `StatusProbabilityBase`，每高于 40% 一个完整的 10% 档增加 20% 攻击力，最多增加 80%。同指令图样见椒丘 Ability:2574 和阮•梅 Ability:3015；瓦尔特输出 `AttackConvert`，读取实装攻击白值和即时可转换效果命中。以世界之名的战技临时效果命中参与换算。 |
| E1 `1100401` | Ability `#/AbilityList/7/Modifiers/Avatar_Welt_Passive01Modifier/_CallbackList/0/CallbackConfig/0`。战技或终结技命中失重目标后，每次施放对每个该目标各附加一次终结技伤害倍率 × 40%。 |
| E2 `1100402` | 同一监听的第二个分支。每次真实触发天赋附伤时，瓦尔特额外恢复 3 基础能量。 |
| E3 `1100403` | `AvatarRankConfig.json:15850–15870`。战技 +2、普攻 +1。 |
| E4 `1100404` | Ability `#/GlobalModifiers/MAvatar_Advanced_Welt_00_Weightless/_CallbackList/1`。失重额外降低其持有者 30% 全属性抗性。 |
| E5 `1100405` | `AvatarRankConfig.json:15897–15917`。终结技及天赋各 +2。 |
| E6 `1100406` | Ability `#/GlobalModifiers/MAvatar_Welt_00_Rank06_SlowCrit`。战技、终结技普通伤害命中前读取当前目标减速标志，该段增加 30% 暴击率和 60% 暴击伤害。首次由战技自身施加减速的首段仍使用减速前的暴击率，后续命中使用当时的状态。 |

## 验证边界

自动化以锁定参数核对显式命中路径、E0–E6 养成、回能、效果抵抗、失重延后上限及移除、两项独立附伤标记，与以世界之名的动态转模。维护者对战技首次减速的时序裁定由五段回归覆盖。常规目标池使用现有目标选择规则。原生弹射模板的 `IncludeLimbo` 兜底、同一次群攻对多个失重目标的惩戒叠层观察、以及失重在首领阶段转换的保留范围仍无单独实机记录。验证可分别观察首领耗尽阶段时最后一段的目标、群攻前后同一受益者层数，以及失重状态列表和后续攻击延后。现有例程及研究锁定的原始实机观察保留独立身份。
