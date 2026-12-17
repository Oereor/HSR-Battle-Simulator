# E5.2 火花
首轮原生研究完成，未验证项见末节。4.7.0 TurnBasedGameData 957e082a26。

## Observed · ExcelOutput 与 TextMapCHS

按 Enka 6/10/10/10、420 节点 10、E2 筛选 AvatarSkillConfig、AvatarSkillTreeConfig 及 AvatarRankConfig。LevelUpSkillID 已核对，29 按候选升格档分别列出，非 Enka 实测。表内参数为原始值，文本占位符从 1 起算。

|ID/技能等级或星魂阶数|名称|参数|技能说明|
|---|---|---|---|
| 150101 / 6 | 哑火了吗 | [1] | 对指定敌方单体造成等同于火花#1[i]%攻击力的火属性伤害。 |
| 150102 / 10 | 尖叫！火花花连线中 | [20, 28, 3, 7, 4] | 开启直播连线，使普攻变为【百花齐放，胜者独享！】并发动1次【互动陷阱】，本次技能内可以重复发动【互动陷阱】，最多发动#1[i]次。施放本技能不视为使用战技。 |
| 150109 / 10 | 互动陷阱 | [2, 1, 2, 0.2, 0.1] | 使【百花齐放，胜者独享！】对指定敌方单体的伤害倍率提高#4[f1]%，对其相邻目标的伤害倍率提高#5[f1]%，并随机获得一种礼物：。【红红火火】：#3[i]个笑点和#1[i]个战技点。【恍恍惚惚】：#2[i]个笑点。施放本技能不视为使用战技。 |
| 150103 / 10 | 万我狂欢，镜头不要停 | [2, 0.5, 0.6] | 获得#1[i]个笑点。对敌方全体造成等同于火花（#3[f1]*欢愉度+#2[f1]%）攻击力的火属性伤害。 |
| 150104 / 10 | 幕后花手 | [0.2, 0.48, 0.4, 0.2] | 火花持有【好活当赏】时：。施放强化普攻可对指定敌方单体造成#3[i]%的火属性欢愉伤害，并对其相邻目标造成#4[f1]%的火属性欢愉伤害。且每发动1次【互动陷阱】会使强化普攻攻击时，额外对随机1个受到攻击的敌方目标造成1次#1[f1]%的火属性欢愉伤害。施放终结技可对敌方全体造成#2[i]%的火属性欢愉伤害。 |
| 150106 / 1 | 攻击 | [] | 攻击敌人，进入战斗后削弱敌方目标对应属性韧性。 |
| 150107 / 1 | 流量变现 | [2, 0.5, 10] | 使用秘技后使一定区域内的敌人陷入#3[i]秒的【拉黑】状态，【拉黑】状态下的敌人无法发现我方目标。若主动攻击陷入【拉黑】状态的敌人，进入战斗后，对敌方全体造成等同于火花#2[i]%攻击力的火属性伤害，并为我方恢复#1[i]个战技点。 |
| 150120 / 10 | 信号溢出：好戏返场！ | [0.25, 0.5, 20, 2] | 对敌方全体造成#2[f1]%的火属性欢愉伤害，并额外造成#3[i]次伤害。每次伤害对随机敌方单体造成#1[f1]%的火属性欢愉伤害。使火花获得#4[i]个【爆点】，可用来抵扣火花的战技点消耗。消耗【爆点】视为消耗战技点。 |
| 150108 / 6 | 百花齐放，胜者独享！ | [1, 0.5] | 结算直播连线结果，对指定敌方单体造成等同于火花#1[i]%攻击力的火属性伤害，并对其相邻目标造成等同于火花#2[f1]%攻击力的火属性伤害。 |
| 150110 / 6 | 百花齐放，胜者独享！ | [1, 0.5] |  |
| 150129 / 1 | 欢愉万相★兔子戏法 | [0.15, 10, 1, 8, 0.5] | 当「欢愉」命途升格时，欢愉技的伤害倍率提高原倍率的#5[i]%，我方目标造成伤害时无视敌方目标#1[i]%防御力，每持有#2[i]点【绝活共赏】，【红红火火】触发时额外提供#3[i]点爽点，最多额外提供#4[i]点。 |
| 150129 / 2 | 欢愉万相★兔子戏法 | [0.2, 10, 1, 12, 1.2] | 当「欢愉」命途升格时，欢愉技的伤害倍率提高原倍率的#5[i]%，我方目标造成伤害时无视敌方目标#1[i]%防御力，每持有#2[i]点【绝活共赏】，【红红火火】触发时额外提供#3[i]点爽点，最多额外提供#4[i]点。 |
| 1501101 / 1 | 甜蜜！笑点签售会 | [2000, 100, 0.05, 0.8] | 若火花攻击力高于#1[i]点，每超过#2[i]点攻击力可使自身欢愉度提高#3[f1]%，最多提高#4[f1]%。 |
| 1501102 / 1 | 炫目！人设万花筒 | [2, 4, 8, 1, 1, 4] | 队伍中「欢愉」命途角色数量等于1/2/3或以上时，火花施放终结技额外获得#1[i]/#2[i]/#3[i]个笑点及#4[i]/#5[i]/#6[i]个【爆点】。 |
| 1501103 / 1 | 沸腾！真伪调色盘 | [0.08, 0.8] | 当前每拥有1个笑点，使我方全体暴击伤害提高#1[i]%，最多提高#2[i]%。 |
| 150101 / 1 | #全网热搜：她是谁？ | [5, 0.015, 0.15] | 阿哈时刻结束时获得#1[i]个笑点。当前每拥有1个笑点，使我方全体全属性抗性穿透提高#2[f1]%，最多提高#3[i]%。 |
| 150102 / 2 | #观众的眼睛是雪亮的 | [2, 0.1, 2, 4] | 阿哈时刻结束时使火花获得1个额外回合和#1[i]个【爆点】。每消耗1个【爆点】使自身暴击伤害提高#2[i]%，持续#3[i]回合，最多叠加#4[i]层。 |

## Observed · Config/ConfigAbility/Avatar/Avatar_Sparxie_00_Ability.json

- Skill02_Phase02 与 Skill21_Phase02 均包含 IncludeTaskListTemplate、AddModifier 和 ModifySPNew。Skill11_Phase02 独立调用 DamageByAttackProperty。1501001 提升 150108，1501002 提升 150109。
- GlobalTemplates 中 Avatar_Sparxie_00_Skill02_GrandPrize 在无 MustGrandPrize 时递减 GrandPrizeChance 并清零 MinorPrizeGetNum，发放 ModifyTeamBoostPoint 及 JDOLDFECMPL。对应 MinorPrize 分支递减 MinorPrizeChance、增加 MinorPrizeGetNum。两种余量同时耗尽时重新填充。强制路径跳过这些计数变化。
- GlobalModifiers 中 Passive01 后缀的 OnListenBpChange 出现 LAJIKDENEOO，OnListenElationTimeEnd 出现 TurnInsertAction、AddModifier、LAJIKDENEOO 和 ModifyEntityBoostPoint。Rank02_InsertActionSave 在 OnWaveMonster、OnListenInsertAbilityFinish 等边界监听。Skill04_Phase02 也有 ModifyEntityBoostPoint，不能将其并入团队战技点。

## Derived · 接口和测试

- 技能内首次及重复互动合计最多 20 次，独立支付并触发有效消耗，不发布战技施放事件。首发与重复共用计数和礼物状态；候选动作只有继续支付或完成强化普攻。普通输入不能调用 Skill21。支持爆点替代支付，暴击伤害 E2 仅计爆点消耗。两种礼物需按剩余权重生成合法随机分支。
- 4 欢愉终结技获得 2+8 笑点与 4 爆点。欢愉技群体 0.5 加 20 次随机 0.25 并获得 2 爆点。E1 时刻结束另得 5 笑点，E2 另获额外回合与 2 爆点，不能将结束后的授予提前并入时刻消费。
- Unknown：需继续解码 Skill02 与 Skill21 中 28、3、7、4 的动态条件，明确强制中奖、权重重填时机及爆点优先级。录像需覆盖连续小奖、首个大奖和结束前后两种余额。

## E4.1 in-progress
实现共享支付分解与消耗事件。
首轮 6 测通过，tsc 指出 fixture 缺少 opening，修正后重测。

E4.1 verified（共享支付基础）。battle/payment.ts 的 quotePayment(view, actor, cost, key, priority) 返回 points Effect 或 undefined。优先级 first / last 指替代资源优先或后用，原生顺序待证。支付时重新计算，拒绝过期序号与资源不足；替代量发布 resourceChanged，pointsSpent.amount 表示总消耗，payment 保留普通和替代分量。既有 points 效果保持原行为。已通过 pnpm exec tsc --noEmit、相关四文件 ESLint、pnpm exec vitest run tests/unit/payment.test.ts（6 项）及 pnpm check:architecture。仍需角色内输入、预约和真实支付顺序集成验证。

## E5.2 Profile in-progress
核实技能内操作与随机抽取接口。

Observed：Config/ConfigCharacter/Avatar/Avatar_Sparxie_00_Config.json 的 DynamicValues.Floats 映射 610649425、865794299、-1166314553 到 Skill02 的 1/2/3。PassiveSkill01 初始化大奖 3、小奖 28−3。Skill02/21_Phase02 对 MinorPrizeGetNum ≥ 7−1 且剩余大奖 >0 强制大奖，否则 RandomConfig 按余量抽取。Skill11_Phase02 对随机附伤设置 StanceValue 15。上述覆盖前文对应 Unknown。爆点优先仍为候选。

E5.2 implemented，部分 verified。src/battle/profiles/allies/sparxie.ts 导出 sparxieProfile 与 sparxieOpening。tests/unit/sparxie.test.ts 4 项通过，含无支付拒绝、爆点、6 小后强制大、21 次欢愉伤害及 E1/E2 结束触发。tsc --noEmit 与两文件 ESLint 通过。首轮失败因测试缺少 split 属性、随机选项应为 no、外层会发一次 skillStarted，已修正。直播链使用 managesUses，仅收尾发布强化普攻 skillUse。爆点优先及转换取整属候选；仍需核验升格、临时强制中奖、额外回合调度、队友属性投影与实机差分。
E5.2 补充 verified。活动 aha-arrival.values.ascension 选择 29 档位，应用全队无视防御、欢愉技倍率及大奖额外爽点。新增封顶测试，5 测及 ESLint 通过。

E16 · 150108 Lv6 BPAdd.Value=1，BPNeed=-1。首次互动按原始帧 688–816 的笑点和战技点逐步核对，15 次中第 3、5、9 次大奖。帧 816–824 战技点 0，828–832 为 1。强化普攻内部 skillUse 开始只回一次，不改支付费用和礼物保底。
