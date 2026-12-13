# 叠加策略目录

Configured · 以 HSR-Battle-Engine-Audit 03-modifier/definitions.tsv 的路径与 JSON Pointer 核对 957e082a。对照 2c8a2185 的 Config 差异未见 Stacking 或 Modifiers 增删，与 policy-values.tsv 一致。限 catalog.py 语料。

|策略|核心|RT|示例|
|---|---:|---:|---|
|ReplaceByCaster|3543|27|Equip33 Sub|
|Replace|2071|104|MEquip_23042_AllDamageTypeTakenRatio|
|ReplaceByCasterAbility|211|0|MGridFight_Equipment_Normal_0101|
|Multiple|188|3|Modifier_Activity_FateRin_Card_Ability_2004|
|Refresh|71|2|MActivity_FateReiju_02_Main|
|EntityUnique|60|0|MAvatar_Advanced_BlackSwan_00_Rank01_FireResistanceDown|
|Merge|20|0|MBattleEVent_GridFight_S2_Fugue_00_BreakFragile|
|RetainGlobalLatest|11|0|MActivity_Fate_AssassinBE_Base_AimTarget|
|ReplaceByCasterOrUnStack|10|0|MEquip_21032_Buff1|
|RetainGlobalLatestUnique|9|0|MAvatar_Advanced_Kafka_00_Friend_Mark_Main|
|Prolong|5|0|MAvatar_JingYuan_00_BattleEvent|
|ReplaceButKeepLifeTime|3|0|MMonster_W4_FireProwler_01_IF_Bonus_AllDamageTypeAddedRatio|

Confirmed / Configured · ExcelOutput/EquipmentSkillConfig.json 23042 S1 同类不可叠加。Config/ConfigAbility/Equip/Equip33.json 330–376 OnBeforeSkillUse 筛选 Servant，向 AllDarkTeam 传动态时长与倍率。1449–1487 易伤 Replace，OnStack → StackProperty 写入 AllDamageTypeTakenRatio。Sub 使用 ReplaceByCaster。

Derived · 按目标实例和显式易伤组唯一化，双 S1 仅 18%，分开检查乘区、状态和各召唤者余额。跨配置不能仅按同名键合并，见 03-modifier/report.md HideMonsterHUD。

Unknown · 后施覆盖仅为假说。异叠影顺序、刷新时钟、引用和回调待证。固定攻击，S5→S1 及反向各隔一个敌方回合，核对即时倍率与消失时点。未用枚举仅列目录。
