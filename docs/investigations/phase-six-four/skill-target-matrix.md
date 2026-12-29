# Phase 6.4.1 · 技能目标语义与火种触发矩阵

以本地 TurnBasedGameData v4.8.0 的 `dde48a7383175f4f12782d145f57c3054d3a5c93` 为上游。角色范围以战斗模拟器的 [角色注册表](../../../src/battle/profiles/character-definitions.ts) 为准。矩阵登记 22 个既有 Avatar/form 条目和 4 名新增角色，另登记召唤、回能装备及正式场景中的代表路径。每名角色至少列一个待验证用例，其余未列出的技能、形态与星魂分支仍待逐项追踪。

**读法。** “推导 +1 / 0”指当前已追踪的路径符合或不符合静态条件，实际派发仍待验证。“待查”指证据不足以归类。白厄处于常态、来源为其他单位是目标触发的前提。是否点了选目标按钮、最终命中谁、给谁上了状态或回了多少普通能量都无法单独判定。每次施法的静态主/子目标命中同一个谓词分支。动态分支另读受击或目标标记回调，回能行迹单独读合资格的带标签请求。完整条件、去重边界和星期日对照见 [火种监听调查](fireseed.md)。

证据路径缩写中的 `C/`、`A/`、`S/`、`B/` 和 `E/` 分别指上游 `Config/ConfigCharacter/Avatar/`、`Config/ConfigAbility/Avatar/`、`Config/ConfigCharacter/Servant/`、`Config/ConfigAbility/Servant/` 和 `Config/ConfigAbility/Equip/`。表中的测试栏是计划中的火种断言。现有场景、夹具和测试不等同于已经验证了火种，文末单独列出可复用的证据。

## 已接入角色

| 来源、Skill ID 或 Ability | 原生选取与实际效果目标 | 火种与额外回能资格 | 证据与待验证用例 |
| --- | --- | --- | --- |
| 瓦尔特加强 `1004/1 · 1100402` | 战技选敌并弹射敌人，角色入口另声明全体队友为子目标 | 目标待查。若施法前的有效子目标包含白厄，则推导 +1。无已知独立回能路径 | `C/Advanced/Avatar_Advanced_Welt_00_Config.json#/SkillList/1`。对比主目标、子目标和连续弹射的日志 |
| Archer `1015/0 · Skill02 / Avatar_Archer_00_Skill02_Phase01` | 每次战技选敌，连发子动作与伤害段需要分别追踪 | 已追到的敌方目标推导 0。连发回调次数待查 | `C/Avatar_Archer_00_Config.json#/SkillList/1`。以现有混沌首波连发夹具区分技能执行和伤害段 |
| 希儿加强 `1102/1 · 1110202、1110203` | 战技及终结技均单选敌方。击杀后有独立的再现请求 | 这两条静态目标路径推导 0。额外回合需要独立身份 | `C/Advanced/Avatar_Advanced_Seele_00_Config.json#/SkillList/1`、`/2`。对比触发与未触发再现 |
| 灵砂 `1222/0 · 122202、122203` | 战技和终结技选敌全体，角色技能同时影响队友治疗。浮元见下表 | 直接技能目标推导 0。队伍治疗资格与火种资格分开 | `C/Avatar_Lingsha_00_Config.json#/SkillList/1`、`/2`。白厄受全队治疗且未在敌方目标表 |
| 忘归人 `1225/0 · 122502` | 战技选择单个队友并授予增益 | 选白厄时推导 +1。自身回能不计给受益者 | `C/Avatar_Fugue_00_Config.json#/SkillList/1`。指定白厄与指定其他队友作对照 |
| 花火加强 `1306/1 · 1130602、1130603` | 战技选择单个队友并施加拉条与增益。终结技自动选全队 | 战技指定白厄推导 +1。终结技是否将白厄放入监听可见的目标表待查。回战技点不属回能 | `C/Advanced/Avatar_Advanced_Sparkle_00_Config.json#/SkillList/1`、`/2`。核对终结技首次的满队及队友离场条件 |
| 黄泉 `1308/0 · 130802、130803` | 战技选敌并标邻位，终结技含群体入口和三次单敌斩击 | 敌方目标路径推导 0。多次目标窗口不能直接当作多个白厄事件 | `C/Avatar_Acheron_00_Config.json#/SkillList/1` 至 `/6`。区分终结技、斩击子 Ability 和结算列表 |
| 流萤加强 `1310/1 · 1131002、1131003、Skill21` | 常态战技选敌、自身回能。终结技选择自身，进入强化并创建倒计时。强化战技选敌及邻位 | 这些目标路径推导 0。自身回能和倒计时均无白厄行迹回能证据 | `C/Advanced/Avatar_Advanced_Sam_00_Config.json#/SkillList/1` 至 `/4`。分别检查强化转换与倒计时开始 |
| 大丽花 `1321/0 · 132102、132103` | 战技选敌与邻位，同时建立区域。终结技选全体敌人，舞伴和效益另有来源 | 当前已追踪的敌方目标推导 0。舞伴状态、追加及区域作用待按产生路径检查 | `C/Avatar_Constance_00_Config.json#/SkillList/1`、`/2`，Profile 的 `zone` 及 `afterAttack`。对照白厄作为舞伴或仅受区域效果 |
| 遐蝶 `1407/0 · 140702、140703` | 战技选敌及邻位，终结技选择施法者并创建死龙 | 这些目标路径推导 0。生命消耗和召唤产生的状态另行核对 | `C/Avatar_Castorice_00_Config.json#/SkillList/1`、`/2`。对比普通战技、强化与召唤 |
| 风堇 `1409/0 · 140902、140903` | 战技和终结技入口均为全体队员，与队伍治疗和忆灵创建同一施法发生 | 白厄出现在监听可见的主或子目标列表时推导 +1，自动全队目标是否正常派发待核对。普通回能任务只给施法者 | `C/Avatar_Hyacine_00_Config.json#/SkillList/1`、`/2`；`A/Avatar_Hyacine_00_Ability.json#/AbilityList/3/OnStart/10`、`/AbilityList/6/OnStart/17`。对比同样是全队治疗的灵砂 |
| 刻律德菈 `1412/0 · 141202、141207` | 战技单选队友。秘技开场以独立用法调用战技。军功复制和带增益目标分别追踪 | 战技选白厄加 1。E1 对 `AbilityTargetEntity` 的固定回能携带白厄行迹标签，激活该行迹再加 1。两条件通过开场实际 Profile 测试。其他复制边界仍待对照 | `C/Avatar_Cerydra_00_Config.json#/SkillList/1`、`/4`；`A/Avatar_Cerydra_00_Ability.json` 1780–1809 行；[E0/E1 回归](../../../tests/integration/phase-six-four.test.ts) |
| 长夜月 `1413/0 · 141302、141303` | 战技选施法者并建立忆灵关系，终结技选全体敌人 | 当前目标路径推导 0。忆灵入场和状态受益待查 | `C/Avatar_Evernight_00_Config.json#/SkillList/1`、`/2`。区分召唤与忆灵技能 |
| 昔涟 `1415/0 · 141503、141508` | 终结技角色入口写施法者，Phase01/02 使用全体队员。创建忆灵后分别满普通能量与特殊 SP。强化普攻选敌，另列全队为子目标 | 角色入口与子 Ability 的目标派发待查。带白厄的满特殊 SP 是独立资源写入。强化普攻子目标需单独核对 | `C/Avatar_Cyrene_00_Config.json#/SkillList/2`、`/4`；`A/Avatar_Cyrene_00_Ability.json#/AbilityList/8/OnStart/11`、`/12`。记录进入和结束事件，区别满量赋值与加 1 |
| 火花 `1501/0 · 150102、150103` | 战技选敌及邻位，终结技选全体敌人。强化及奖品另有步骤 | 当前两条敌方目标路径推导 0，额外请求另查 | `C/Avatar_Sparxie_00_Config.json#/SkillList/1`、`/2`。对比强化普攻/欢愉技与奖品附加效果 |
| 真珠 `1503/0 · 150302、150303` | 战技自动选择全队，终结技选择单个队友。行迹可经监听为施法者回能 | 终结技选白厄推导 +1。战技的有效目标列表待查。监听回能资格待查 | `C/Avatar_Pearl_00_Config.json#/SkillList/1`、`/2`；`allies/pearl.ts:210–213`。区分终结技、指定队友额外行动和监听回能 |
| 银狼 LV.999 `1506/0 · 150602、150603` | 战技选全敌。终结技选择自身，伴随强化及独立欢愉步骤 | 这两条入口推导 0，独立欢愉和盲盒效果逐条查 | `C/Avatar_SilverWolf999_00_Config.json#/SkillList/1`、`/2`、`/7`、`/8`。区分技能目标、自动盲盒选择和结算对象 |
| 千冶·刃 `1507/0 · 150703、Skill31` | 常态终结技选择自身，Profile 给队友和敌方施加结界效果。强化终结技选择全敌 | 常态结界受益者路径推导 0。强化终结技和普通回能均未见白厄目标 | `C/Avatar_MortenaxBlade_00_Config.json#/SkillList/4`、`/5`；`allies/mortenax-blade.ts:114–140`。对比结界创建、加入时同步和强化终结技 |
| 星神★阿哈 `1511/0 · 151102、151103` | 战技单选队友，终结技选全体敌人。令使及欢愉行动另有主体 | 战技指定白厄推导 +1，终结技的攻击目标推导 0。共享宿主资格另查 | `C/Avatar_Nihilux_10_Config.json#/SkillList/1`、`/2`。对比常态战技与令使/共享宿主。角色名称以项目 Profile ID `aeon-aha` 定位 |
| 开拓者·同谐 `8006/0 · 800602、800603` | 战技选敌弹射并声明全队子目标。终结技原生全队，现行 Profile 用施法者表示输入 | 战技和终结技均须核实监听可见的目标列表。实际效果、模拟器操作选项和上游阵营选择分别记录 | `C/Avatar_PlayerGirl_20_Config.json#/SkillList/1`、`/2`；`allies/harmony-trailblazer.ts:68–89`。分别采集 E0/E6 弹射和终结技 |
| 开拓者·记忆 `8007/0 · 800702、800709、800703` | 战技自己或自己的迷迷，终结技选全敌，支援技由自己的迷迷执行 | 开拓者这三条入口对队友白厄推导 0。迷迷作为独立来源见下表 | `C/Avatar_PlayerBoy_30_Config.json#/SkillList/1` 至 `/3`。有无迷迷分别施法 |
| 开拓者·记忆 `8008/0 · 800802、800809、800803` | 与双身份注册的另一形态对应，原生有单独角色入口 | 白厄目标与回能判定同样待通过独立 Avatar ID 配置验证 | `C/Avatar_PlayerGirl_30_Config.json#/SkillList/1` 至 `/3`。复用 8007 对照验证来源身份 |

## 四名新增角色

`AvatarConfigEnhanced.json` 在本版本快照中没有下列四个 Avatar ID 的增强记录。这里登记原生角色入口和待验证路径。

| 来源、Skill ID 或 Ability | 选取与实际效果目标 | 火种与额外回能资格 | 证据与待验证用例 |
| --- | --- | --- | --- |
| 白厄 `140802、140803、140804` | 常态战技选敌及邻位，终结技选自己。常态天赋是监听器，变身技能使用单独入口 | 自身技能无法满足“其他施法者”条件。战技自身火种按专用步骤单独记账。被他人施法及回能的条件见详细调查 | `C/Avatar_Phainon_00_Config.json#/SkillList/1`、`/2`，`A/Avatar_Phainon_00_Ability.json#/AbilityList/24`。区分同一动作的主动资源和被动监听 |
| 丹恒·腾荒 `141402、141403` | 战技选择同袍，护盾还可影响其他队友。终结技原生选择全敌，队友盾另有模板 | 战技指定白厄推导 +1。仅受盾的队友与敌方目标终结技待核是否有额外目标标记。行迹的受盾效果单独核查 | `C/Avatar_DanHengPT_00_Config.json#/SkillList/1`、`/2`；`A/Avatar_DanHengPT_00_Ability.json` 1848、2612 行。指定白厄与非指定但同样受盾对照 |
| 星期日 `131302、131303` | 单选队友，附属目标可关联召唤物。终结技向实际目标固定回能后施加受福者 | 维护者实机裁定确认，仅选白厄且从 8 点起，白厄行迹启用到 10、关闭到 9。两次增量之间不能预约终结技，火种增加不单独形成技能结算节点。战技 +1 仍是配置推导 | `C/Avatar_Sunday_10_Config.json#/SkillList/1`、`/2`；`A/Avatar_Sunday_10_Ability.json#/AbilityList/6/OnStart/8`。实机裁定及书面验收见[火种监听调查](fireseed.md) |
| 阮·梅 `130302、130303、130304、130307` | 战技选自身并提供队伍增益。终结技角色入口选全体队员。天赋及秘技自动战技另有执行路径 | 战技单纯受益路径推导 0。终结技的有效全队目标、开场自动技能有无独立回调仍待核。两条普通回能给施法者 | `C/Avatar_RuanMei_00_Config.json#/SkillList/1`、`/2`、`/4`；`A/Avatar_RuanMei_00_Ability.json#/AbilityList/3/OnStart/8`、`/AbilityList/6/OnStart/4`。分别测试战技、终结技、秘技和天赋生效 |

## 召唤、敌技和关卡

| 来源、Skill ID 或 Ability | 选取与实际效果目标 | 火种与额外回能资格 | 证据与待验证用例 |
| --- | --- | --- | --- |
| 迷迷 `1800701、1800707` | 自然攻击选敌，支援技选择一名队友并可把增益复制到关联单位 | 支援指向白厄时推导 +1，增益复制与普通回能归属路径另验。普通敌方攻击推导 0 | `S/Servant_PlayerBoyServant_30_Config.json#/SkillList/0`、`/1`；`allies/remembrance-trailblazer.ts:149–198`。分辨迷迷、开拓者和增益副本来源 |
| 浮元 `Avatar_Lingsha_00_BE_PassiveSkill` | Profile 以请求执行，攻击敌方并治疗队友；追加可能带最低韧性或自动目标 | 实际治疗无需推成白厄技能目标。原生执行上下文和自动目标待查 | `C/Avatar_Lingsha_00_BE_Config.json#/SkillList/0`；`allies/lingsha.ts:126–166`。对比浮元自然行动与紧急触发 |
| 小伊卡 `1140901、1140903` | 自己的技能选敌；额外行动和紧急治疗由风堇或召唤物回调启动 | 敌方主动攻击推导 0；治疗目标是否经过独立技能目标回调待查 | `S/Servant_HyacineServant_00_Config.json#/SkillList/0`；`allies/hyacine.ts:178–224`。对照受治疗者、真实施法主体和普通回能接收者 |
| 死龙 `1140701、1140702` | 技能入口面向全敌，Profile 分开处理连段、离场和出伤 | 敌方直接目标推导 0。离场及全队效果的来源仍需查 | `S/Servant_CastoriceServant_00_Config.json#/SkillList/0`、`/1`；`allies/castorice.ts:348–367`。核对多段攻击与退场上状态 |
| 长夜月的忆灵 `1141301、1141307` | 技能选敌，自动行动和离场伤害分属不同结算链 | 已知敌方目标推导 0，派发次数及受益方路径待查 | `S/Servant_EvernightServant_00_Config.json#/SkillList/0`、`/1`；`allies/evernight.ts:312`。自然、附属和离场三路对照 |
| 昔涟的忆灵 `1141502` | 赠诗单选队友。选白厄时施加专属状态，其 OnStack 直接调用火种模板 | 专属火种独立可见。技能目标 +1 是否额外叠加及召唤物资格待查 | `S/Servant_CyreneServant_00_Config.json#/SkillList/1`；`B/Servant_CyreneServant_00_Ability.json` 2115–2139、9845–9867 行。区分目标监听与专属状态 |
| 龙灵 `Avatar_DanHengPT_00_BE_PassiveSkill`、`Avatar_DanHengPT_00_BE_InsertShield_Phase02` | 龙灵实体入口自选，发起的插入护盾与伤害子 Ability 另有实际目标。与同袍关联不等于把同袍当施法者 | 事件主体、最低护盾值选择与动态标记均待查。避免将全部护盾受益者同时视为技能对象 | `C/Avatar_DanHengPT_00_BE_Config.json#/SkillList/0`；`A/Avatar_DanHengPT_00_Ability.json` 2753–2820 行。切换同袍并记录发起者和接受者 |
| 金人司阍「缚束」 `201301004` | Profile 从可选且优先未禁锢角色中自动选中单个目标。伤害和禁锢对该目标 | 若进入白厄监听有效目标则推导 +1。受击普通回能并无队友带标签证据 | `src/battle/profiles/arbitration-knight.ts:96`；上游 `Config/ConfigAI/Monster_W2_Mecha03_00_AI.json` 60–155 行。固定种子复现自动选中与未选中 |
| 异相仲裁王棋 `Monster_W5_Gluttony_01_Ability / Skill02_Insert、Skill022_Insert、Skill03_Insert` | 血量阈值触发插入攻击，技能请求和触发该阈值的原攻击分属两个动作 | 白厄成为插入目标时的目标回调待查，不能按阈值触发者或原攻击目标推断 | `Config/ConfigAbility/Monster/Monster_W5_Gluttony_01_Ability.json` 9156–9495 行。对照保护中的多段攻击、后插入和受击选择 |
| 敌方目标标记 `Monster_Beast02_Attack_Sign` 及 RLElite 变体 | 独立 Modifier 标记可参与动态目标监听，某些分支先标记再伤害 | 白厄动态监听明确列入两者。同一窗口先标后击是否只消费一次须观测 | `Config/ConfigAbility/Monster/Monster_W2_Beast02_00_Ability.json` 1343、2042 行和 `Monster_W2_Beast02_00_Ability_RLElite.json` 1350、2294 行。保留为有明确上游证据的目标标记对照 |
| 异相仲裁「血嗜」 `3033058 / ChallengePeakBattle_BaseAbility_0018` | 关卡效果按自然行动者扣 HP，护盾可抵扣 | 配置推导无技能目标火种，血嗜结算无回能标签 | `Config/ConfigAbility/BattleEventAbility_ChallengePeakBattle.json#/AbilityList/38`。观察白厄自然行动前失去 HP 与被敌技选中两条路径 |
| 异相仲裁关卡倒计时 `30502、30503、30504` | 系统计时与队伍 Rage 同步。无角色输入独立推进 | 单凭计时或获得属性无火种依据 | 同上游文件 `/AbilityList/101`。用首波、切波与同 AV 断言系统事实来源 |
| 混沌回忆 `30149 / 阿哈 fallback、natural-fallback` | Profile 的弹射自动抽阵营与命中目标，我方分支另给受击回能 | 动态分支待查。仅命中记录不足以确定原生技能目标，受击回能应单独检查来源及标签 | `src/battle/profiles/moc-turbulence.ts:51–109`。固定 RNG 分别命中白厄、其他队友和敌人 |
| 混沌回忆击破环境 `cycleStarted` | 轮次触发排入关卡请求，作用于可命中的敌方单位 | 当前 Profile 证据未见白厄目标或回能资格。原生回调待补 | `src/battle/profiles/break-turbulence.ts:83`。用触发轮次对比场地追加与角色技能 |

## 装备与间接来源

| 来源、Ability | 选取与实际效果目标 | 火种与额外回能资格 | 证据与待验证用例 |
| --- | --- | --- | --- |
| 等价交换 `21021 / Ability21021` | 装备状态在自然回合选择低能量队友并直接回能 | 选的是装备效果接收者。无技能期间的匹配标签，配置推导无火种。无普通能量条的候选资格另查 | `E/EquipmemtAbility.json#/AbilityList/43`；`src/battle/profiles/equipment.ts:439–450`。固定 RNG 取队友并核对候选 |
| 新手任务开始前 `22000 / Ability22000` | 攻击后由装备向持有者回能 | 无匹配标签，配置推导不触发行迹。装备跟随一条技能并无独立技能目标 | 同文件 `/AbilityList/71`，`equipment.ts:431–436`。对比有无降防时的持有者回能 |
| 孤独的疗愈 `24003 / Ability24003` | 敌方带持有者施加的持续伤害且满足击杀条件时，装备向持有者回能 | 装备回能未显式标注匹配标签，配置推导无额外火种 | `E/EquipmemtAbility.json#/AbilityList/114`（23472–23486 行）；`src/battle/profiles/break-equipment.ts:89–105`。对比目标的持续伤害来源与回能接收者 |
| 黎明恰如此燃烧 `23044 / Ability23044` | 装备修改持有者属性，并在终结技相关监听更新状态 | 无已见针对白厄的额外目标或回能任务。基础速度另有战斗公式义务 | `E/Equip34.json#/AbilityList/11`。对比同命途队友装备与白厄装备 |
| 纵然山河万程 `23051 / Ability23051` | 装备回调查团队或最低 HP 队友，施加治疗与队伍增益 | 装备治疗目标推导无独立火种。对白厄行迹的治疗来源资格另查 | `E/Equip36.json#/AbilityList/1`，639–674 行。比较最低 HP 白厄仅获装备治疗与被技能明确选择 |
| 回到大地的飞行 `23034 / Ability23034` | 装备监听技能用法，生效时回能给施法者并更新增益 | 装备回能未声明匹配标签，推导无额外回能火种。宿主技能目标按自身路径计 | `E/EquipmemtAbility.json#/AbilityList/109/Modifiers/MEquip_23034_Main/_CallbackList/0`。对比装备与卸下，保持同一次目标选择 |
| 镜中故我 `23019 / Ability23019` | 首波由装备状态创建给持有者固定回能，后续波次由装备状态的入场监听回能 | 无匹配标签和技能目标窗口，配置推导无火种 | 同文件 `/AbilityList/94/Modifiers/MEquip_23019_Sub2`。记录切波前后白厄火种和普通队友的实收能量 |
| 同一种心情 `21007 / Ability21007`（既有数据样本） | 战技结束后装备向团队别名恢复普通能量 | 无匹配标签，配置推导无额外回能火种 | 同文件 `/AbilityList/29`。区分宿主战技的原生目标和装备回能的实际接收者 |

## 实机裁定与自动化断言

1. **选中与受益分开。** 核对风堇全队治疗、灵砂全队治疗与阮·梅两个不同入口。记录白厄是否在主目标或子目标、是否收到动态目标标记、火种增量。用加强瓦尔特或同谐开拓者验证敌方主目标下的全队子目标。
2. **独立资源和回能分开。** 星期日的 8→10 与 8→9 已由维护者实机裁定，自动化须覆盖两次增量之间无预约窗。昔涟满特殊 SP 与专属诗歌分别记录，确认专属火种是否与通常被选中增量叠加。镜中故我和等价交换用来核对被动装备路径。
3. **按技能身份去重。** 动态标记后多段攻击、刻律德菈复制及迷迷支援分别追踪。每条回放保存技能身份、主/子名单、装备回能请求、攻击结算轨迹和火种前后值。若一次施法有多个合资格事件，请同时提供触发次序和各事件身份。

现有 [技能目标与回能合成测试](../../../tests/unit/energy.test.ts) 验证声明的目标事件与零实收回能事实独立发布。[关联召唤排序测试](../../../tests/unit/action-order.test.ts) 验证同 AV 相对顺序能够严格重放。[Phase 6.4 正式集成](../../../tests/integration/phase-six-four.test.ts) 验证星期日、刻律德菈的目标与回能，以及昔涟对实际白厄 Profile 的满火种和专属赠诗。星期日的火种结果和技能内预约边界已有维护者实机裁定，其余推导仍按相应对照验收。
