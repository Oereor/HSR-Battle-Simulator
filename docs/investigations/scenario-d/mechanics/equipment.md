# Scenario D 装备研究

## 数据与执行入口

Observed。4.7.0 上游 `957e082a`。取 `TurnBasedGameData/Config/ConfigAbility/Equip/` 下所列文件的 `AbilityList[Name]`，从 OnStart 添加主 Modifier，沿 `Modifiers.*._CallbackList[].CallbackConfig` 展开成功及失败分支。各表达式的 DynamicHashes 对应同一 Ability 的 DynamicValues.Floats.ReadInfo.Index，下表 p0 等表示从 0 开始的索引。输入按 `scripts/acheron.lock.json` 锁定，具体值可查 `src/battle/data/acheron-moc.json` 的 players[].lightCone.params、relicSets[].bonuses[].params。

Derived。静态属性由面板输入承担。动态行为通过 `src/battle/profiles/equipment.ts` 的 composeEquipment 挂接，依赖装备 ID、命途、已穿件数及对应 Ability。光锥命途不符时不加载该光锥能力，遗器仍按件数处理。无 Ability 的二件套不重复加属性。

## 光锥

Observed。文件名在源数据中拼作 `EquipmemtAbility.json`。四个主 Modifier 均为 MEquip_编号_Main。

| 使用者与原生 Ability | 原生判定和效果 | 运行时检查 |
|---|---|---|
| 黄泉 21044 叠三 | OnBeforeHitAll → ByAny 检查 DamageDefenderEntity 的 STAT_SpeedDown 或 STAT_DefenceDown。ModifyDamageData.Attacker_CriticalDamage 用 -716465292 读 p1=36% | 逐目标、逐段检查。p0=12% 暴击率属静态项。两种条件同时满足也只增加一次 |
| 花火 21018 叠一 | OnAfterSkillUse → Ultra → ModifyActionDelay，AllLightTeam 用 1619575023 读 p0=16% | 全体可自然行动队友同时提前，不含浮元和倒计时 |
| 千冶·刃 22000 叠五 | OnAfterAttack → Retarget AttackTargetList，含 IncludeLimbo，STAT_DefenceDown，随机取至多一个。ModifySPNew 作用于 ModifierOwnerEntity，-1310925223 读 p1=8 | 任一符合即一次回能，目标选择不改变受益者。p0=40% 效果命中属静态项。减速单独存在无效 |
| 灵砂 21021 叠一 | OnPhase1 → Retarget AllTeammate，ByCompareSPRatio.Less，1181250513 读 p0=50%。随机至多一人，ModifySPNew 作用于 ParamEntity，-1310925223 读 p1=8 | 自然回合开始检查，排除自己、无能量条角色及召唤物。等于 50% 无资格。无目标不产生随机窗口 |

维护者裁定见 [decisions](../decisions.md)。黄泉不进入等价交换候选。以上两件回能光锥均按受益者能量恢复效率计算。

## 遗器

Observed。前四项在 `RelicAbility.json`，第五项在 `Equip33.json`，末项在 `Equip31.json`。主 Modifier 为 MRelic_套装编号_Main。

| 套装与 Ability | 分支、参数及作用对象 |
|---|---|
| 110/4 · 51101 | OnAfterSkillUse → Ultra → ModifyActionDelay。1098494600 读 p0=25%，只提前装备者。黄泉与千冶·刃分别持有 |
| 314/2 · 53141 | OnEnterBattle 优先级 -80 且波次为 1。AllTeammate.RemoveServant 中与 Caster 同命途者大于 0 才加 Sub，OnStack 读取 1000476844 即 p1=12% 暴击率。装备者自身不计数 |
| 121/4 · 51211 | OnBeforeSkillUse → Skill 或 Ultra，存活友方主目标恰好 1 且副目标 0。角色 1313 有另行覆盖忆灵的特例。Sub 按施放者替换，OnStack 用 201172054 读 p0=18% 暴伤乘层数，-1384161050 读 p1=2 回合，1500302961 读 p2=2 层上限 |
| 308/2 · 53081 | OnEnterBattle 优先级 -80 且波次为 1。-100454402 读 p1=120，速度达到阈值后 -1642612682 读 p2=40% 提前。花火和千冶·刃分别判定 |
| 125/4 · 51251 | OnStack 为自己加 Sub，CasterServant 使用 Sub2。首次及 OnPhase1 设置 Flag。OnAfterDealHeal 检查 Flag 和受治疗者集合 RemoveBattleEvent -Caster -CasterServant。成功消耗 Flag，Buff 用 -77833529 读 p0=6% 基础速度，660618749 读 p2=2 回合。Buff2 光环用 -2100862118 读 p1=15% 暴伤，排除普通召唤物，OnDestroy 移除同源子状态 |
| 320/2 · 53201 | OnStack 和 OnListenCharacterCreate 为本人或 CasterServant 加 Sub。速度先检查 909800139 读 p2=180，再检查 590006608 读 p1=135，分别用 -1735513050 读 p4=20% 和 -164417375 读 p3=12% 治疗量。浮元非忆灵，不接受额外的 Sub |

## 验证及限制

Derived。执行 `pnpm exec vitest run tests/unit/acheron-equipment.test.ts`，14 项通过。以独立 Runtime 装载虚无角色大丽花、同谐开拓者和娜塔莎（AvatarConfig 1105，Priest）的替换装备。仅测装备行为，使用合成数值与技能，不调用替代者的角色天赋。观察到双目标两段攻击只回 8×1.2，等价交换 49→57.8，翁瓦克 119/120 断点，巨树在 134/135/170/180 和甘霖变速前后的各档。额外验证半能量、不持普通能量条、浮元、命途错误、件数不足及无随机候选。

Inferred。当前状态识别通过目标 resolved 中负的 def 或 spd 项代理行为标志，不保证覆盖无面板变化的原生标志。22000 的 Retarget 结果对当前效果等价，未复原客户端随机数消耗。巨树采用动态速度读取，原生属性重算的内部细节无法仅从创建回调证明。司铎测试覆盖施放过程内的暴伤快照及施放后的层数与受益者，未覆盖角色 1313 的分支。以上测试不能替代整场录像验证。
