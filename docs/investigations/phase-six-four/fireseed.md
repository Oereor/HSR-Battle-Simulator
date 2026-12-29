# Phase 6.4.1 · 白厄的技能目标与回能触发

使用本地 TurnBasedGameData v4.8.0，提交 `dde48a7383175f4f12782d145f57c3054d3a5c93`。本记录覆盖被选作技能目标、行迹回能、星期日终结技与镜中故我的每波回能。配置推导和待观测的运行时语义分开记录。

## 技能目标

白厄的常态天赋 `140804 / SkillP01` 激活 `Avatar_Phainon_00_PassiveSkill01`。其施法前监听要求施法者与白厄不同且白厄没有变身状态。后续分支依据 `ByCurrentSkillTargetType(IsDynamic=True)`。

| 配置分支 | 触发及消费 |
| --- | --- |
| 静态技能目标 | 在 `OnListenBeforeSkillUse` 查施法者的主目标列表与子目标列表。任一包含白厄即执行一次加火种模板。即使两个列表均包含他，也只进入同一个成功分支。 |
| 动态技能目标 | 在施法前安装 `M_Phainon_00_SkillTargetSubListener`。白厄收到 `OnBeforeBeingAttacked` 或指定标记的 `OnModifierAdd` 时执行加火种模板并移除监听。施法结束也移除监听。标记选择包括 `AttackSign`、`TeamAction`、两个具名敌方攻击标记和 `MCommon_SkillTarget`。 |

证据见 `Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json` 的 `/AbilityList/24/Modifiers/MAvatar_Phainon_00_PassiveSkill01/_CallbackList/1`（7392–7488 行）和 `/AbilityList/24/Modifiers/M_Phainon_00_SkillTargetSubListener`（7493–7571 行）。

`/GlobalTemplates/0`（12478–12543 行）统一加 1 点火种，并独立判断触发来源是否在除自己以外的同队单位列表，命中时施加暴击伤害增益。天赋的增益倍率和持续时间由 `Config/ConfigCharacter/Avatar/Avatar_Phainon_00_Config.json` 824–835 行绑定到 `SkillP01[0]` 和 `[1]`。`ExcelOutput/AvatarSkillConfig.json#/4880/ParamList` 的技能等级 1 为 15%、3 回合，`#/4889/ParamList` 的等级 10 为 30%、3 回合。主资源在满额时转为溢出计数，见 `/GlobalTemplates/1`（12546–12615 行）。`140803` 终结技开销为 12，见 `ExcelOutput/AvatarSkillConfig.json#/4865/SPNeed`。溢出计数的后续使用和限制由变身路径继续调查。

## 行迹回能

`1408102 / PointB2` 激活 `Avatar_Phainon_00_SkillTree02`。在 `OnListenBeforeSkillUse` 中，施法者属于 `AllTeammate.WithBattleEvent` 时装上回能监听。监听创建时设置 `_isSkill=1`，施法结束时移除。

`OnSPChange` 要求来源也属于 `AllTeammate.WithBattleEvent`，`_isSkill` 至少为 1，原回能参数 `ParamValue2` 大于等于 0，并且能量修改任务携带 `EnumIndex=6, Value=1`。成功后先设 `_isSkill=0` 再添加火种，故该监听窗口最多消费一次。数量来自 `PointB2` 参数索引 2，即 1。该回调独立于技能作为目标的监听，资格条件无需读取主、子目标列表。

- `Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json#/AbilityList/28/Modifiers/M_Phainon_00_SkillTree02/_CallbackList/1` 与 `/2`（8779–8825 行）记录监听的开启和清理。
- 同文件 `/AbilityList/28/Modifiers/M_Phainon_00_SkillTree02_SubListener/_CallbackList`（8923–9057 行）记录来源、原值、标签、消耗顺序和增量。
- `Config/ConfigCharacter/Avatar/Avatar_Phainon_00_Config.json` 957–962 行把动态键 `1991217003` 绑定到 `PointB2[2]`。参数见 `ExcelOutput/AvatarSkillTreeConfig.json#/3912/ParamList/2`。

## 星期日终结技与镜中故我

| 路径 | 上游任务顺序 | 白厄火种的配置推导 |
| --- | --- | --- |
| 星期日终结技 `131303` 指定白厄 | `FriendSelect` 将目标传给 Phase01、Phase02。Phase02 对 `AbilityTargetEntity` 请求固定回能，参数为目标最大能量的 20%。`PointB1` 激活时至少请求 40 点。任务携带行迹监听所需标签。随后清理旧受福者并赋予新受福者。该阶段末尾另一条普通回能任务作用于星期日本人，无该标签。 | 施法前目标事件加 1。白厄激活 `PointB2` 时，结算回能再加 1。维护者实机裁定确认从 8 点开始，行迹开启到 10，关闭到 9。两次增加之间无法预约白厄终结技，增加火种不形成独立技能结算节点。 |
| 镜中故我 `23019` 每波回能 | 首波 `OnEnterBattle`（优先级 -80）将 `MEquip_23019_Sub2` 施加至 `AllTeamMember`。首次由该状态的 `OnCreate` 固定回能，后续波次由同一状态的 `OnEnterBattle` 在波次大于 1 时再次固定回能。两处显式目标均为状态持有者，均未声明星期日使用的标签。 | 这条切波装备任务没有确认的技能目标事件，也没有行迹要求的技能窗口和回能标签。配置推导为无火种。引擎应以装备身份记录该回能，即使它发生在其他行动的波次转换中。 |

- 星期日的目标绑定见 `Config/ConfigCharacter/Avatar/Avatar_Sunday_10_Config.json` 119–131 行。该文件 243–268 行及 353–358 行给出技能与行迹参数索引。数值见 `ExcelOutput/AvatarSkillConfig.json#/4046/ParamList`、`#/4055/ParamList` 与 `ExcelOutput/AvatarSkillTreeConfig.json#/3287/ParamList/0`。
- `Config/ConfigAbility/Avatar/Avatar_Sunday_10_Ability.json#/AbilityList/5/OnStart/2` 为 Phase02 调用。Phase02 的 `/AbilityList/6/OnStart/4` 至 `/6` 计算回能，`/8` 执行带标签的恢复（2270–2290 行），`/10` 处理受福者（2300–2437 行），`/13` 处理星期日自身回能（2623–2635 行）。
- `ExcelOutput/EquipmentConfig.json#/78` 绑定实际装备及技能 ID 23019。叠影数据 `ExcelOutput/EquipmentSkillConfig.json#/390` 至 `#/394` 的参数索引 4 为 10、12.5、15、17.5、20。此索引由 `Config/ConfigAbility/Equip/EquipmemtAbility.json` 16925–16930 行显式绑定。该文件 `/AbilityList/94` 的首波标记及回能见 16761–16886 行。根目录副本 `Config/ConfigAbility/EquipmemtAbility.json#/AbilityList/59` 具有同样的回调及无标签写法（8927–9050 行），动态读取结构不同，数值索引以有显式绑定的 `Equip/` 版本为据。

## 实机裁定与待验证对照

1. **星期日终结技实机裁定。** 从 8 点开始，仅指定白厄时，白厄 `PointB2` 开启到 10、关闭到 9。上游比较的是原请求值且允许零。实机裁定验证了星期日这条来源在白厄没有普通能量条时仍可触发，其他来源或能量已满的回调派发需分别核对。
2. **技能内边界实机裁定。** 两条火种增量之间不能预约终结技，火种获取不形成独立技能结算节点。受福者与技能结束后的预约先后仍可纳入事件轨迹回归。
3. **装备跨波时的资格。** 以装备镜中故我的队伍在常态白厄存活且火种未满时切波，记录波次转换前后火种，并选一名能量未满的队友确认装备回能已发生。配置预期白厄增量为零，普通队友按叠影获得固定回能。
4. **嵌套技能和来源展开。** 现有证据支持单次临时监听只能消费一次，仍需核实子 Ability、技能复制和插入技能会否安装新监听或提前清理父监听。动态目标分支的攻击事件及指定目标标记可能来自不同步骤，需按代表 Ability 路径核实。队友别名对召唤物及忆灵的展开也待核实。

公共事件需保留技能执行身份、明确的主目标与子目标集合，以及动态目标资格真正确定的阶段。固定回能的请求事实需携带发起者、效果来源、目标、请求值、标签和技能执行上下文，即使普通能量实际变化为 0。现有 `energyChanged` 仍适用于依赖实际增量的监听。派发规则与多个回能请求的消费范围以这些对照验证，避免将普通能量槽的结果用于推断火种资格。
