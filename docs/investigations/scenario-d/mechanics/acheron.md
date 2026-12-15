# 黄泉 · 1308

锁定 4.7.0，TurnBasedGameData 957e082a。原生定位均相对 Config/ConfigAbility/Avatar/Avatar_Acheron_00_Ability.json。参数取 ExcelOutput 的 AvatarSkillConfig、AvatarSkillTreeConfig、AvatarExRankConfig，状态分类取 AvatarStatusConfig。E0，奇缘星魂 130801 单独读取，不启用同号普通星魂。参考 [Profile](../../../../src/battle/profiles/allies/acheron.ts)。

## Configured / Derived

|入口|有效执行路径与数值|
|---|---|
|AbilityList 15，BlockModifySp|普通能量置零，特殊 CurrentSpecialSP 独立。OnEnterBattle 优先级 −80，PointB1 首次战斗获得 5。满值 9，TriggerClampedChange 溢出量转 UltraSkillSpareCount_PointB1，最多 3。|
|PassiveUltra，OnListenDeBuffAdd|OnModifierOnStack 检查 Debuff、技能标志、Skill03_Special 与 RuondDeBuffCD。施加成功触发，单纯计时不触发。开战另有 MazeSkillEnterBattle 前后标志。施技或插入开始解锁，SettleSkillOrInsertAbility 结算集真赤。|
|GlobalTemplates 1、2、3，PassiveFlag01|集真赤为 Other（10013081）。战技加给主目标。死亡及离场累计待转移量，允许行动及 OnWaveMonster 重查。三个 AcheronPassive*Target 别名包含随机打乱、负面数、最高按精英计的怪物等级、集真赤层数排序及选中性限制。|
|AbilityList 1、3|普攻 50%，单段。战技先得 1 残梦，主目标 160%、相邻 60%，均按 10/10/10/70 分段，内部削韧 60/30。奈落在其他虚无队友 1/2 名时分别乘 1.15/1.6，涵盖普攻、战技、终结技和奇缘追击。|
|AbilityList 6、8、10、12、14|施放前特殊能量清零，激活 Skill03_Special，全体抗性降低 20%（10013082），无视弱点。三次啼泽雨斩各 24%，依次分 50/50、30/30/40、100。每次主攻削韧 15。Acheron_HitFlower 在主伤前触发雷心，每次有标记的斩击叠加 30% 增伤，最多 3 层 3 回合。Acheron_TiggerFlower 消去 1–3 层时，群攻倍率 15% × (1 + 层数)，削韧 15。黄泉返渡清空标记，群攻 120% 分 10/90，削韧 15，行迹再产生 6 次随机单体 25%。SpareCount 的 OnDestroy 在终结技结算时返还。|
|AbilityList 16–19，ExRank01_Listener|OnAfterBeingAttacked 要求队友和标记，回合开始重置次数。TurnInsertAbility，AvatarInsertAttackSelf。Insert 攻击经 AddRegardAsAttackType 视为 Ultra 伤害，群体 300% 削韧 30，6 次随机单体 80% 不削韧。DamagePerformFinish 后获得 1 点并附标记。文本 4970627269009696231。|
|AbilityList 20|SkillMaze_Acheron_Modifier 在 OnEnterBattle −60 触发。秘技每波获得一层四相断我，200% 全体伤害，内部削韧 60。原生首波攻击无 StanceValue，维护者确认首波同样无视弱点削韧，Profile 将首波场景削韧随攻击统一结算。|

## 维护者裁定与验证

黄泉自己不能触发奇缘追击，浮元可以。灵砂秘技提供 1 残梦。刷新、叠层算有效负面，每行动至多由负面获得 1 点。黄泉终结技期间不能获得残梦。见 [裁定](../decisions.md)。

pnpm exec vitest run tests/acheron.test.ts 覆盖初始、秘技、独立能量、免疫与刷新、四段扩散、追击次数、溢出、转移、终结技付款与选敌、Replay。合成用例不证明录像全局相容。

## Inferred / Unknown

- 按稳定排序解释多目标优先级，最终同分者交给 Runtime。技能主攻与副攻使用同一攻击下的独立直接伤害。技能选择针对当前存活敌人，原生仅剩濒死单位时的后续斩击与客户端选敌尚需复核。
- 为使濒死时仅转移剩余层数，当前在单刀受保护的结算段开始扣标记。上游主伤与群伤之间扣标记，若出现读取中间层数的消费者，需细化濒死目标的状态写入边界。
- 已确认花火幻相随新敌入场施加易伤可触发，幻相叠层不刷新已有的易伤。需继续核实强控期间奇缘补发时序、首领变阶段时回合外重选。上述细节不能据合成测试认定录像通过。

## 分段死亡与弹射补证
Skill31–33 各有 AbilityTargetEntity 与 AllEnemy，至 Skill34 才有 DamagePerformFinish 与 TriggerSkipDeadHandler。GlobalTaskListTemplate.json 3281 的 Bounce_SelectTarget 先检查有无 AliveOnly，若有则只选 HP>0，否则 IncludeLimbo。ExRank01_Insert_Phase02 同样调用这一模板。手动选敌只允许存活者仍属 Inferred。帧 3900、3930、3990、4020、4128 累计分别为 167973、366797、569826、606741、1094816。待死亡斗士须继续被群攻削韧并在返渡击破，雷心弹射只打两名存活者。按段移除与忽略濒死削韧两种假说均不符。
