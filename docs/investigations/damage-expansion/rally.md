# 第一波侵蚀与焕新

锁定数据的 TextMapCHS 13575778669743422184 和 8882671511245204536 明示主动消耗全额转入，回复解除时获得焕新，效果持续到下一次攻击。此处只处理我方被侵蚀，与黑萨姆自身的旋覆甲壳分开。

## 配置链

在 TurnBasedGameData 的 Config/ConfigCharacter/Monster 下读取 Monster_W4_Griffin_01_Config.json 和 Monster_W4_Shooter_01_Config.json 的 DynamicValues.Floats.ReadInfo。以 Config/ConfigAbility/Monster/Monster_W4_Griffin_01_Ability.json 的 Skill01_Phase02 和 Shooter_01_Skill01_Phase02_Insert 为入口，追踪传入 RallyHP_Controller_V2 的参数。索引从 0 起。

|动态参数|403303001 Skill01 哈希 / 索引|403205002 SkillP01 哈希 / 索引|数值|
|---|---|---|---|
|RallyTransferRatio|1215271821 / 1|-147244550 / 0|0.5|
|Rally_HealPercentage|-2085746903 / 2|1794976316 / 1|0.2|
|Rally_HealUpRatio|-492738322 / 3|-2028083939 / 2|0|
|Rally_Strongth_AllDamageTypeAddedRatio|1057535530 / 4|-1089063255 / 3|0.5|

以下为 Monster_AML_Minion02_01_Ability.json 中回调与后缀表达式的推导，尚无录像对照。设受击前后 HP 比例分别为 b、a，侵蚀回复阈值为 T。

- Controller_V2 的 OnBeforeBeingHitAll 与 OnAfterBeingHitAll 记录实际生命变化。首次 T = a × (1 − r) + b × r。后续受击 T += (a − b) × (1 − r)。因此实际损失的一半进侵蚀，初次受击之前已损失的生命值不计入。
- RallyHP_V2 的 OnStack 写入比例 T。主动耗血保留 T，侵蚀量为 max(0, T × 最大 HP − 当前 HP)。主动耗血不会自行激活侵蚀。
- OnBeforeAttack 清零 HealCount。OnAfterHit 以目标 HealMark 去重。OnAfterAttack 的表达式为 HealCount × HealPercentage × (T − CurrentHPRatio) × MaxHP_DownScale × 1，且 IsHealRallyHP=true。本场敌方容量为 5。三段打两人共回复剩余侵蚀的 40%，五人回复 100%。
- OnHPChange 在生命增加并达到 T 时移除状态并添加 RallyHP_V2_Strongth。OnBeforeAttack 置 TriggerFlag，OnBeforeHitAll 修改 AllDamageTypeAddedRatio，OnAfterAttack 消耗。下一次攻击的普通伤害各段均加 50% 增伤，击破与超击破不读取这个乘区。狮鹫 Skill04 直接移除侵蚀不触发焕新。
- 非零 HealUpRatio、DirtyHP 上限变化及极端嵌套攻击不在本队已测范围。主动耗血、连续受击、多段去重、治疗解除和下一次攻击见 tests/unit/rally.test.ts。

## 第一波其他参数

ConfigAI 的 Monster_W4_Claymore_02 和 Monster_W4_Griffin_01 均从 AIFlag=1 开始。使用 OneMorePerTurn 及蓄力限制。狂徒 Skill05 加速取参数 0，时长取参数 4。狮鹫 Skill02 最多召唤两只，弓手不自然行动。ShadowControl 中 HPDelta 读取 405019596（参数 0，HP 乘 0.7），AttackDelta 读取 910189051（参数 1，攻击乘 0.8），OnBeforeDying 读取 -322259249（参数 2，召唤者最大 HP 的 12%）。召唤死亡回调目前映射到 entityDied，需核对同段致死顺序。狮鹫 Skill04 首段附加侵蚀参与 HitSplitRatio 的计算、狂徒蓄力中断和站位在无实机证据时均按推导处理。未实现其他队伍才有的阿哈时刻打断狂奏分支。
