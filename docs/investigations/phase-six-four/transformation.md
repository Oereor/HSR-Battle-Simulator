# Phase 6.4 白厄的变身与行动序列

依据本地 `TurnBasedGameData` v4.8.0 `dde48a7383175f4f12782d145f57c3054d3a5c93`。本文所述配置事实来自角色、事件、能力与状态表。原生运行时对表达式和回调边界的解释另标为推导或待确认。

## 进入境界

- 角色记录 ID 为 `1408`。终结技 `140803` 绑定 `Skill03`，初始档和十级档参数均包含火种门槛 12、速度转换 0.6 和计时事件数量 8。 [角色表](../../../../TurnBasedGameData/ExcelOutput/AvatarConfig.json#L3926) · 技能表 `/4865` 和 `/4874`
- `Skill03_Phase01` 发起战斗区切换，`Skill03_Phase02` 附加根状态 `MAvatar_Phainon_00_Ultra` 后创建计时事件。根状态管理强化技能映射 `Skill11`、`Skill22`、`Skill21`，禁用普通终结技，叠加变身属性，并通过光环给敌方附加物理弱点。 [入口](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json#L4775) · [根状态](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json#L9698) · [弱点状态](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json#L12051)
- 根状态给当前友方自然回合所属角色的正剩余时长 Buff 增加 1 回合。调度管理状态在白厄为当前回合所有者且行动阶段未结束时另发 `ResetActionDelay(SkipTargetTurn=true)`。两项触发条件分别核对。 [Buff 补偿](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json#L9890) · [跳过白厄当回合](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json#L11784)

## 暂时离场与回归

根状态的行动栏管理器按当前时间轴顺位登记本体、其他队友和相关 BattleEvent。白厄自己的普通行动关闭。其他未具 `STAT_ForceActionable` 的对象经子状态附加 `MuteEntityAction` 离场组。该组声明隐藏和静音行动，启用和撤销通过附着状态表达。ForceActionable 新增时能解除离场，失效时能重新附着。 [行动栏管理](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json#L11588) · [豁免变化](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json#L11822) · [离场状态](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json#L12164) · [全局离场组](../../../../TurnBasedGameData/Config/GlobalConfig/GameCoreConstValue.json#L1411)

管理状态销毁时按已登记顺序恢复本体普通行动，解除队友和相关事件的离场附着，清除排序标记并解除行动延迟锁，最后给普通队伍成员加 1 回合速度比例增益。比例通过角色模板读取 `SkillP02[5]`，初始档和十级档均为 0.15。配置可证顺位登记和恢复顺序，当前未定位独立的旧行动值数值快照。 [退出管理器](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json#L11590) · [参数映射](../../../../TurnBasedGameData/Config/ConfigCharacter/Avatar/Avatar_Phainon_00_Config.json#L887)

维护者确认，白厄境界中的暂离队友保留剩余 AG。自然时间推进期间该 AG 冻结，明确覆盖暂离队友的行动变化仍会修改 AG，例如末日幻影击破首领后的全队拉条。回归后用当时的有效速度（含境界退场速度增益）和剩余 AG 重新计算 AV。

`temporarilyDepart` 和 `returnToBattle` 支持多个独立暂离来源，最后一个来源解除时恢复同一自然槽。覆盖暂离单位的效果可以在 `advanceBatch` 或 `setActionReady` 中指定 `includeTemporarilyDeparted` 并列出目标，结算直接更新目标的 AG，行动槽继续保持暂停。暂离期间普通目标选择和自然行动资格停止，队员仍计入存续判定。召唤物身份、护盾和既有状态留在原实例上，外部时钟和被动监听按各自机制处理。 [暂离实现](../../../src/battle/state.ts) · [行动轴](../../../src/battle/timeline.ts) · [测试](../../../tests/unit/temporary-departure.test.ts)

## 计时事件与强化行动

1. `Skill03_Phase02` 循环创建同队 Assist Event `11408`，索引从 0 递增。每个事件启动时安装速度状态，并用 `BE_Index` 和 `BE_Count` 决定归一化行动延迟与最后一击资格。 [创建及初始重定向](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json#L5115) · [事件启动](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json#L5638) · [事件表](../../../../TurnBasedGameData/ExcelOutput/BattleEventConfig.json#L1812)
2. 普通事件请求白厄的一次带 `Phainon_BEInsertAction` 标签的行动。最后事件改为请求 `Skill31_SelectTarget` 并声明 `AvatarInsertAttackSelf` 优先级，预检与正在变身谓词限定同一有效请求。每个事件自己的 Phase1 末尾结束该事件。基础八事件对应七次强化动作请求和一次自动最后一击请求。 [事件回调](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json#L5315)
3. 白厄的普通行动延迟变更会重定向到当前最前计时事件。计时事件死亡时重新选择重定向目标或者清除。事件动作速度读取的是白厄 `BaseSpeed` 乘转换比例。角色 `BaseSpeed` 实时改变时更新所有当时存在的计时事件。E1 初始比例和增量来自 `140801` 参数，监听敌方击杀后重新计算并刷入现有事件速度。 [速度追踪](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json#L7316) · [有无 E1 的速度比例分支](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json#L8154) · [E1 监听](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json#L9182) · 速度参数见 `AvatarRankConfig.json#/462`

初始归一化延迟 `i / max(1,N − 1)` 是与表达式形状和索引条件一致的推导，需用计时条上的第一个、居中及最后事件实际 AV 验证。E1 数据给出初始 0.66、每次增量 0.015 和最大 0.84。最大值在当前已定位的任务中被传入显示状态，实际累加的封顶入口仍需对照。基础速度这一属性和普通速度加值存在不同入口，光锥需走基础速度的属性口径。

## 濒死、跨波与最终攻击

变身监听 `OnLimboWaitHeal`，加濒死标记，然后按 `AvatarReviveSelf` 请求 `Skill31_SelectTarget_OnLimbo`。该 Ability 读取最大生命并按 `SkillP02[1]` 乘 25% 后写回生命，有存活敌人才再请求最后一击。通常最后一击选取一名有效敌人作为调用目标，技能 Phase2 对 `AllEnemy` 结算物理伤害。该阶段清除濒死及防御状态，在伤害任务后清理剩余计时事件，循普通退出或昔涟续期路径。 [濒死入口](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json#L10032) · [回血与请求](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json#L5812) · [最后一击](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json#L6192)

根状态的收尾检查同时从回合、波次、入场、自定义事件和插入完成回调进入。检查之一要求计时事件为空且无未用的终结技或插入行动。请求带 `AliveOrLimbo` 掩码和显式预检。需要保留转阶段、清波和关卡时间到期之间的资格判定，尤其处于濒死而当前波没有活敌的窗口。 [回调清单](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json#L10120) · [收尾谓词](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json#L10411)

## 昔涟的专属诗歌

昔涟忆灵对角色 `1408` 有独立 Modifier 路径。应用时调用白厄火种模板。白厄准备终结技时快照当前和溢出火种，再按条件计算该次变身的暴击伤害加成。根状态附着时安装附属增伤与生命支付状态，特定插入动作开始时支付生命，动作结束复位门槛。攻击后，在根状态仍存续时向敌人逐次结算附加伤害。 [专属授予](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_CyreneServant_00_Ability.json#L2115) · [专属状态](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_CyreneServant_00_Ability.json#L9845)

最后一击在计算后续分支前保存剩余事件计数。昔涟续期标记存在且快照数量不大于零时，最后一击之后能按分支补毁伤并再建一批事件。濒死导致尚有事件时的最后一击，与自然耗尽适用不同条件。普通分支执行清理并移除变身状态。 [续期判定](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json#L6316) · [补毁伤、重建与退出](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json#L6556)

## 待实测裁定

- 用同一队伍比较正常退出和跨波退出，记录 Buff 剩余回合数、护盾耐久及召唤物身份，核对哪些既有对象会受关卡切波重置。另核对多名队友回归时的同 AV 顺位。
- 用基础速度增益与普通速度增益各做一次变身，取开始时、第一个正 AV 动作及末事件的可见行动值。固定一名敌人并避免中途击破，用于核对速度读取及归一化间隔。更换 E1 和清敌数量后复核封顶。
- 在同一名敌人存在、刚清波和 Boss 归零待转阶段时分别触发白厄濒死，记录恢复、最后一击、退出与切波的先后。异相仲裁另将最后一击安排在超时边界，区分同 AV 普通行动与本轮到期最后一击的资格。
- 昔涟路径以零溢出和非零溢出对照，记录终结技准备瞬间资源、附加攻击数、末次事件和是否续期。先复核原生诗歌参数映射、额外伤害的选择器和同一事件快照可见性。
