# E4.3 / E5.4 星神★阿哈与升格
in-progress · 正式服 957e082a26，原生路径相对 TurnBasedGameData。

## Observed · ExcelOutput + TextMapCHS
AvatarConfig 1511 Release=true，SPNeed=8，JsonPath 为 Config/ConfigCharacter/Avatar/Avatar_Nihilux_10_Config.json。ElationSkill.PriorityValue 真珠 150320=104、火花 150120=144、银狼 150620/21=999、151120 无该字段。AvatarSkillConfig 151120 明文末位，不能把缺省数值当作 0 抢先参演。

下列是 SkillDesc 与 ParamList（上限取 10 级，普攻需再核实 6 级，未叠行迹及星魂）：
- 151102 授予他方单个角色令使，换人前持续，欢愉度 +20%，目标回合开始给自身 1 愿力，施放后追加攻击全体 50% 量子欢愉。
- 151103 终结技阿哈提前 20%，自身欢愉万相 3 回合（自身回合开始减），全体 200% + 5 次随机单体 60%。
- 151104 愿力 8 启用、溢出至 10，普攻/战技/欢愉技后 +1。笑点首次 40 时愿力 +1，全体暴伤 +40% 持续 3 回合，阿哈回合结束重开资格。
- 151120 全体 60% 量子欢愉，非真实伤害累计 20% 真伤均分。151107 秘技额外固定 20 不消耗。
- 151129 升格限欢愉万相，返还已消费爽点的 10%，自身 +20% 暴率、无视 60% 防御。151131 阿哈正传以损失生命的 25% 产生负债，转阶段保留最高生命上限的 10%。不可仅据文案启用 151131。

## Observed · Config/ConfigAbility/BattleEvent/StageAbility_Elation.json
- GlobalModifiers.MLevel_Elation_Common.OnEnterBattle (-90) 波次 1：Elation_AllEntities 仅 AliveOnly 计数；AddElationEchoPoint(20) 给全体含不可选的欢愉命途角色（另含非本模式后备队）；人数 > 0 时 JDOLDFECMPL，表达式 AQAAAAQR 引用人数和 1。OnElationPointChange 正值、无既有对应事件时按 LevelEntity 持有 MAvatar_GlobalSkill_Nihilux_10_Main 与否创建中立事件 70002 或 70001；监听 0–9999 不是上限证明。
- MBattleEvent_Elation_Passive.OnListenElationTimeStart (+100) GlobalModifyInsertAbilityPriority 临时映射死亡、复苏、召唤、怪物特定增益与 UseElationSkill，End (-100) 复原。End 若 ElationTime_IsNoConsume=1 则 AddElationEchoPoint 使用 -1526975424；否则先取 Elation_CurrentPoint，发放后若无 MLevel_ElationTime_NoConsume 则 JDOLDFECMPL(0)。两支对象同为 ElationTime_AllUnit 再过滤 ByAvatarBaseType=Elation，区别于开局集合。该内置集合是否含中途失去资格者 Unknown。
- MBattleEvent_Elation_ListenElationTimeEnd.OnListenElationTimeEnd 清除不消费标记并重复活体计数与开局同式。计数与 1 的具体运算符尚待解码。
- MBattleEvent_Elation_ElationEchoPointBuff、MLevel_ElationBE_ElationEchoPointBuff_OnEnterBattle 都 LifeTime=2，Stacking=Multiple，OnStack 向持有者叠加 ElationEchoPoint；前者随 -1552518779 变化刷新。Derived：独立实例 2 回合，汇总读数。
- 星神版 Avatar_Nihilux_10_Ability.json 的 MBattleEvent_Nihilux_10_ListenElationTimeWaitEnd 为表现层维护 _IsInElationTime，OnWaveMonster 清标记、OnListenElationTimeRestart 重置为 1，WaitEnd 允许战斗结束后插入 Skill42_EndElationTime；不据此推断末波全部角色继续攻击。

## 账户解锁
Observed · ExcelOutput/AvatarSkillTreeConfig 1511601，PointType 6，DefaultUnlock=true，LevelUpSkillID=[151131]，PointTriggerKey=PointAeonPower，参数 0.25/0.5/0.1。Enka 实有此节点 1 级，非普通星魂。151101 实际 6 级倍率 0.5。

## Derived · 队内 1511 的中立阿哈基础速度 94
TextMapCHS 6241521076502881801：获取角色或当前队伍存在即生效。Config/ConfigAbility/Avatar/GlobalSkill/Avatar_GlobalSkill_Nihilux_10_Ability.json 的 MAvatar_GlobalSkill_Nihilux_10_Main_BaseSpeedOverride.OnStack 读取 1511 的 BaseSpeed，计算相对 80 的增量，再 StackProperty BaseSpeed。AvatarPromotionConfig.SpeedBase=94。不能用配装后速度替换基础速度。

## Observed · Config/ConfigAbility/Avatar/Avatar_Nihilux_10_Ability.json
- MAvatar_Nihilux_10_Passive_Main 的 OnListenElationTimeStart 将 _AccumulatedDamage 置 0；OnListenAfterHitAll 检查 ByIsInElationTime、TeamLight、非 TrueDamage，读取 Result_FinalDamageBase 累加，不按 HP delta 筛选。Skill04_Phase02 以 _EnemyCountForTrueDamage 分摊间接 TrueDamage，ByBaseDamage，随后清累计。Derived：自身先打的欢愉伤害也满足累积条件。过量伤害口径仍待引擎字段对照。
- MAvatar_Nihilux_10_Skill03_Buff_AhaArrival 为 ReplaceByCaster，ModifierPhase1End 递减，施放者死亡解除。OnStack 的 Nihilux_AhaArrival_ApplyCharacterEffects 触发自身和欢愉主命途角色的 *_Nihilux_AhaArrival；OnDestroy 清理包括银狼专属 MaxScore。UI_SuperEcho 为光环。实现上使用能力注册。
- Config/ConfigGlobalTaskListTemplate/GlobalTaskListTemplate.json:5451 AddElationEchoPoint 经过逐目标 _FinalAddValue 正数检查，可 TryMergeMDF 并核对同 LifeTime，否则另加 Modifier。避免把所有批次延长至最后计时。

阶段检查点：已核查静态链；待继续核对 E2 星魂、行迹、负债事件和返还舍入。
E5.4 Profile in-progress，先核对提取参数与星魂。

Observed · TextMapCHS 7518821223469069166 指向 151129 Lv2（E2）；Lv1 仅无视30%、暴率12%。OnEnterBattle(-85) 的 ByRankActivated 2089636447 对应 E1 进战 +5 愿力与 15% 增笑。TextMapCHS 5707662992242298509、10650740811190653632、13062930177727375387 对应 1511101–3 的追加属性伤害与回点、承疗护盾回愿力、速度转欢愉及开局提前。Nihilux_AhaArrival 在 OnListenElationTimeStart 清累计，OnElationPointChange 记录负变化，OnListenElationTimeEnd 对累计乘比例用 JDOLDFECMPL 返还；候选按普通时刻结束总消费向下取整，最低保留 +1 独立。

implemented · allies/aeon-aha.ts（秘技由场景接，负债由生命值实现接）。tests/unit/aeon-aha.test.ts 3/3 和两文件 ESLint 通过。合成覆盖 E1 开场与增笑、速度门槛、令使选择、愿力门槛与累计、时刻末位伤害含本人、固定不消费与普通返还。待证：精确分段与令使附加伤害边界、星神临终清场目标、普通返还取整。护盾授予事件尚未接入。
E10 补充 1511102。友方新增或刷新 hpShield 与治疗共享次数，扣盾事件不触发，终结技重置。刷新是否算新授予待录像。

E16 · Avatar_Nihilux_10_Ability.json:1106–1145 的 PointB1 追加指定 IsIndirect，OverrideAttacker、OverrideDamagePropertySource 与元素均读 AbilityTargetEntity。用令使自身好活当赏，不额外触发 attackEnded。帧 968 战技追击合计 176249，帧 1136 可见终结技标题，1260 合计 1581211。五次弹射目标仍是候选。
