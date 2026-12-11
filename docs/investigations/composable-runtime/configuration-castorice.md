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

**Confirmed。** 维护者确认连续喷吐属于同一次攻击的不同阶段。风堇 E1 只在死龙回合完结且仍存活时提供治疗。运行时的连续十段喷吐和关联自爆共用攻击标识，在整次攻击完成时发布一次结算事件。录像第二代死龙的 75%、50%、25%、1% 已通过相容分支复现。 [死龙 Profile](../../../src/battle/profiles/allies/castorice.ts) · [录像读数](../../../scenarios/remembrance-moc/observations.json)

**Confirmed / Observed。** 第三次喷吐结算期间，PTS 15036002（167.06669 秒）仍显示 25%。正阳狮鹫清场演出开始时，PTS 15043565（167.15072 秒）显示 39%。维护者确认在清波时结算小伊卡天赋。运行时先消耗小伊卡 4% 生命上限，再结算受伤目标治疗、【雨过天晴】的全队治疗，以及遐蝶按队友掉血与受疗补入死龙生命。此次对应模拟为 `12286.22 / 34000`，约 `36.14%`。两边均可再喷两次，第二次进入主动引爆。 [小伊卡天赋配置](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_HyacineServant_00_Ability.json#L790) · [录像证据索引](video-verification.md)

**Confirmed / Derived。** 维护者确认换波重置单位的行动值。当前复位普通单位的自然行动槽，敌方实例重新生成，阿哈保留其场地槽。死龙仍沿用同一实例、行动及回合，保留基本倍率在 34%，并从一层【燃过后的重量】重叠。PTS 15592570 显示第二波首喷总伤 `238038`、忆质 `36/16`、追忆 `7`。切波后首次继续喷吐重新触发施技 Hook，之后同波连发沿用本次施技。第二次喷吐累计 `501634`。 [行迹移除回调](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Castorice_00_Ability.json#L4658) · [逐帧观察](../../../scenarios/remembrance-moc/observations.json)

维护者确认换波同时重置轮次倒计时。每波入场后经过 150 AV 才到达该波首个轮次边界，之后每隔 100 AV 到达下一边界。第六代死龙引爆后续接风堇选技，录像 PTS `22545029` 与模拟 Trace `11320` 对齐。 [轮次时间轴](../../../src/battle/timeline.ts) · [录像观测](../../../scenarios/remembrance-moc/observations.json)

## 待验证

治疗事件的底层读取口径、低血量保护及高星魂分支还需单独对照。低血量保护的配置把目标限制为我方非忆灵角色，并把超过生命下限的支出按 5 倍转给死龙。该路径需要伤害写入前的生命保护边界，和当前监听实际已提交生命变化的处理点分开。自动化用例覆盖秘技开场、常规新蕊入账、昔涟资源与诗篇联动、焰息及引爆段数、主动离场，以及同回合的跨波续选。 [代偿配置](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_CastoriceServant_00_Ability.json#L6711) · [专项测试](../../../tests/unit/castorice-profile.test.ts)
