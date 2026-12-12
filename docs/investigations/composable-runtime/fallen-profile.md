# 堕神之血·亚婆离第一阶段

录像 B 在约 168.5 秒显示第二波开始，约 169.5 秒出现召唤提示。第一阶段场地进入时立即创建两只狂兽的胚芽，后续由速度 100 的【破胞分生】行动召唤。事件对象具有独立行动身份。每次最多增加两只胚芽，并受敌方五个位置上限约束。亚婆离第一阶段的 Stop 状态扣除全部速度，初始配置仍保留其属性速度用于诊断。 [录像索引](video-verification.md) · [召唤配置](../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_W5_Fallen_00_Ability.json)

第一阶段【集群连带应激】从 70% HP 开始请求屏障技能。请求等当前攻击完成，技能开始前本阶段生命下限为 30%。【血脑屏障】锁定韧性，吸收余量取最大 HP 的 65%，常规命中减伤取 75%。【稳态失衡】是速度 66 的独立事件，逐次削减初始屏障值的 5%，每笔胚芽击杀充能额外削减 10%。屏障耗尽后解除韧性锁定、收回稳态失衡，并触发按最大 HP 计的生命扣除。 [锁血及屏障配置](../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_W5_Fallen_00_Ability.json#L8259) · [参数绑定](../../../../TurnBasedGameData/Config/ConfigCharacter/Monster/Monster_W5_Fallen_00_Config.json)

胚芽的 AI 在治疗增益与攻击间切换，攻击优先选择亚婆离新近标记的角色。标记来自攻击者结算边界，昔涟附加真伤由同一次外层攻击带入，不成为单独标记。攻击附加可叠加减速与堕神衰腐。受堕神衰腐的目标每次施技后减少一层。胚芽遭击杀会消耗亚婆离 2% 最大 HP 对应的屏障或当前生命。实际掉血与吸收使用同一 HP 结算。 [胚芽 AI](../../../../TurnBasedGameData/Config/ConfigAI/Monster_W5_Witch_00_AI.json) · [胚芽技能配置](../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_W5_Witch_00_Ability.json)

【破胞分生】事件 `20041` 的基础速度为 100，`HardLevel` 启用 95 级、难度 3 的速度系数 1.32。实算速度 132，每次等待约 75.7576 AV。第六代死龙离场后的风堇选技窗口，事件实算剩 0.522 AV，向上取整为录像中的 1。【破胞分生】按自己的行动槽调度。第二批胚芽首轮依录像指定一次【拔芽击仔】和一次【前馈控制操纵】。 [战斗事件主表](../../../../TurnBasedGameData/ExcelOutput/BattleEventConfig.json#L15973) · [难度表](../../../../TurnBasedGameData/ExcelOutput/HardLevelGroup.json) · [第二批胚芽操作](../../../scenarios/remembrance-moc/operations.json)

维护者确认【衰腐】不可净化，并按持续时间自然过期。测试通过显式指定【拔芽击仔】施加 3 回合的【衰腐】，核对它在净化选择中被跳过，以及受影响单位依次完成 3 个回合后移除。 [胚芽回归](../../../tests/unit/fallen-profile.test.ts)

维护者确认昔涟结界真伤以敌方本体 HP 下降为触发条件。第八代死龙首喷期间，普通单段实算 `1748.688`，10 段实算 `17486.878`，两项整数显示均与录像相同。维护者确认击穿屏障的超额伤害直接进入本体，破盾当段扣除 35% 生命上限。回归验证本体先承受击穿溢出，下一命中读取扣除 35% 后的生命。第九代死龙引爆后，录像首领本体显示 8% 生命，全程候选实算约 5.50%。两边均在第八代长夜攻击后进入第二阶段。 [录像读数](../../../scenarios/remembrance-moc/observations.json) · [盾破回归](../../../tests/unit/fallen-profile.test.ts) · [昔涟真伤回归](../../../tests/unit/cyrene-profile.test.ts)

当前在堕神衰腐触发幻身变形时给出诊断。玩家技能替换、幻身解除、全员幻身战败、欢愉专属护盾削减及第二阶段行动仍需单独实现或验证。录像验收要求止于第二阶段入场。 [阶段边界](video-verification.md)

按三秒间隔复核录像 B 第一阶段，可见的队伍头像维持原角色，未看到幻身替换。207.05086 秒（PTS `18634577`）首领显示 50% 生命及满屏障。219.05066 秒（`19714559`）显示 50% 生命及 96% 屏障。291.05028 秒（`26194525`）前馈控制操纵显示 52% 生命及 54% 屏障。324.05018 秒（`29164516`）显示 52% 生命及 30% 屏障。360.06631 秒（`32405968`）显示仪式失效提示及 8% 生命。画面给出屏障存续期间的读数，触发阈值对应的命中时点需要逐帧单独定位。 [录像索引](video-verification.md)

## 第六代长夜自爆与第二批胚芽

以下 Trace 来自 `remembrance-22` 的 283 输入录像候选。德谬歌前两次手动攻击的相容分支分别给出 `107392.0456`（Trace `10102`）及 `419550.4500`（`11641`）。第二次首段三目标合计实算 `168486.74`，录像显示 `168486`。两次候选合计比旧分支多削减 `97493.63` 屏障。 [录像观测](../../../scenarios/remembrance-moc/observations.json) · [候选输入](../../../scenarios/remembrance-moc/operations.json)

| 录像时间 | 实机 | 实算与 Trace |
| --- | --- | --- |
| 04:48.683 | 长夜自爆，两只胚芽各 `297107 + 71305`，首领 `211403`，两只胚芽均存活。总伤 `948228`，屏障从 60% 降到 54%。 | 两只胚芽各 `297107.1170 + 71305.7081`，首领 `211403.1410`，总伤 `948228.7911`。Trace `13115–13131`、`13193`。屏障从 61.14% 降至 54.77%。 |
| 04:51.416 | 【前馈控制操纵】显示首领本体 `+102128`，屏障仍为 54%。 | 本体从 `2771855.74` 恢复到 `2873984.40`，实算 `102128.6580`，屏障不变。Trace `13296`。 |
| 04:56.851–04:57.001 | 小伊卡群攻击杀两只胚芽，出现两笔 `102128`。屏障从 54% 降到 46%，总伤 `823764`。 | 两笔各 `102128.6580` 全数扣盾，Trace `13540`、`13550`。计入后群攻总伤 `769347.18`，屏障从 54.77% 降至 47.25%，本体维持 `2873984.40`。Trace `13579`。 |

【前馈控制操纵】的 `HealByTargetMaxHP` 读取目标上限，首参为 2%。【胎儿之梦】的 2% 对应胚芽 `OnBeforeDying` 中的 `LoseHPByRatio`，目标是亚婆离，类型为量子，`RatioType: MaxHP`、`ConsumeShield: true`。该回调还更新【稳态失衡】充能。屏障减伤在亚婆离自身的 `OnBeforeBeingHitAll`，长夜对两个胚芽的命中只读普通韧性减伤。新版将两笔胚芽阵亡损失归入击杀行动总伤，与普通攻击命中分别保留 Trace。录像首次显示总伤时两笔阵亡已结算，逐帧没有可单独读取的计入前小计。 [治疗回调](../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_W5_Witch_00_Ability.json#L653) · [阵亡回调](../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_W5_Witch_00_Ability.json#L1641) · [屏障减伤](../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_W5_Fallen_00_Ability.json#L7285)

群攻总伤还比录像少 `54416.82`。录像两笔结界真伤 `52499`、`50479` 的比值与长夜月 E1 在场敌人数变化的 `1.30 / 1.25` 一致。按这两个倍率和结界的 24% 反推，两个胚芽的共同伤害基准约 `168265`，模拟为 `164371`。若其余乘区均已对齐，录像对应的累计治疗约 `81783`，模拟为 `79891`。风堇光锥的 `OnAfterAttack` 指向 `AttackTargetList`，而模拟的追加伤害只有首领一笔 `4256.70`。仍需验证目标何时离开该列表，以及附伤与胚芽阵亡回调的结算顺序。 [光锥回调](../../../../TurnBasedGameData/Config/ConfigAbility/Equip/Equip33.json#L232)

## 小伊卡第三、四次群攻复核

`remembrance-23` 最早的数值差异发生在 `04:15.001`（PTS `22950054`，Trace `11226`），第二批胚芽尚未入场。唯一可选目标亚婆离承受两笔风伤。主伤显示 `50315`，模拟 `46543.08`。光锥附伤显示 `3578`，模拟 `3446.81`。两笔总伤显示 `53893`，模拟 `49989.89`。风堇选技前四名角色的生命读数 `12678 / 10069 / 7923 / 9741` 均与模拟显示一致。小伊卡累计治疗为 `75405.92`；若保留当前的主伤乘区，需 `81516.92` 才能得到实机主伤。附伤也有独立偏差，故该治疗读数仍需交叉验证。 [录像索引](../../../scenarios/remembrance-moc/video-evidence.json) · [光锥扣血配置](../../../../TurnBasedGameData/Config/ConfigAbility/Equip/Equip33.json#L107)

`04:57` 的小伊卡群攻按目标结算。当前候选先处理亚婆离，再以 `1.25` 原伤倍率命中 `sprout:3`（Trace `13389`），随后昔涟真伤使其生命归零（Trace `13395`）。`sprout:4` 以 `1.30` 原伤倍率承受下一笔主伤（Trace `13405`）。两笔主伤实算 `206320.64`、`214573.47`，对应真伤 `49516.95`、`51497.63`。录像真伤 `50479`、`52499` 的比值约 `1.0400`，与模拟的阶段切换相符，绝对读数仍较高。暂停帧的跳字重叠，实际两只胚芽的受击身份以及附伤读取的在场状态仍待核对。 [逐目标 E1 回归](../../../tests/unit/evernight-profile.test.ts) · [E1 原伤配置](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Evernight_00_Ability.json#L4253)

`remembrance-24` 将【记忆永不落幕】按各受益者回合计时。小伊卡在 04:15 仍有该光锥的 16% 增伤，风堇光锥附伤实算 `3578.12`，与录像一致。主伤从 `46543.08` 升到 `48316.15`，录像显示 `50315`。若剩余乘区相同，累计治疗需求为 `78525.47`–`78527.04`，比模拟的 `75405.92` 多约 `3120`。维护者确认死龙自己的治疗不进入小伊卡的账本。 [昔涟光锥配置](../../../../TurnBasedGameData/Config/ConfigAbility/Equip/Equip31.json#L43) · [风堇光锥配置](../../../../TurnBasedGameData/Config/ConfigAbility/Equip/Equip33.json#L232)

维护者在 03:44–03:45 观察到德谬歌的血条恢复。PTS `20218547` 的昔涟显示 `7005`，PTS `20272526` 显示 `7788`，对应两次约 `391.84` 的直接治疗。Trace `10232` 同一位置的德谬歌也因两次百分比同步从 `7005.06` 升至 `7788.73`，遐蝶新蕊达 `82.002%`。按当前其他治疗量，若另给德谬歌记一次同额独立治疗，新蕊应达约 `83.15%`，而画面显示 `82%`。上游监听不可选中队友的掉血，实际天赋受疗名单读取 `AllLightTeam`。保持当前这段回血的同步归因，保留累计治疗的独立差异。 [掉血监听](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_HyacineServant_00_Ability.json#L1370) · [天赋治疗目标](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_HyacineServant_00_Ability.json#L930)

小伊卡本次群攻的风堇光锥附伤按实际命中名单，在阵亡提交前计算。维护者从录像辨认出击杀窗口内的附伤，胚芽是否由主伤单独击杀仍无法逐只辨认。当前候选中 `sprout:3` 由主伤和昔涟真伤共同降至 0，`sprout:4` 由主伤降至 0，均保留至光锥结算后。包含两笔扣盾的总伤实算 `812813.03`（Trace `13458`），录像 `823764`。 [逐目标回归](../../../tests/unit/fallen-profile.test.ts) · [光锥命中名单配置](../../../../TurnBasedGameData/Config/ConfigAbility/Equip/Equip33.json#L278)

## 源质吞噬与血脑屏障耗尽

PTS `26050514` 的【拔芽击仔】先把遐蝶从 `12678` 打到 `12012`。随后【源质吞噬】加载 `Skill01[5] = 0.1`，把当前生命压到可回复上限 `11410.41`，生命上限仍为 `12678.23`。按实际损失计入新蕊，风堇选技时对齐 `11410` 生命和 `47%` 新蕊，第八代死龙召唤前对齐 `141%`。该代引爆总伤实算 `498968.33`，录像显示 `498968`。 [胚芽施加配置](../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_W5_Witch_00_Ability.json#L357) · [可回复上限配置](../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_W5_Fallen_00_Ability.json#L8602)

屏障耗尽时的 `TriggerStanceCountDown` 设置 `IgnoreMuteBreak: true`。PTS `32386519` 可见白色韧性条和弱点同时熄灭。模拟在击穿那一段之后清空韧性并立即扣除 35% 生命上限。剩余弹射读取已清空的韧性，首领本体最终为 `8.245%`（Trace `15421`），录像显示 `8%`。末次长夜对两只胚芽各造成 `235799.30` 主伤，对首领造成 `745690.09`，加上三笔真伤后实算 `1509437.98`（Trace `15893`），录像显示 `1509437`。 [韧性清空配置](../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_W5_Fallen_00_Ability.json#L7073) · [破盾回归](../../../tests/unit/fallen-profile.test.ts)
