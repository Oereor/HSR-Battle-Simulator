# 遐蝶与死龙机制证据

## 新蕊和开场

**Configured / Derived。** 配置先按均衡等级选择等级参数。均衡等级低于 5 时取存活我方非忆灵角色的最高等级，其余取 80。以该等级的平方乘以 5.3125 并向下取整，最后应用 2000 下限。录像编队走 34000 上限。后缀表达式的函数哈希 `1776456860` 对应 `floor`，`1099313850` 对应 `abs`，`696029444` 对应 `max`。 [新蕊上限配置](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Castorice_00_Ability.json#L2169) · [哈希复算](../../../../HSR-Battle-Engine-Audit/05-context-expression/hash-probe.md)

**Configured。** 生命降低监听取实际负向变化，排除死龙自身。遗世冥域未展开时等量计入新蕊，已展开时给存活死龙等量增加当前生命。行迹 `1407101` 另监听我方治疗，领取量为治疗事件读数的 100%，受单次技能或插入能力的累计额度限制，额度为新蕊上限的 12%。死龙在场时同样增加死龙当前生命。配置的 `SetHP` 写入保留为生命调整，供治疗监听与伤害监听区分。 [生命变化监听](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Castorice_00_Ability.json#L1839) · [治疗监听](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Castorice_00_Ability.json#L4326)

**Configured。** 遐蝶秘技进战时先生成死龙，初始生命为上限的 50%，随后在首波入场监听中消耗其他我方单位各自当前生命的 40%，最低降至 1。未通过秘技召唤时，首波入场配置发放 30% 新蕊。终结技召唤的死龙初始满生命，速度基础值 165，生成后行动提前 100%。遗世冥域在死龙离场时移除，展开期间降低敌方全属性抗性 20%。 [秘技入场与支出](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Castorice_00_Ability.json#L3164) · [终结技召唤](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Castorice_00_Ability.json#L1288) · [境界定义](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Castorice_00_Ability.json#L3562)

**Observed / Derived。** 遐蝶进战扣血和风堇秘技应用的入场回调优先级分别为 −81 与 −80。录像 B 的 PTS 1183535（13.15039 秒）中，遐蝶、长夜月、风堇、昔涟的剩余生命分别为 10338、9199、5972、6755。将遐蝶扣血放在风堇进战治疗前，四项模拟读数均符合整数显示。该帧还显示长夜月 14 点忆质和昔涟 6 点追忆，与该开场顺序的模拟读数一致。 [风堇秘技配置](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Hyacine_00_Ability.json#L2066) · [录像证据索引](video-verification.md)

## 昔涟联动

**Configured。** 昔涟首次终结技直接将队友特殊能量设为其上限。遗世冥域在场时，遐蝶同样接受这次补充。境界单独禁用遐蝶终结技，直到死龙消失。该补充走直接资源写入，死龙当前生命没有变化。 [昔涟首次终结技](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Cyrene_00_Ability.json#L1432)

**Configured / Derived。** 「献予『生死』之诗」允许新蕊积累至基准上限的 200%。遐蝶再次施放终结技时，读取并向下取整溢出的新蕊百分比，然后消费溢出量。每消费完整 1 个百分点，新生成死龙的引爆与消散弹射倍率增加 0.24 个百分点。召唤时若场上最多有 2 名可选敌方单位，每完整 1 个百分点的溢出再增加 0.48 个百分点。对敌人数的判断只发生于生成该代死龙时。 [诗篇储量与触发](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_CyreneServant_00_Ability.json#L5519) · [爆炸倍率](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_CyreneServant_00_Ability.json#L5940)

## 焰息、离场与换波

**Configured。** 普通焰息每次消耗死龙生命上限的 25%，生命最低降至 1，发出 10 个群攻伤害段。每段都按 0.1 分配当前焰息的总倍率。倍率以遐蝶生命上限为基数，按本代死龙已用焰息数依次为 24%、28%、34%，之后保持 34%。行迹 `1407103` 在焰息中增加死龙增伤，单层 30%，最多 6 层，作用到该死龙回合结束。 [首次焰息及伤害循环](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_CastoriceServant_00_Ability.json#L884) · [后续焰息控制](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_CastoriceServant_00_Ability.json#L8014)

死龙每次召唤刷新队友身上的【震彻寂壤的怒啸】，提供 10% 增伤，持续 3 回合。配置的同名修正使用 `Stacking: Replace`。 [怒啸增伤修正](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_CastoriceServant_00_Ability.json#L6431)

**Configured / Observed。** 死龙当前生命不高于上限 25% 时，`BPCost_3` 仍把输入映射到普通焰息 `Skill02/21/22`。该焰息开始后，`BP_Explode` 设置下一技能为 `Skill23`，随后本次十段群攻照常结算。主动引爆自动接续，六次随机单体弹射每次取遐蝶生命上限的 40%。弹射结束后治疗死龙之外的我方单位，治疗基础量为遐蝶生命上限的 6% 加 800。随后移除境界并执行静默离场。普通生命耗尽或寿命到期另走死亡回调路径，使用同规格的弹射和治疗。维护者截图在第三次喷吐后显示 `8499 / 34000`，仍可执行第四次群攻。模拟的相同边界生命为 `8500 / 34000`，面板一单位差异单独保留。 [低生命的技能映射](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_CastoriceServant_00_Ability.json#L7004) · [第三档焰息](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_CastoriceServant_00_Ability.json#L2424) · [维护者面板](../../../scenarios/remembrance-moc/maintainer-observations.json)

**Configured / Observed。** 光锥「致长夜的星光」将 20% 无视防御作为独立效果施加给各忆灵，长夜自爆后死龙继续受益。加入该效果后，四轮焰息累计依次显示 `68442`、`157352`、`276316`、`406281`，引爆后为 `864983`。焰息连发期间只发放一次施放忆灵技能的行迹收益，首轮后长夜月保持 7 点忆质、昔涟保持 9 点追忆。 [光锥配置](../../../../TurnBasedGameData/Config/ConfigAbility/Equip/Equip36.json#L274) · [录像读数](../../../scenarios/remembrance-moc/observations.json)

**Confirmed。** 维护者确认连续喷吐属于同一次攻击的不同阶段。每喷须结算全部十段和关联真伤，再处理被击败目标。普通连喷之间维持同一攻击，最终喷吐与关联引爆完成后触发攻击结束。若一喷清波，该波的攻击在换波提交前结算，风堇 E1 可以治疗仍在场的死龙。 [首次焰息的伤害配置](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_CastoriceServant_00_Ability.json#L1014) · [风堇 E1 回调](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Hyacine_00_Ability.json#L3172)

**Confirmed / Observed。** 第四代死龙的第三喷首段在 PTS `14950444` 清空狮鹫血条，累计总伤显示 `235674`。十段及真伤均结算后显示 `383810`，模拟实算 `383810.89`。PTS `15036002` 仍显示死龙 25% 生命，清场演出开始时 PTS `15043565` 显示 39%。模拟先结算风堇 E1 的 `1550.17`，再处理小伊卡天赋、【雨过天晴】全队治疗及遐蝶受疗折算，续喷前为 `13444.55 / 34000`，约 `39.54%`。 [小伊卡天赋配置](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_HyacineServant_00_Ability.json#L790) · [录像证据索引](video-verification.md)

**Confirmed / Derived。** 维护者根据寿命圆点确认清波结束死龙本回合。第二波复位普通单位的自然行动槽，敌方实例重新生成，阿哈保留场地槽。死龙沿用同一代和 34% 焰息基础倍率，按【倒置的火炬】获得一回合 100% 白值速度增益，以 392.70 SPD 跑条 25.4647 AV 后开始新自然回合。此时阿哈剩 4.84 AV，显示 5。新回合重叠【燃过后的重量】，首喷显示 `238038`，忆质 `36/16`、追忆 `7`，第二喷累计 `501634`。 [死龙速度回调](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_CastoriceServant_00_Ability.json#L8140) · [逐帧观察](../../../scenarios/remembrance-moc/observations.json)

**Observed / Derived。** 第五代死龙第四喷前三段对胚芽显示 `9029`，随后显示 `9390`，比例符合在场敌人由 3 降至 2 时的长夜月 E1 `1.30 / 1.25`。第四代引爆将三次弹射归给同一胚芽，可同时对齐第四代引爆总伤、第五代前三喷累计和第四喷的倍率变化。第五代引爆在剩余胚芽两次受击间穿插一次首领命中，实算 `2461491.61`，显示 `2461491`。第四喷最后一帧显示累计 `1134959` 和首领 70% HP。模拟普通伤害与真伤小计为 `1134959.05`，在开启弹射输入前另已记入胚芽阵亡的 `102128.66`。录像直到引爆画面才将该扣血计入累计。 [候选分支](../../../scenarios/remembrance-moc/operations.json) · [帧索引](../../../scenarios/remembrance-moc/video-evidence.json)

维护者确认换波同时重置轮次倒计时。每波入场后经过 150 AV 才到达该波首个轮次边界，之后每隔 100 AV 到达下一边界。第六代死龙引爆后续接风堇选技，录像 PTS `22545029` 与模拟 Trace `11320` 对齐。 [轮次时间轴](../../../src/battle/timeline.ts) · [录像观测](../../../scenarios/remembrance-moc/observations.json)

## 待验证

治疗事件的底层读取口径、低血量保护及高星魂分支还需单独对照。低血量保护的配置把目标限制为我方非忆灵角色，并把超过生命下限的支出按 5 倍转给死龙。该路径需要伤害写入前的生命保护边界，和当前监听实际已提交生命变化的处理点分开。自动化用例覆盖秘技开场、常规新蕊入账、昔涟资源与诗篇联动、焰息及引爆段数、主动离场，以及清波后重新跑条。 [代偿配置](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_CastoriceServant_00_Ability.json#L6711) · [专项测试](../../../tests/unit/castorice-profile.test.ts)
