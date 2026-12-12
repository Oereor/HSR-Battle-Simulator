# 小伊卡累计治疗与录像伤害

## 治疗目标

维护者确认，风堇战技和终结技能治疗在场的死龙，德谬歌不进入这两种治疗的目标列表。锁定配置对风堇的队友治疗使用 `AllTeamMember - Caster.GetServant`，小伊卡的天赋和【雨过天晴】治疗使用 `AllLightTeam`。死龙引爆后使用 `AllTeamMember - Caster` 治疗队友。【雨过天晴】的生命上限光环另有包括不可选中单位的选择器。 [风堇战技](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Hyacine_00_Ability.json#L639) · [风堇终结技](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Hyacine_00_Ability.json#L1262) · [小伊卡天赋](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_HyacineServant_00_Ability.json#L930) · [死龙引爆](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_CastoriceServant_00_Ability.json#L3810)

`remembrance-18` 曾给德谬歌派发治疗事件。例如第二波第一次风堇终结技记入名义治疗 `2178.742`，随后战技再记入 `1742.993`。即使实际治疗为零，名义治疗仍进入小伊卡和遐蝶的账本。`remembrance-19` 按治疗目标资格在入口过滤这类事件。相同改动用于小伊卡结算待治疗标记，避免不可选目标单独触发一批治疗。 [风堇 Profile](../../../src/battle/profiles/allies/hyacine.ts) · [遐蝶 Profile](../../../src/battle/profiles/allies/castorice.ts) · [战技和终结技回归](../../../tests/unit/ally-profiles.test.ts)

维护者进一步确认，风堇 E1 在德谬歌攻击后直接向它治疗，德谬歌的生命变化也贡献新蕊。配置的 E1 治疗目标为 `ParamEntity`。`remembrance-20` 在该回调按攻击者结算，将昔涟到德谬歌的生命比例同步作为单独的生命变化记录。配置在德谬歌生成和昔涟生命改变时均调用 `HPSync`。遐蝶群体耗血按 `AllTeamMember - CasterServant` 选取，德谬歌由昔涟的当次生命变化同步扣血。 [风堇 E1](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Hyacine_00_Ability.json#L3172) · [德谬歌同步回调](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_CyreneServant_00_Ability.json#L3264) · [遐蝶战技](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Castorice_00_Ability.json#L404)

维护者确认【雨过天晴】附加全队治疗允许溢出。运行时的 `healed` 事实同时记录实回、名义治疗与溢出量，满血时仍发布该事件。小伊卡和新蕊都读取这里的名义量。专项测试同时核对满血目标的实回为零且溢出量等于名义量，以及两个账本的入账。 [治疗事实](../../../src/battle/state.ts#L369) · [溢出及同步回归](../../../tests/unit/castorice-profile.test.ts)

## 第一波第二次群攻

`99.45022 s`（PTS `8950520`）实机总伤 `268173`。旧版 Trace `4964` 实算 `260724.250436`，`remembrance-21` Trace `4969` 实算 `268173.988313`。天马与狮鹫各承受一段群攻和一段【愿虹光永驻天空】附伤，昔涟分别追加 24% 真伤。该次结算无击破，小伊卡的暴击率为 105%。 [录像观测](../../../scenarios/remembrance-moc/observations.json)

| 每个目标的伤害 | 录像辨读 | Trace |
| --- | ---: | ---: |
| 小伊卡群攻后的真伤 | 23341 | 22620.386949 |
| 光锥附伤后的真伤 | 2610 | 2610.992126 |

真伤跳字可在 PTS `8940009`–`8951966` 核查。主伤和光锥附伤在 Trace `4913`、`4938` 读取相同的原伤、暴击、增伤、防御、抗性、易伤和韧性乘区。光锥附伤的倍率以属性为基数，因此相符的附伤真伤可交叉核对这些共享乘区。假定光锥基数和两目标乘区沿用 Trace，按 `268173` 的整数显示区间反推，累计治疗约为 `51304.52`–`51304.73`，模拟账本为 `49720.08`，差约 `1584.44`–`1584.65`。

维护者在 `80.10016 s`（PTS `7209014`）附近辨认出第二代死龙主动引爆后显示 `+1584`。配置的 `Skill23_Phase02` 在六次弹射后执行 `DamagePerformFinish`，再治疗其他队友，最后静默移除死龙。`GoDie` 在此期间隐藏生命条刷新，风堇 E1 的 `OnListenAfterAttack` 直接治疗攻击者。旧版把整次攻击的完成事件延迟到死龙离场后，漏掉了这一次 E1。修正后 Trace `4259` 计入约 `1584.646`，小伊卡出手前累计治疗为约 `51304.73`。同一攻击仍只结算一次 E1，四次喷吐之间没有 E1 治疗。 [死龙完成伤害](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_CastoriceServant_00_Ability.json#L3807) · [死龙静默离场](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_CastoriceServant_00_Ability.json#L3875) · [风堇 E1](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Hyacine_00_Ability.json#L3172)

长夜强化技的两套配置均先执行 `DamagePerformFinish`，再以 `LoseHPByRatio` 消耗当前生命的 100%。模拟已有相同顺序。第三代长夜在 Trace `4545` 得到名义治疗 `1417.179`，实际恢复 `312.155`，之后扣尽当时的生命。回归覆盖攻击结束、E1 入账、自爆扣血的顺序。 [长夜强化技](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_EvernightServant_00_Ability.json#L4464) · [长夜自爆](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_EvernightServant_00_Ability.json#L4612)

`01:37.384`（PTS `8764533`）结束风堇的第二次战技后，遐蝶显示 75% 新蕊，旧版 Trace `4823` 为 `25529.04`。`01:37.867`（PTS `8808018`）小伊卡天赋后显示 86%，旧版 Trace `4893` 为 `29268.96`。模拟在该批发布四笔单体与五笔全队治疗，八笔完全溢出，另含小伊卡自身的部分溢出。录像与新版模拟随后均显示 90% 新蕊。 [录像观测](../../../scenarios/remembrance-moc/observations.json)

## 第二波的连带差异

| 时间 | 录像总伤 | `remembrance-18` | `remembrance-19` | `remembrance-20` |
| --- | ---: | ---: | ---: | ---: |
| `03:07.000`，第一次风堇终结技后小伊卡 | 754408 | 757731.67 | 685229.01 | 696369.48 |
| `03:12.751`，接下来的风堇战技后小伊卡 | 634837 | 680591.31 | 610492.28 | 610920.18 |
| `04:57.001`，第二次风堇终结技前小伊卡 | 823764 | 616678.85 | 504260.18 | 540024.42 |

修正治疗目标后，第五代死龙的观察候选用三次弹射清除两只胚芽。第八代死龙召唤前，`05:05.750`（PTS `27517535`）录像显示 `141%` 新蕊，模拟在该次小伊卡群攻结算时为 `(34000 + 13585.18) / 34000`，约 `139.96%`。第七代长夜的攻击演出中，`05:47.000`（PTS `31230024`）录像已显示 `102%`。`05:48.250`（PTS `31342537`）可插入遐蝶终结技，而新版候选在长夜行动结束的 Trace `14933` 只累计 `31363.77 / 34000` 新蕊，距开启窗口少 `2636.23`。

对应的历史回放在 Trace `14475`、`14554` 把德谬歌两次行动触发的风堇 E1 名义治疗计入新蕊，每次 `1391.70`，实际治疗均为零。`remembrance-20` 恢复这两次直接回调，新蕊从 `1391.70` 增至 `4175.09`，与录像的 `4% → 12%` 相符。第七代长夜攻击后现可再次插入遐蝶终结技。模拟此时超额新蕊 `431.78`，对应录像 102% 的区间为 `680–1020`。两个已读到新蕊的帧上，遐蝶个人当前生命均显示 `11410`，而 `remembrance-19` 的相应模拟结算点为 `12678.23`。该生命差异和这段实际受疗及扣血仍待对照。 [录像操作与随机候选](../../../scenarios/remembrance-moc/operations.json)

## 德谬歌生命白值与屏障伤害

德谬歌使用 `HPInherit` 继承昔涟的养成生命。旧版把召唤时已受【雨过天晴】加成的 `8828.59` 用作生命白值，之后又据此计算昔涟天赋、【雨过天晴】和遗器 `127` 的生命提高，得到 `20729.20`。`remembrance-20` 保留 `2455.488` 白值及配装的静态生命贡献，动态效果分别应用，两个后期攻击的生命上限为 `10007.23`。死龙召唤增伤在配置中使用 `AllTeamMember`，德谬歌的增伤乘区也从 `1.8` 调整到 `1.7`。 [忆灵生命继承](../../../../TurnBasedGameData/ExcelOutput/AvatarServantConfig.json#L169) · [死龙怒啸目标](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_CastoriceServant_00_Ability.json#L6318)

`05:27.8` 和 `05:30.8` 首段分别显示暴击 `23119` 与非暴击 `4779`，模拟为 `23119.05` 和 `4779.92`。七段分别取六次和五次暴击，实算总伤 `143494.23` 和 `125155.10`，与两段录像的显示值相符。录像只确定首段是否暴击和两次总伤，其余六段的相容次序记为候选输入。 [伤害观测](../../../scenarios/remembrance-moc/observations.json)

## 天空之诗的层数与累计治疗

德谬歌施放一次忆灵技时，配置给风堇的【献予「天空」之诗】增加 2 层，风堇每次战技或终结技结算后消耗 1 层。主动以风堇为目标时额外恢复固定 24 点能量。诗篇用 `ExtraHealRatio` 修改风堇给小伊卡的累计治疗入账，当前技能等级下为 72%，治疗跳字和实际生命恢复沿用原量。锁定配置中普通攻击、定向诗篇和【故事】追加攻击均可累积该层数。 [德谬歌施加配置](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_CyreneServant_00_Ability.json#L652) · [定向回能](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_CyreneServant_00_Ability.json#L1430) · [风堇入账](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Hyacine_00_Ability.json#L1771)

录像里的风堇在 03:07、03:21.501、03:38.801、04:15.001 分别显示 5、4、6、5 层。`remembrance-24` 每次授予时覆盖为 2 层，第二波第一次风堇战技后过早耗尽。此前两次群攻读取的累计治疗仍对齐，因为诗篇在其主伤取值时已正确覆盖此前的治疗。该次战技跟随的小伊卡群攻触发的 E1 治疗在伤害读取之后入账，因此到下一发群攻才体现差额。 [录像观测](../../../scenarios/remembrance-moc/observations.json)

在 `remembrance-25`，新计入 03:12 群攻后风堇 E1 的 `1002.02149`、第五代死龙引爆后风堇 E1 的 `1116.11545`、德谬歌首次手动攻击后风堇 E1 的 `1002.02149`，共 `3120.15843`。04:15 群攻取值前累计治疗由 `75405.92` 升至 `78526.08`。主伤 `50315.38851`，光锥附伤 `3578.11587`，总伤 `53893.50437`（Trace `11205`、`11217`、`11233`）。04:57 群攻总伤实算 `823764.79174`（Trace `13461`）。四个整数显示与录像一致。 [回放复核入口](acceptance-matrix.md)

阿哈的自然行动和固定演出仍逐段发布掉血。自然阿哈伤到风堇和第四代长夜后，小伊卡分别实回 1 点，并因【雨过天晴】发布全队治疗。固定阿哈伤到遐蝶一次、长夜月两次的相容候选，天赋分别实回 1 点、2 点，同样记录全队溢出。两批分别计入 `3134.69` 和 `2742.85` 名义治疗。第四代死龙清波时，小伊卡给死龙结算一笔对伤者的治疗及一笔全队治疗，各 `436.45`。第六代死龙在场且满血时仍收到全队的 `391.84` 名义治疗。死龙自身的群体治疗来源独立。 [小伊卡天赋](../../../src/battle/profiles/allies/hyacine.ts#L205) · [清波治疗回归](../../../tests/unit/castorice-profile.test.ts)
