# 天谴之矛、蛮神及关联生命

## 配置与实体

Observed / configured。4.7.0 的 `TurnBasedGameData` `Monster_W4_Hearse_00_Ability.json` 通过 `DefineHPSharedGroup` 将 Hearse 设为主、Nikadory 设为从，并多处以 Nikadory 为 `LinkOwner`、Hearse 为 `Follower` 建立 `SetupActionDelayLink(OrderInLink=1)`。具体 JSON pointers 见 `docs/investigations/action-scheduling-audit/audits/upstream.md` 的 AS-006。LeaveTeam 隐藏主控。另查同目录 HearsePart、Nikadory，`Config/ConfigCharacter/Monster/Monster_W4_Nikadory_00_Config_WithHearse.json`，以及 `Config/ConfigAI` 下两名敌人的 AI。数值取 `src/battle/data/acheron-moc.json` 第二波，不直接使用从属模板的单体 HP。

|实例|HP 和生命周期|行动与命中|
|---|---|---|
|4014020 hearse|每阶段 15502606.542，耗尽后新阶段重新开始|上游为独立实体，通过 ActionDelayLink 与 Nikadory 关联。模拟器当前将其设为隐藏、不可选、不占位，并在 `turnEnded` 后发出插入请求，这是现有 Profile 模型而非已确认的上游调度语义|
|4014012 nikadory|hpOwner 指向 hearse，镜像变化不能重复扣血|中央可选，独立韧性、战甲、行动与受击|
|4012060 conquest|各自独立 1356478.072425，二阶段乘 1.2|占位可选，无自然行动，左右各二，每次重新生成实体|

Derived。Skill01_Phase02 对 LeftToRightLightTeamTarget 排除忆灵，维护者确认从我方看依次对应 4/3/2/1。绑定者及对应召唤来源的易伤加项取部件技能 [0]，本关不安装追加弱点。存活时受征服的可回复 HP 上限为角色最大生命乘 (1 − 0.5 × 对应部件剩余生命比例)。上限下降会压低已有生命，上升不会自动补血。因上限下降触发灵砂紧急追击按正常阈值和冷却处理。

Observed。HearsePart Passive.OnBeforeDying（695–927）读取 MDF_KillByHearse。正常死亡解标，并按 -344492960 / -828380674 对应的 Skill01[2/3] 对主控执行 LoseHPByRatio，各为最大生命的 13.5%。这是独立 HP 变化，无暴击、攻击或受击回能。维护者确认应当计入右上角总伤，主控 hpChanged 携带 includeInTotal，镜像同步不计入。连续死亡逐个扣至零，多余数量不结转。当前由 entityDied 同步处理，同窗其他死亡监听的相对顺序仍需复查。

吸收分支先设置 KillByHearse=1，再 SetDieImmediately，跳过扣血和解标。Skill02 施加 Sign / Sign_Enhance，Skill03 按 Sign 判定禁锢后才清理。维护者核对后确认黑血与畏怖保留至此。吸收数 n 决定按目标最大 HP 的比例 0.9 − 0.15 × (4 − n)，满四再加 0.3。无视防御，分段 10/10/10/70%。模拟器以 absorbed 离场保留绑定来源至清除。

## 行动

Observed / Derived。Passive.OnListenTurnPhase2Begin 与 PassiveSkill_Insert、OneMorePerTurn 共同控制行动。转波秘技先结算，蛮神完成一个自然回合的两动，然后天谴之矛才召唤。第一阶段隔一个蛮神回合跟随。第二阶段首次二者均 0 AV，蛮神在前。主控顺序 Skill01 → 02 → 04 → 03。维护者进一步确认，符合条件的蛮神行动生成时，天谴之矛的独立行动槽会在相同 AV 一并进入行动序列，固定排在蛮神之后；天谴之矛自身不发生 AV 变化。蛮神回合结束前施放遐蝶终结技并召唤死龙时，死龙因后续拉条批次而先于这些既有 0 AV 行动。当前模拟器的 `turnEnded` 插入请求模型没有表示这个预生成槽，因此接受的 F Replay 中 Hearse 请求先于死龙，是模拟器模型差异，不是维护者观察的反例。异常控制、跳过回合和二阶段后续周期也未由完整录像验证。

WithHearse AI 按阶段、AIFlag 与 OneMore 判断分支。401401204 倍率 2.8，分 40/60%。206 读 Skill03 的 1.8，五段均分。208 调用 Skill14_Phase02，读 Skill04 的 0.9，按 [2] 共十次弹射。WithHearse 第 363 行将 -598957427 映射到参数 2，Ability 第 7018 行设置 Skill04Count 为该值减一。首发按仇恨，后九次先排除上次命中者，无其他目标时回退。每次回能 5。排除取 [1] 的五次模型。Skill05 在 DamagePerformFinish 后才加荣耀与盾，不能把 20% 增伤提前算入本次群攻。211 为七层战甲，破甲和后续固定伤害分别 10% 和 1%。209 的泰坦神躯与 212 的荣耀对应，荣耀初始一层，施放战技或终结技增加，上限二，攻击按荣耀层数扣盾。转阶段战甲恢复为七层，清理泰坦神躯和荣耀，煞火缠身保留。取消终结技准备和异常打断仍缺实测。

检查入口为 src/battle/profiles/hearse.ts、tests/hearse.test.ts、tests/acheron-wave.test.ts。上述配置事实、维护者裁定和待验证模拟分支的证据强度不同，功能胜利不能证明全部分支。

## 行动值交叉验证

MonsterSkillConfig.json 第 70602 行，401401209 的 DelayRatio 为 1.25。其他 4014012 技能为 1。蓄力后下一自然行动约 78.914 AV，按速度 158.4 与 12500 行动值计算。先前只取基础 10000 会在第 22081 帧附近投影到 33.987 AV，错误地赶在花火和黄泉前。补提取后，浮元攻击后蛮神约 49.770 AV，花火 40.342，黄泉 43.862，与录像 50、41、44 一致。天谴之矛的 PassiveSkill_Insert 还在第 6030 行附近显式移除 Brave，支持转阶段清理。
