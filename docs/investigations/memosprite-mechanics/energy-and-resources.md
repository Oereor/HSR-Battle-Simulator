# 忆灵能量与资源归属

数据基线为 TurnBasedGameData 4.7.0，`957e082a26122ad5a9f41d7b7746a363c7fcef25`。锁定首波 `wave-one.json` 的 `provenance.upstreamCommit` 指向同一提交。模拟器实现按 `9442861a73f976464811d411c2e8fb7e02e69f1c` 检查。各表的 JSON Pointer 按该版本数组顺序定位。本文用 **Configured** 标记可直接核对的配置，**Derived** 标记所列前提下的静态推导，**Observed** 标记用户截图和补测读数，**External** 标记社区规则，**Unknown** 标记缺少运行时证据的问题。

## 面板与能量槽

小伊卡截图显示能量上限 **140**、能量恢复效率 **119.4%**（Observed）。锁定风堇养成数据为 `energyMax=140`、`stats.sp_rate=0.19439401499999998`。两者在显示精度内相等，只约束这两个面板读数。KQM 3.2 记录忆灵沿用忆师能量恢复效率且无独立能量槽，忆灵技、击杀、受击与可选中回能通常给忆师。风堇于 3.3 实装，其召唤配置显式把回能目标写成 `CasterSummoner`，小伊卡忆灵技的 5 点另由后期资料和 Excel 字段支持。容量来源、倍率读取实体和实际资源持有者应能分别查询。 [KQM 3.2 忆灵机制](https://hsr.keqingmains.com/misc/memosprite-mechanics/#memosprite-energy-regeneration) · [Wiki 能量](https://honkai-star-rail.fandom.com/wiki/Energy)

KQM 引用的互动表以公开 Google Sheets 发布，能打开标题页，本次可访问内容未提供可核验的数据行。Wiki 的能量条目和角色条目可作补充，两者为滚动维护页面。两份社区指南的重复描述不能视作本项目对 4.7 的两个独立实测。 [KQM 引用表](https://docs.google.com/spreadsheets/d/e/2PACX-1vT63RMzgVl4fqMSt930Zm-VlvejEamZ-44TwyDXBfW9pZHEEtGwaixK3hyT5lbweD00-6Bq5yShBBhW/pubhtml) · [Wiki 忆灵技](https://honkai-star-rail.fandom.com/wiki/Memosprite_Skill)

## 回能事件矩阵

| 事件 | 触发实体与配置目标 | 基础量与实际持有者 | 效率读取及触发次数 | 证据与未决问题 |
|---|---|---|---|---|
| 小伊卡首次实际生成 | 小伊卡战吼 `OnCreate`，目标 `CasterSummoner` | `15+30=45`，风堇 | `AddValue` 分支，首召一次并把风堇的 `_FirstTimeSummon` 写为 1 | **Configured/Derived EN-01**。效率、上限截断与事件时点待实机 |
| 小伊卡后续实际生成 | 同一战吼失败分支 | 15，风堇 | 每次重新生成一次，`AddValue` 同首召 | **Configured/Derived EN-01**。在场时施放技能走无新建路径，需分别测在场战技与复召战技 |
| 风堇战技、终结技 | 风堇 Phase02，`Caster` | 30、5，风堇。终结技 `SPNeed=140` | 每次技能结算配置 `AddRatio=1`，当前模拟读取风堇效率 | **Configured EN-02**。引擎倍率语义可用普通施放校准 |
| 小伊卡主动忆灵技「乌云乌云快走开！」 | 小伊卡 `Skill01` 命中敌全体 | `SPBase=5`，社区报告归风堇 | SkillBase 存在。倍率时点、读风堇或小伊卡、无伤害命中边界待测 | **Configured/Observed/Derived EN-03、EN-13**。无击杀补测支持技能项单独入账并应用 ERR；读哪一方仍待测 |
| 小伊卡被动治疗「牵起晴空的手」 | 小伊卡被动处理 HP 降低的目标 | 对应技能行无 `SPBase`，独立被动回能未见显式配置 | 不适用。无额外回能是待测预期，受击触发的治疗必须与受击回能分开观察 | **Configured/Unknown EN-04** |
| 忆灵攻击附加资源 | 技能自身或装备触发器 | 按效果。锁定光锥 23042 所查常规 Ability 无显式 `ModifySPNew` | 不把一次攻击的技能 5 点无依据拆成两次。光锥附伤的最后击杀归属另测 | **Configured/Unknown EN-03、EN-05** |
| 忆灵击杀 | 造成最后击杀的忆灵，社区报告资源流向忆师 | Wiki 给通常 10，虚构叙事 5。小伊卡群攻的击杀项独立于技能 5 | 同一技能击杀多个目标、附伤与击破最后击杀、效率读取与事件去重待测 | **External/Unknown EN-06**。常规伤害配置的 `CanTriggerLastKill=true` 只证该任务的原始字段 |
| 忆灵单独受击 | 忆灵是实际受击目标 | 依据敌技能的 `SPHitBase` 和各命中配置。社区报告流向忆师 | 测同类受击与忆师效率差异。需区分按命中段入账或整次分配及致死击 | **External/Configured EN-06、EN-07** |
| 同一攻击命中忆师与忆灵 | 两个实际受击者，一个资源持有者 | Wiki 报告两者各产生一笔，汇入忆师 | 以敌技各目标或命中段标注为准。分别控制位置，记录单独受击对照 | **External EN-06**。不能按共同 holder 全局合并 |
| 外部单体回能 | 例如停云终结技，选择器 `AbilityTargetEntity` | 停云固定 50，六魂额外 10。若效果允许选中忆灵，KQM 报告落到忆师 | 停云该项固定，按单次施放。每个效果先检查合法目标列表 | **Configured/External EN-08**。星期日的角色选择资格与他对召唤物施加增益的范围可不同 |
| 外部全队回能 | 藿藿终结技用 `AllTeammateOnlyAddSPOnceForServant` | 按目标能量上限的固定比率。KQM 报告在场忆灵不会给同一忆师再恢复一次 | 按效果筛选及其去重语义。与受击的独立来源并存 | **Configured/External EN-09**。浮点和选择器别名的原生展开待证 |
| 显式固定回能 | 德谬歌对风堇的「致天穹」分支 | 风堇，技能等级参数 | `FixedAddValue`。Wiki 记录不受能量恢复效率影响 | **Configured/External EN-10**。属于指定角色效果，对统一技能回能逻辑无推广依据 |
| 其他装备与来源 | 例如采用不同光锥时的第一次召唤逻辑 | 按配置。锁定光锥「愿虹光永驻天空」在本轮使用能力消耗与附伤计数 | 单独追踪装备与角色天赋 | **Configured EN-05**。不能把另一光锥的首召回能并入小伊卡基础天赋 |
| 特殊资源 | 迷迷充能、遐蝶终结技资源、昔涟终结技资源、小伊卡治疗累计 | 各自不同。迷迷充能和传统能量可在同一链并存 | 依据各自的动态值、`OnSPChange` 触发器或 `ModifySpecialSP` 声明 | **Configured EN-11、EN-12**。不能从共有的字段名推断可消费普通能量 |

## 配置定位与跨案例证据

- **EN-01 · 首次及重复召唤。** `ExcelOutput/AvatarServantConfig.json#/3/SkillIDList` 列出 1140905；`ExcelOutput/AvatarServantSkillConfig.json#/180` 为 `SkillP03`，参数 `[15,30]`，锁定 Lv.6 值相同。 `Config/ConfigCharacter/Servant/Servant_HyacineServant_00_Config.json#/SkillList/2/EntryAbility` 将其连到战吼。对应角色文件 `/DynamicValues/Floats/1214015015/ReadInfo` 与 `/-95847900/ReadInfo` 取索引 0、1。 `Config/ConfigAbility/Servant/Servant_HyacineServant_00_Ability.json#/AbilityList/1/Modifiers/MServant_HyacineServant_00_BattleCry/_CallbackList/0/CallbackConfig/0` 判断忆师的 `_FirstTimeSummon`，成功分支 `AddValue` 用 `AQABAQIR` 的两参数加法样本，随后写 `1`，失败分支只读索引 0。创建在风堇 Ability 的 `/AbilityList/3/OnStart/0/SuccessTaskList/0` 与 `/AbilityList/6/OnStart/1/SuccessTaskList/0`。 [风堇技能 3.3 后来源](https://honkai-star-rail.fandom.com/wiki/Hyacine)
- **EN-02 · 忆师回能。** `ExcelOutput/AvatarSkillConfig.json#/4438`、`#/4453` 分别定义 140902 的 `SPBase=30`、140903 的 `SPBase=5`，后者 `SPNeed=140`。与 `Config/ConfigAbility/Avatar/Avatar_Hyacine_00_Ability.json#/AbilityList/3/OnStart/10`、`#/AbilityList/6/OnStart/17` 的直接 `Caster` 加能请求对应。
- **EN-03 · 忆灵技。** `ExcelOutput/AvatarServantSkillConfig.json#/90`（1140901 Lv.1）和 `#/95`（Lv.6）有 `SPBase=5`、`SPMultipleRatio=0.5`，后者比例的运行时含义保持 Unknown。 `Config/ConfigCharacter/Servant/Servant_HyacineServant_00_Config.json#/SkillList/0` → 同忆灵 Ability `/AbilityList/3/OnStart/2` 的具名 Phase02 → `/AbilityList/4/OnStart/12` 的 `DamageByAttackProperty` 有 `AttackData.SPHitRatio=1` 与 `CanTriggerLastKill=true`。该技能两段配置未定位到显式 `ModifySPNew`。同为忆灵的迷迷在 `Config/ConfigAbility/Servant/Servant_PlayerBoyServant_30_Ability.json#/AbilityList/5/OnStart/6` 明示 `AddRatio=1`、目标 `Caster`，所以具体资格、目标路由及执行时点仍须由实机验证。 [Wiki 能量](https://honkai-star-rail.fandom.com/wiki/Energy)
- **EN-04 · 被动治疗。** `ExcelOutput/AvatarServantSkillConfig.json#/144` 的 1140903 `SkillP01` 无 `SPBase`。小伊卡 Ability 的 `/GlobalModifiers/MServant_HyacineServant_00_Passive` 下是治疗、生命值与排程回调；其中 `/_CallbackList/4` 更新治疗累计。没有从这些节点建立一条独立普通能量请求。
- **EN-05 · 锁定光锥。** `ExcelOutput/EquipmentSkillConfig.json#/625` 给 23042 S1 的 `Ability23042`，本地普通战斗定义在 `Config/ConfigAbility/Equip/Equip33.json#/AbilityList/0`，同导出的根 `EquipmemtAbility.json` 另有表示版本。已查的普通 Ability 使用 HP 采集、易伤和附伤，未定位回能任务。其他配装有技能文本明确写首召回能，但不在锁定案例。 [HoYoWiki 光锥档案](https://wiki.hoyolab.com/pc/hsr/aggregate/107?lang=en-us)
- **EN-06 · 受击／击杀归属。** KQM 3.2 的归属规则是 External。Wiki 在不同模式区分了击杀基础值，并明确记录同时命中忆师和忆灵会给忆师两份回能。此次截图没有逐笔能量变化；维护者补测确认首次忆灵技无击杀，且不使用秘技时能量变化相同。 [KQM 忆灵能量](https://hsr.keqingmains.com/misc/memosprite-mechanics/#memosprite-energy-regeneration) · [Wiki 能量](https://honkai-star-rail.fandom.com/wiki/Energy)
- **EN-07 · 首波敌技。** `scripts/extract-wave-one.mjs:161` 把 `SPBase ?? SPHitBase` 抽入 `energy`。锁定天马、狮鹫各自的 01/02/04 技能基数为 5/10/20；其他行未填基数，模拟器抽取为 0。原始位置为 `ExcelOutput/MonsterSkillConfig.json#/2182` 至 `#/2187`（天马）、`#/2156` 至 `#/2161`（狮鹫）。数据库维护者实测已对常规角色闭合的技能分别验证多段合计、每次弹射独立和缺省零案例；配置的一般候选量为每次 `SPHitBase × SPHitRatio × HitSplitRatio`，复杂回调与忆灵归属仍待确认。 [敌技受击回能说明](../../../../HSR-Database/docs/enemy-skill-details/hit-energy-investigation/phase2a-semantics-resolution.md) · [维护者实机记录](../../../../HSR-Database/docs/enemy-skill-details/hit-energy-investigation/maintainer-evidence.md)
- **EN-08 · 固定单体。** `Config/ConfigAbility/Avatar/Avatar_Tingyun_00_Ability.json#/AbilityList/6/OnStart/7` 按六魂分支向 `AbilityTargetEntity` 发 `ModifySPNew.FixedAddValue`，另有明确 Tag。星期日同类的固定请求位于 `Config/ConfigAbility/Avatar/Avatar_Sunday_10_Ability.json#/AbilityList/6/OnStart/8`，而其选择资格应单独取证。 [能量恢复效率 Wiki](https://honkai-star-rail.fandom.com/wiki/Energy_Regeneration_Rate) · [停云与藿藿审计](../../../../HSR-Battle-Engine-Audit/07-case-studies/03-tingyun-huohuo.md)
- **EN-09 · 固定全队。** `Config/ConfigAbility/Avatar/Avatar_Huohuo_00_Ability.json#/AbilityList/6/OnStart/1` 明写 `AllTeammateOnlyAddSPOnceForServant`、`FixedAddMaxSPRatio`、`Tag={EnumIndex:6,Value:1}`。同 Ability 的 `OnStart/4` 为藿藿自己单独的技能基础回能。KQM 列举的同类全队增益还包括「同一种心情」和「镜中故我」。 [KQM 忆灵能量](https://hsr.keqingmains.com/misc/memosprite-mechanics/#memosprite-energy-regeneration)
- **EN-10 · 德谬歌对风堇。** `Config/ConfigAbility/Servant/Servant_CyreneServant_00_Ability.json#/AbilityList/5/OnStart/9/SuccessTaskList/2` 使用 `FixedAddValue`，目标 `AbilityTargetEntity`。这个分支由同一段风堇专属效果上下文定位。 [Wiki 机制记录](https://honkai-star-rail.fandom.com/wiki/Ode_to_Sky)
- **EN-11 · 独立特殊资源。** 迷迷技能 1800701、1800707 的 `SPBase=10`（`ExcelOutput/AvatarServantSkillConfig.json#/99`、`#/108`）。`Config/ConfigAbility/Avatar/Avatar_PlayerBoy_30_Ability.json#/GlobalModifiers/MAvatar_PlayerBoy_30_Halo_ListenSPChange/_CallbackList/0` 在普通 `OnSPChange` 的正增量条件下另外执行充能链。遐蝶与昔涟有显式 `ModifySpecialSP`，分别见 Avatar Castorice Ability `/GlobalTemplates/1/TaskList/4` 与 Avatar Cyrene Ability `/GlobalTemplates/2/TaskList/4`。遐蝶忆灵普攻 1140701 和德谬歌 1141501 的技能行分别在同 Excel 文件 `#/36`、`#/210`，两行均无 `SPBase`。
- **EN-12 · 累计治疗。** 见下节。

衣匠技能 1140201 的 `SPBase=10`，衣匠退场可另外执行 `ModifySPNew.AddValue` 到 `CasterSummoner`，取技能 1140206 的 20。两条静态来源分别在 `ExcelOutput/AvatarServantSkillConfig.json#/0`、`#/27` 与 `Config/ConfigAbility/Servant/Servant_AglaeaServant_00_Ability.json#/AbilityList/7/Modifiers/MServant_AglaeaServant_00_DeathRattle/_CallbackList/0/CallbackConfig/0`。召唤特效与退场特效均需要逐角色声明。

普通召唤物有独立的能量反例。托帕的 `CreateBattleEvent` 账账在 Avatar Topaz Ability `/AbilityList/16/OnStart/3/SuccessTaskList/0` 明示 `ModifySPNew.AddValue` 到 `Caster`，动态输入应与托帕二魂合看。景元为 11203 的 `CreateBattleEvent`，可配置 `PropertyFromTarget=Caster`，其伤害路径与 BattleEvent 的归属字段可读，未据此建立忆灵受击或回能规则。 [召唤物审计](../../../../HSR-Battle-Engine-Audit/07-case-studies/10-summons.md) · [托帕二魂与能量](https://honkai-star-rail.fandom.com/wiki/Energy)

## 「乌云乌云快走开！」如何累计与消费

1. 风堇 Ability 的 `/AbilityList/7/Modifiers/MAvatar_Hyacine_00_Passive/_CallbackList/1` 在 `OnAfterDealHeal` 读取 `_HealValue`，更新风堇的 `_HealValueTotal`，将其写到 `CasterServant` 的 `_SummonerHealValueTotal` 并刷显示状态。战技、终结技的 `CreateServant.DynamicValues` 也携带这个量。此回调用 `1 + ExtraHealRatio` 缩放风堇桶的写入量；双累加器候选将 -1084398401 对到该键，而 `Config/ConfigAbility/Servant/Servant_CyreneServant_00_Ability.json#/GlobalModifiers/MServant_CyreneServant_00_AmazingBuff_Hyacine/_CallbackList` 的 0、1 两项以同键添加和清除这一效果。锁定队伍没有昔涟。
2. 小伊卡 Ability 的 `/GlobalModifiers/MServant_HyacineServant_00_Passive/_CallbackList/4` 在自身 `OnAfterDealHeal` 读 `_ServantHealValue`，累加 `_ServantHealValueTotal`，更新同一显示状态。 `/GlobalModifiers/MServant_HyacineServant_00_Passive_Mark/_CallbackList/0/CallbackConfig/0` 把两侧求和到 `MDF_HealValueTotal`。这是与截图的 **20,526** 对照的量，受显示取整及治疗派发时点影响。
3. 小伊卡 Skill01 Phase02 `/AbilityList/4/OnStart/4` 先将小伊卡与风堇桶合并写回小伊卡桶。 `/5` 复制到 `_ServantHealValueTotalNew` 作为本次伤害基准。 `/6` 以 `old − old × clearRate` 写剩余量，E2 的 `clearRate=0.5` 来自小伊卡技能参数索引 1，E6 分支换 `ExcelOutput/AvatarRankConfig.json#/443/Param/0` 的 0.12。 `/9`、`/10` 清零小伊卡所持的忆师镜像及忆师原桶，`/11` 刷显示，`/12` 才用未消费的快照乘伤害倍率，锁定 Lv.6 倍率为 0.2。此顺序为 **Derived**，双累加器候选将 1179828927、-646581988、-54727585 分别连到小伊卡桶、忆师镜像、伤害快照，并与配置的读写相吻合。审计对加法与乘法已给出独立样本，减法字节解释还由 50%/12% 的游戏文案支持。 [表达式审计](../../../../HSR-Battle-Engine-Audit/05-context-expression/report.md) · [技能公开文案](https://starrailstation.com/en/character/hyacine)
4. 小伊卡 `OnBeforeDying`（同被动 `/_CallbackList/6`）把小伊卡桶写入忆师的 `_TempServantHealValueTotal`。同被动 `OnStack`（`/_CallbackList/5`）在该值大于 0 时复制回来。反复生成、非标准离场及何时清理临时值需要各自验证。
5. 两个 `SetDynamicValueByHealDataProperty` 的默认读取字段未展开。本项目既有维护者裁定要求包含理论治疗与溢出，本轮沿用该裁定。要测默认字段及取整，比较相同治疗量在满血与缺血时的显示变化，保留每次治疗和累计的原始读数。

模拟器 `hyacine.ts:217` 将风堇与小伊卡治疗的 `nominalAmount` 汇入风堇的一个 `ica-healing` counter，`state.ts:291` 生成 `amount` 与 `nominalAmount`，`hyacine.ts:163` 在伤害后提交消费。当前有两个游戏锚点：战技首次召唤后实机 **23,044**，模拟 **23,497.713230**；刻律德菈自然回合选技前实机 **20,526**，模拟 **20,753.375038**。若只替换首个战技后的累计，沿用后续模拟入账并保留 50%，得到 **20,526.518423**。这把主要偏差定位在首次战技完成前。无秘技组也有独立实机读数 6,642 与 11,839，按 50% 保留传播模拟起点差后得到 11,839.800402。两组逐笔重建进一步指向秘技顺序和首次治疗触发女武神后的速度重新取样。 [治疗池复算](hyacine-ica-case-study.md#战技后实机读数与差额传播) · [现有首波裁定](../../design/runtime-decisions.md)

## 已定位的模拟器差异

- `hyacine.ts:83` 当前按首次 45、其后 15 直接入忆师槽，当前请求没有乘效率。召唤的 AddValue 是否受效率是待实测的差异候选。按锁定面板，即使按不缩放的当前分支，首个战技仍使风堇从 70 达到 140，计算为 `min(140,70+45+30×1.194394015)=140`。因此「首次战技后能立即插终结技」不能判别召唤倍率。
- **EN-13 · 无击杀实机补测。** 风堇首回合未召唤时显示 81，战技召唤后充满 140；终结技后的能量未实际读取；小伊卡首次忆灵技及附伤没有击杀，动作完成后风堇显示 11。从空槽开始，两笔 5 点均按 119.4394015% 计算得 11.943940，符合整数截断显示。若其中一笔按固定 5 点算，结果为 10.971970。结合 EN-02／EN-03 和该行动链，支持本例忆灵技恢复风堇能量并应用 ERR。此配装里两方面板效率相同，不能区分原生倍率来源；首召触顶同样掩盖了倍率差异。相同输入的模拟战技前为 81.943940，战技后为 140，小伊卡出手前后均为 5.971970。`hyacine.ts:151` 没有读取锁定技能行的 `energy=5` 或发出风堇回能。 [小伊卡实机能量对照](hyacine-ica-case-study.md#风堇能量)
- `hyacine.ts:86` 生成实体无 `energyMax`、`sp_rate` 两项。 `hit.ts:122` 仅给有正能量容量的直接受击友方回能，且在目标仍存活时执行，因此路由不到风堇。需要分别保存忆灵是否有独立槽、面板继承容量、受击资源归属。 `hit.ts:113` 的伤害事务和 `state.ts:276` 的入账实现未接通击杀回能。相同 `energyChanged` 事实只有目标与截断后的增量，无法从 Inspector 还原产生者、基础值、效率和零增量原因。
- 锁定关卡若未在检查点前发生敌攻击或小伊卡击杀，受击或击杀缺口不会解释这一次读数。小伊卡攻击、风堇终结技、累计治疗是不同事件，需分别确定差值。

## 最小追加实验

| 优先级 | 操作与检查点 | 区分结果与干扰控制 |
|---|---|---|
| 1 | 锁定队伍复跑。已有首回合 81、召唤后满能量、无击杀忆灵技后 11；若可拿到细读数，补终结技扣除后和忆灵技前后的独立能量，以及小伊卡累计在攻击前、伤害后、回合切换后的读数。 | 若单次无击杀仍多 5 或约 5.97，可与终结技的基础回能分离。若 UI 只能在动作结束读数，保留视频并记录敌人是否存活，避免把击杀和外部触发并入技能量。累计需核对攻击触发的 E1 治疗是新一轮累计还是本次消费的一部分。 |
| 2 | 风堇分别穿 100% 和 119.4% 两套效率。先用普攻或单体供能将首次终结技充满，期间避免召唤。在不击杀的敌人前用终结技作首次召唤，录像记录每笔能量变化。再让小伊卡退场并于风堇低于 70 能量时分别测试复召战技、在场战技。 | 首次固定 45 对比经锁定效率约 53.75，之后固定 15 对比约 17.92。以未卡上限的普通战技、终结技和忆灵技为同配装基准。换绳两人的面板可能一起变化，所以仅能区分固定与随效率变化。 |
| 3 | 同一敌人和同一基础能量敌技，尽量安排单打风堇、单打小伊卡、同时命中两者三轮，均确保存活且低能量。 | 若每类单打一笔，双打等于两笔的和，支持两次独立生产、同一入账者。再单独测击倒小伊卡的最后一击。若需要区分效率读取实体，先找能单独作用于任一方的效率效果，截图确认两者面板确实不同再复测。 |
| 4 | 先以无击杀忆灵技建立同敌普通基准，再使一名或两名敌人由主伤害击杀，另做光锥附伤或击破最后一击。 | 在混沌回忆试 10 点基础／目标候选，比较无击杀同技能。单笔、逐目标、效率与附伤归属由差值判断，避免混入虚构叙事的不同规则。 |
| 5 | 停云终结技先验证能否直接选择小伊卡，再分别以风堇和小伊卡为目标。另队用藿藿在小伊卡无／有的两场对位试验中对比风堇增量。 | 能选中后比较是否同一槽入账。藿藿标准应为每个合格忆师一次固定上限比例。任一项被能量上限截断时重做。 |
| 6 | 让风堇和小伊卡分别治疗，在满血与缺血对照下截图。一次忆灵技前后记录每次 E1 治疗和显示；另做小伊卡退场、风堇治疗、复召对照。 | 检查理论量、清算顺序、两桶初始化与状态更新。源确认不清时，才需要额外画面或伤害／治疗日志。 |

## 规格落点

用一个现有事实或轻量扩展记录事件产生者、实际目标、资源持有者、基础量与倍率策略。算术仍复用现有能量有界原子提交。每个已验证事件规定读取效率的实体、作用时间与去重范围，允许藿藿按资源持有者一次，也允许双方实受击向同一槽独立入账。召唤天赋、队伍级固定回能和普通技能恢复各自声明策略。治疗累计沿角色资源策略处理，并为攻击基准快照、消耗、死亡和复召提供可观察检查点。
