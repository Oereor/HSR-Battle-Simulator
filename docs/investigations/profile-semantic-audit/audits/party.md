# U01、U03、U04 角色、忆灵与场上时钟

基线 086b3725，正式服 957e082a。源于 profiles/allies.ts 的 ProfileRegistry。逐项记录见 [party.tsv](party.tsv)，列与统一矩阵的角色部分对应。测试定位是已有邻近覆盖，实验建议不是已获实机结果。条目仅裁定列出的具体行为，未将通过路线视作角色全技能证明。

## 双向核对入口

配置侧读取 Config/ConfigCharacter 的 SkillList 和 DynamicValues.Floats，按 ReadInfo 的 TriggerKey 和 Index 追至 ExcelOutput 的 AvatarSkillConfig、AvatarServantSkillConfig，核查 Config/ConfigAbility 的实际技能、Modifier 与回调。表内文件名省略对应目录及 _Config.json、_Ability.json 后缀。SkillParam 栏列出每组已绑定下标，未填槽不当作默认零。表中仅列有绑定的组，入口列另含无独立参数的技能。共享 Common 不重复列入。角色形态、开放星魂与资格以 allies.ts 和 integration/legality.test.ts 为界。

|配置名|技能入口|SkillParam 下标|对应审计|
|---|---|---|---|
|Avatar/Avatar_Archer_00|01, 02, 21, 03, P01, Maze|01[0], 02[0,1,2,4], 03[0–2], P01[0], Maze[0,1]|1014–15|
|Avatar/Avatar_Cerydra_00|01, 02, 03, P01, Maze|01[0], 02[0–4], 03[0,1], P01[0–3]|1017|
|Avatar/Advanced/Avatar_Advanced_Sparkle_00|01, 02, 03, P01, Maze|01[0], 02[0–3], 03[0–4], P01[0–3], Maze[0,1]|1016|
|Avatar/Avatar_Castorice_00|01, 02, 03, 21, P01, Maze|01[0], 02[0–2], 21[0–2], 03[0–3], P01[0–3], Maze[0,1,3]|1001–02|
|Servant/Servant_CastoriceServant_00|01, 02, 21, 22, 23, P01, P03, P04|01[0], 02[0–4], P01[0], P03[0,1], P04[0–3]|1003|
|Avatar/Avatar_Evernight_00|01, 02, 03, 21, P01, Maze|01[0], 02[0–5], 03[0–3], P01[0,1,2,5,6], Maze[0]|1004|
|Servant/Servant_EvernightServant_00|01, 11, P01, P03, P04|01[0–3], 11[0–2], P01[0,1], P04[0–2]|1005|
|Avatar/Avatar_Cyrene_00|01, 02, 03, 31, 11, P01, Maze|01[0,1], 02[0–2], 03[1,2], 11[0–2], P01[0–2]|1010|
|Servant/Servant_CyreneServant_00|01, 02, P01, P03, CY01, CY02, CY03, CY04, CY05, CY06, CY07, CY08, CY09, CY10, CY11, CY12, CY13, CY14|01[0,1], 02[0–2], CY01[0,1], CY02[0–2], CY03[0–2], CY04[0,1], CY05[0–5], CY06[0–3], CY07[0,1], CY08[0–2], CY09[0–8], CY10[0–3], CY11[0,1], CY12[0–2], CY13[0–4], CY14[0,1], P01[0]|1011–13|
|Avatar/Avatar_Hyacine_00|01, 02, 03, P01, Maze|01[0], 02[0–3], 03[0–6], P01[0–4], Maze[0–3]|1007|
|Servant/Servant_HyacineServant_00|01, P01, P03, P04|01[0,1], P01[0–4], P03[0,1], P04[0]|1006–09|
|Avatar/Advanced/Avatar_Advanced_Sam_00|01, 02, 03, 11, 21, P01, Maze|01[0], 11[0,1], 02[0–3], 21[0–7], 03[0–3], P01[0–3], Maze[0–2]|1018–19|
|Avatar/Avatar_Constance_00|01, 02, 03, P01, Maze|01[0], 02[0–2], 03[0–2], P01[0–4], Maze[1]|1020–21|
|Avatar/Avatar_Fugue_00|01, 02, 03, 11, P01, Maze|01[0], 11[0,1], 02[0–5], 03[0], P01[0,1], Maze[1,3]|1022–23|
|Avatar/Avatar_PlayerGirl_20|01, 02, 03, P01, Maze|01[0], 02[0,1], 03[0–2], P01[0], Maze[0,1]|1024|
|Avatar/Avatar_Acheron_00|01, 02, 03, 31, 32, 33, 34, P01, Maze|01[0], 02[0–2], 03[0,1,2,4], P01[0,1], Maze[0,1]|1025–26|
|Avatar/Avatar_MortenaxBlade_00|01, 11, 02, 21, 03, 31, P01, Maze|01[0], 11[0], 02[0–3], 03[0–7], 31[0], P01[0,1], Maze[0,1]|1027–28|
|Avatar/Avatar_Lingsha_00|01, 02, 03, P01, Maze|01[0], 02[0–3], 03[0–5], P01[0–7], Maze[0]|1029–30|

## 从实现反查的限制

- B/F 有两种独立压缩。长夜月攻击去重需要攻击身份，小伊卡待治疗只检查伤标。若五次实际降血，允许五次忆质与一次伤标同时成立。遐蝶的负向 HP 账还要区分死龙在场、爆炸锁和新蕊封顶，不能只比最终总额。治疗重置边界的未知项见 PSA-1002。
- A/B/F 风堇治疗量按每笔读取。既有调查明确保留了晨曦前置与后置的区别，不能把最终面板吻合外推到治疗途中。A/D 花火使用 Advanced 配置，不能套用基础形态。A 的军功按技能语义判收益，角色可复制性另查。
- C 使用 Advanced_Sam。25% 治疗与两回合植弱是配置 1436–1473 明写的常数。多段倍率预读另立 PSA-1018。Constance 的 EqualSplitInTargets 同时出现在成功与失败分支，只有一条会执行。当前 profiles 默认有正常可选敌人，如果前置状态触发最后存活者离场，原生 AllEnemy 回退是否纳入濒死目标仍需另证。
- D 的黄泉洗牌后排序可由单次并列抽样表达选中集合，前提是稳定排序及同权。千冶·刃与浮元都用请求，但倒计时、插入资格、伤害主体和行动身份不同，未把其中任何规则提升为通用限制。

## SEM 适用性

矩阵按行为列直接影响的 SEM。所有角色共同核对 13 参数、14 装配和 15 历史适用性。01–08 追踪实际写入、回调、去重、读取、条件、状态、资源和多段。09–11 对有父子、实体或预约的链追踪死亡、重入和取消。12 针对存在多候选随机操作的链，纯确定性换算和玩家主动选人不推断随机边界。poems.ts 仅做读值、受益人和字段校验，发放、叠层、消耗及召唤均归入提供方与消费方。角色使用玩家输入或明确的自动步骤，未为这些角色假设额外敌方 AI。武器、套装和敌方由各自报告核对。
