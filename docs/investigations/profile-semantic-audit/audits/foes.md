# 敌方、事件与场地双向复核

基于 086b372 和正式服 957e082。场景 A/B 使用 createEnemyProfiles，B 经 fallenProfiles 追加第二波。C 经 breakFirstWave、blackSamWave，D/F 经 acheronFirstWave、hearseWave，E 经 elationWaveOne、pamKingWave。吞神子嗣在专项报告。字段缩写 W5_Pam_00 指 Config/ConfigAbility/Monster/Monster_W5_Pam_00_Ability.json，未注变体时取下表的 ConfigCharacter 与 ConfigAI。测试名省略 tests/unit/ 和 .test.ts，顶层或集成测试另标。逐项发现见统一矩阵。

## 数据复核

从五个场景数据文件递归提取含 monsterId 和 skills 的模板。通过 MonsterTemplateConfig 定位 JsonConfig，AI 取 MonsterConfig.OverrideAIPath 或模板 AIPath。表中绑定为 ConfigCharacter.DynamicValues.Floats 中 ReadInfo.Type=SkillParam 的条数；末列逐个以技能 ID 关联 MonsterSkillConfig 后比对 ParamList 数值（缺 Value 按零），不代表各参数均已接入。技能映射以 SkillTriggerKey 为准，不能用 ID 尾数替代。

|实例|模板|Config 变体|AI 变体|绑定|同值数/快照技能数|不一致或表中缺失|
|---|---|---|---|---:|---:|---|
|claymore|4013010|W4_Claymore_00_Config|W4_Claymore_00_AI|12|6/6|—|
|eater|5023020|W5_Eater_00_Config|W5_Eater_00_AI|12|5/5|—|
|strongman|4012010|W4_Strongman_00_Config|W4_Strongman_00_AI|10|2/2|—|
|hearse|4014020|W4_Hearse_00_Config|W4_Hearse_00_AI|7|4/4|—|
|nikadory|4014012|W4_Nikadory_00_Config_WithHearse|W4_Nikadory_00_AI|27|12/12|—|
|conquest|4012060|W4_HearsePart_00_Config|Common_SequenceThree_AI|5|2/2|—|
|rocker|5013010|W4_Claymore_02_Config|W4_Claymore_02_AI|14|6/6|—|
|black-griffin|4033030|W4_Griffin_01_Config|W4_Griffin_01_AI|10|4/4|—|
|black-archer|4032050|W4_Shooter_01_Config|Common_SequenceThree_AI|5|2/2|—|
|sam|3024030|W3_Sam_01_Config|W3_Sam_01_AI|22|10/10|—|
|sting|8022012|SW_Minion01_00_Config_SamMinion|Common_SequenceThree_AI|14|4/4|—|
|celestial|5023010|XP_Elite02_03_Config|XP_Elite02_03_AI|17|5/5|—|
|reveler|3003050|W3_Figure_01_Config|W3_Figure_01_AI_Solo|15|7/7|—|
|celestial-start|5023011|XP_Elite02_03_Config_Middle|XP_Elite02_03_AI|17|5/5|—|
|celestial-end|5023012|XP_Elite02_03_Config_Small|XP_Elite02_03_AI|17|5/5|—|
|pam-king|5014020|W5_Pam_00_Config|W5_Pam_00_AI|24|7/7|—|
|alloy-nanny|5012120|W5_PamPart_00_Config|W5_PamPart_00_AI|5|3/3|—|
|fallen|5034010|W5_Fallen_00_Config|W5_Fallen_00_AI|36|8/8|—|
|sprout|5032010|W5_Witch_00_Config|W5_Witch_00_AI|12|1/2|503201001|
|unicorn|4023020|W4_Unicorn_00_Config|W4_Unicorn_00_AI|11|6/6|—|
|griffin|4023010|W4_Griffin_00_Config|W4_Griffin_00_AI|16|6/6|—|
|eagle|4022010|W4_Harpy_00_Config|W4_Harpy_00_AI|1|2/2|—|

唯一原表差异已闭合。MonsterConfig.json L179449–463 的实例 503201002 对技能 503201001 以 2 覆盖首参 2.2。extract-wave-one.mjs 调用 effectiveSkillParams，因此不应改回裸表。

## 双向核查与最小实验

* U05。W4_Griffin_00 Skill04 将主目标和相邻目标分开执行，0.25 段、末端 Retarget 与印记清理不能视为独立自然行动。Unicorn 按锁定数走不同分支。铁鹰的监听范围与召唤替换，需用旧鹰获得风行后重招、无其他候选的单鹰场面区分。B 的 Witch Skill02 在同一 OnStart 先 AddModifier，再 HealHP。哈希 -843400260、-1300911487、501934989、-1820862454 分别读取 Skill02 下标 2、3、1、0。Buff.OnStack 对 TeamDark 写 AllDamageTypeAddedRatio。现有数值测试仅按最终 HP 和屏障断言，治疗时读取反馈层数能区分。另见 composable-runtime/fallen-profile.md。
* U04。Griffin_01 Skill04 首段 Retarget 每个目标单独读取侵蚀，后续三个 AllEnemy，最后移除 Controller 和 V2。关注有角色在首段后被动治疗的情况。Sam 甲壳的攻击身份与四虫亡语要独立检查，不能将临死未离场虫当作常规随机候选。
* U02。scenario-d/mechanics/hearse.md 及 decisions.md 的主从 HP、左至右对应、破甲过量计入与转阶段边界继续适用。不同主体的离场回调需保持各自来源。原生 OnBeforeDying 与模拟器 entityDied 的时间差，须以同次范围致死且触发其他死亡资源的组合实测，不能据字段名移动全局时序。
* U06。XP_Elite02_03 的分裂结算依照 ELA-D030。W3_Figure_01 的 AI_Solo 含 OneMore 分支，但常规 Ability 没有可直接证明第二动生效的同名施加。不能只依决策图给盛会补行动。E 的 30150 使用 ELA-D015 单一阿哈，保姆劳动依据 ELA-D013/014。保姆友方变化形态与敌方 PamPart 是不同来源，不能互相代替证明。
* Pam 和 PamPart 逐项核对 OnStart 中的 DamageByAttackProperty、AttackData.HitSplitRatio 和最终 DamagePerformFinish。三项群攻目标都是 AllEnemy，两项单攻都是 AbilityTargetEntity，单次攻击、多个伤害任务。Skill06 先 RemoveModifier Charge，再伤害，再移除 Protect_Weakness。Skill04 在 DamagePerformFinish 后才对 AllEnemy 添加劳动，不能沿用战前死者。构造一个低血和一个高血单位，检查后者仍有劳动，前者无状态且不阻塞。JDOLDFECMPL 的回调派发时点不能单据其出现位置证明。
* 证据限度遵循 HSR-Battle-Engine-Audit/03-modifier/report.md L41–43 和 05-context-expression/report.md。层数上限与首次 OnStack、Retarget 和随机消费分别评估。此表为有效行为审阅及数值回查，未解释上游全部未接入分支。

帕姆王 Skill02 为 0.18 × 4 + 0.28，04 为 0.2 × 3 + 0.4，06 为 0.05 × 10 + 0.5。敌方合金保姆 01 为 0.2 × 5，02 为 0.2 + 0.1 × 3 + 0.5。各技能 HitSplitRatio 之和为 1，SPHitRatio 均为 1。继续按仓库同类敌方单攻击的分段回能预算核验。
