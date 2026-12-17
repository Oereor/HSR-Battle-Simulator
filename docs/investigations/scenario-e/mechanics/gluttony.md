# 生命上限与污染
Observed 957e082a ExcelOutput StageInvasionConfig 30127123 InvasionID 3，5014020 []、5012120 [1,0,0,1]。StageMonsterInvasionParam [0.6,0.8,1,3,1.44]，StageInvasionBuff 3034003。TextMapCHS 7940169780925732741 致命恢复，欢愉压制更强。Avatar_Nihilux_10_Ability.json:4574 调用 GlobalTaskListTemplate_Gluttony.MCommon_Gluttony_AddDirtyHPDelta_External，外部负债参与污染累计，不能双扣。
Observed GlobalModifier_Common_Gluttony.MCommon_Gluttony_LV3 的 OnHPChange、OnHPOverflow、OnLockHPThresholdReached、OnMonsterPhaseChanged，MDF_ConvertRatio 分别引用第三第四参数，HealHPRatio 读取第二或第五参数。MazeBuff 3034003 绑定 ChallengePeakBattle_GluttonyAbility_LV3 [0.65,0.3,0.5,1,0.5]，与 StageMonsterInvasionParam 来源不同，待核对参数绑定和表达式。

## E6.3 继续调查（2026-12-17）

Observed · `ExcelOutput/MazeBuff.json` 的 3034003 明确设置 `InBattleBindingType=StageAbilityBeforeCharacterBorn`、`InBattleBindingKey=ChallengePeakBattle_GluttonyAbility_LV3`、`ParamList=[0.65,0.3,0.5,1,0.5]`。Stage 30127123 关联该 MazeBuff。`Config/ConfigAbility/BattleEventAbility_ChallengePeakBattle.json` 的绑定能力在 `OnListenCharacterCreate` 中把 ParamEntity 的索引 0–4 依次写入 MDF_Param1–5，再将五项动态值传给 `MCommon_Gluttony_LV3`。该调用链及参数来源已闭合。

Observed · 另一条 `StageInvasionConfig 30127123 → InvasionID 3 → StageMonsterInvasionParam.ParamList=[0.6,0.8,1,3,1.44]` 链也已核实。它属于 Stage Invasion 配置表；当前已追出的 Gluttony Modifier 参数则直接来自 MazeBuff 的 `ParamList`。两组值不可互换。Stage invasion 参数在战斗中的具体消费点仍需研究。

Observed · `MCommon_Gluttony_LV3.OnHPChange` 仅在当前不是内部 LoseHP 标记、实体处于末阶段、首次触发及参数伤害为负时处理。它读取本次伤害、当前/最大 HP，普通攻击与 `ElationDamage` 走不同 `MDF_ConvertRatio` 参数，计算 `MDF_DirtyHPConvertValue` 与 `MDF_DirtyHPRatioAdd`，之后以 `LoseHP` 和 DirtyHP 属性更新黑血/负债。`OnHPOverflow` 也有末阶段及未标记条件，并会解锁 HP 阈值。维护者已确认阿哈正传产生的负债会进入污染累计，不能对同一 HP 损失重复扣算。

Observed · Runtime 已有 `recoverableHp()` 将多个 `hpRecoveryBlockedRatio` 相加并限制恢复上限，`changeHp()` 的 `hpFloorRatio` 取多个 modifier 的最大值作为伤害下限。可用于分别表示恢复封顶与 HP 下限；当前未发现独立记录“基础上限/被污染损失/外部负债”的通用状态契约，也不能据现有字段断言它们与原生 DirtyHP 完全等价。

Unknown · 原生 PostfixExpr 的运算解码、黑血转换与污染比例的完整单位，以及同阶段切换时的阈值/最大生命读数仍未闭合。不要按配置数字猜实现公式。下一步解码伤害及治疗转换表达式，研究 Stage invasion 参数的消费位置，并以状态/HP事件添加可组合的限制契约及合成测试。

ELA-D016 · 维护者说明（2026-12-17）。贪饕 3 级在最后阶段首次归零时吞掉本次攻击溢出，攻击结束后回复至 100% 并开启污染。其后可回复上限高于阈值时，归零同样吞溢出，攻击结束回复到当前可回复上限。上限降至阈值或以下不再复活。污染期间非欢愉伤害先等量削减可回复上限再造成伤害，等效双倍，纯非欢愉首次耗尽污染血条后上限为原值 50%。欢愉伤害压制更强，首次耗尽污染血条可使上限低于阈值。欢愉负债也压制可回复上限，同笔损失不得重复计算。

待核实：社区所称约 3 倍仅为估计，未确定口径及精确值。阈值、负债叠加与截断公式尚需配置或实测证据。等待维护者提供截图。
ELA-D017 维护者提供无星神★阿哈的三张截图。图一条内 x≈132–978，标记中心 470，剩余阈值约 40%。图二 83%，灰区从 910 起，约 8% 被压制。图三复活至约 50% 再削至显示 22%，x≈113–960 灰区从 421 起，可回复约 36%，标记变暗，再归零即死。仅图像与说明，不能据此确定欢愉伤害倍率或负债。

## D017 后的参数归属修订
Observed · BattleEventAbility_ChallengePeakBattle.json:28078–28160 的 DNILHDGHLGL、IJJGPIPMNAE 目标是 ParamEntity（新生怪物），读取索引 0–4。没有显式读取 MazeBuff.ParamList 的指令。此前把能力选择与五个实参来源等同的结论撤回。MDF_Param3/4 对应哈希 1985997378/1582712851。
Inferred · 对照 Audit 05-context-expression/hash-probe.md，OnHPChange 先以 CurrentHP 减负 DamageData 还原受击前 H。AQAAAAEBAwECBAEDAQIEAAEBAgIFEAIR 的两个分支分别为 -DamageData × r 和 H × r / (1+r)，末尾 10 02 11 结合溢出裁定解释为二者取小。AQABAQAAAQIQAgUR 为该值除以 max(1,MaxHP)。故普通等量、标记 40% 同时支持 InvasionID 3 的 P3=1、1-P1=.4，候选欢愉 P4=3 为额外流失（三倍灰血、总计四倍），不是实测倍率。MazeBuff 的 .5 与 .65 均不符。P2/P5 治疗公式尚待证，复活按 D016 封顶。
Observed · Avatar_Nihilux_10_Ability.json:5203 Nihilux_CalcCurrentDamageConvertDirtyHPRatio 要求伤害、持有者存活或濒死、实际攻击者 TeamLight、排除 BattleEvent。OnBeforeMortallyWonded 通过 External 传值，OnHPChange 单独增加 Property。按 1511601 已解锁参数 25% 原伤实际损失、跨阶段最多 10%，不对内部流失递归，叠加精确截断仍待证。

## ELA-D019 · 2026-12-17 BWiki 交叉核对
已读 [详细数值机制，oldid 108845](https://wiki.biligame.com/sr/index.php?title=贪饕污染&oldid=108845)。社区例 100 万余量受 500 万时，II 普通为 50+50 万，III 欢愉为 25+75 万。灰血同步流失不计伤害，暂时离场仅为作者猜测。I 首次立即回复不中断，II/III 锁血中断，均无击杀。与 957e082a ExcelOutput/StageMonsterInvasionParam.json 逐行一致：
|等级|P1 压制线|P2 单阶段|P3 普通|P4 欢愉|P5 多阶段|
|---|---|---|---|---|---|
|I|40%|20%|1|1|40%|
|II|40%|40%|1|1|72%|
|III|60%|80%|1|3|144%|

GlobalModifier_Common_Gluttony.json:16926–17115 先取 P2，多阶段改 P5，读取 BaseHP、HPDelta、HPConvert，按比例调整后 HealByTargetMaxHP(1)。D016 的 100% 指新条。此前 b3b5afd 复用了旧上限，应修正。D018 的两个 min 分支与两例一致。Wiki 写“超过”，维护者 D016 含等号，需核查边界。
原生 17151、17709 的 MDF_Param1 LessEqual 确认等号停止复活，优先于社区“超过”措辞。
E8.1 共享容器由宿主决定压制与复活，部件盾先结算。无攻击边界立即恢复，锁血期间固定溢出不计。盲盒和昔涟派生伤害读取 creditedDamage。以上为引擎一致性选择，未实测。

## E16 活动援助（ELA-D023）

4.7.0 ExcelOutput/ActivityVoracityInvasionBuf.json 将进度 0、40%、70% 对应到 MazeBuff 3034011–13。TextMapCHS 9905413150512513645、12744334972497679885 给出「阿哈帮大忙了」及五项属性顺序。Config/ConfigAbility/BattleEventAbility_ChallengePeakBattle.json:28751 的 ChallengePeakBattle_GluttonyAbility_BUFF_LV3 在 OnListenCharacterCreate 检查 ParamEntity 为 TeamLight。Config/ConfigGlobalModifier/GlobalModifier_Common_Gluttony.json:27750 的 MCommon_Gluttony_BUFF_LV3 依次 StackProperty AttackDelta、DefenceDelta、HPDelta、SpeedDelta、CriticalDamageBase。I/II 为 150、120、300、0/8、15%，III 为 300、240、600、12、30%。活动援助与污染复活不是同一配置。

Q-E003 确认本关援助。帧 648/652/656 的当前生命分别按站位读为 3517、3882、3879、4176，快照满血截断为 2917、3282、3279、3576。只有 III 能达到这些血量。未从录像推算活动精确进度。场地显式选择档位并计入 Replay 身份，不由 InvasionID 推断。
