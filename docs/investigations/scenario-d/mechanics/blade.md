# 千冶·刃 · 1507，普通形态 E0

4.7.0 @ 957e082a。依据同级 TurnBasedGameData 中的 Config/ConfigAbility/Avatar/Avatar_MortenaxBlade_00_Ability.json（下记 A）、Config/ConfigCharacter/Avatar/Avatar_MortenaxBlade_00_Config.json（下记 C）、ExcelOutput/AvatarSkillConfig.json 与 AvatarSkillTreeConfig.json。原生技能入口按 C.SkillList 零基下标定位，倍率读取锁定配装的技能等级。当前仅支持 E0。

## 施放、攻击、伤害、费用与调度

|事实或推导|证据与行为|
|---|---|
|Observed · 技能身份|C.SkillList[3] 为 Skill21，SkillType=Skill，AllEnemy。技能表 150709 是隐藏战技，SPBase 30。自然施放 150702 走 Skill02。|
|Observed · 插入|A:7771–7994 全局模板 TrytoPlayAutoBP 检查 G_EnergyCount、Super、STAT_CTRL、DisableAction、G_ExSkill21_Allowed、BanBP 与 HP>1。成功发 TurnInsertAction，SkillIndex=3，AutoCast=true，AllDarkTeam，IgnoreBPDec=true，CustomTags=MortenaxBlade_Passive。ActivePredicate 复检结界、充能与生命。|
|Observed · 分类|A:5843–5892 Before/AfterSkillUse 在 Skill21 周围加、移 Skill21RegardAsInsert。A:6693–6724 添加及清理 BPSkill → Insert 的 RegardAsAttackType。A:1495–1742 群攻、弹射均携带 DamageTag_MortenaxBlade_Passive。|
|维护者裁定 · 同窗|普通追击优先于额外回合。千冶·刃额外战技与终结技按入队顺序。按通用队列处理同级额外回合。调度发 extra、standard、insertOnly 的自动技能，技能为 skill，攻击与伤害各自为 followUp，不消耗自然计时。A:5736 的 TurnInsertAbility / AvatarReviveSelf 是致死救援，A:7644 的 AvatarBuffOthers 是正常结界结束，均不提供额外战技排序依据。|
|Derived · 支付|A:1064–1301、1495–1742 两路径均先按生命上限的 10% 扣血，最低为 1，不耗战技点。自动路径随后扣 9 充能，未开始执行的取消请求不扣费。A:7717–7769 OnEnergyPointChange 监听负增量，按 C:447 所指 SkillP01 参数 2 恢复 25 基础能量。维护者确认另有战技 30，两笔均享受回能效率。|
|Derived · 命中|战技群攻一次，倍率 72%，每敌内部削韧 30。Bounce_SelectTarget 再独立选取 4 次，各 24%、削韧 15。每次读取当前有效敌人，整组共享一次攻击收束。普通、强化普攻分别为 30% 单段、60% 分 5 个 20% 段，结束施加嘲讽 1 回合，均恢复战技点 1、基础能量 20。强化终结技 150714 为 350% 火属性群攻，单段，内部削韧 60，回能 5。伤害基准均为当前生命上限。|

## 结界、资源与状态

- Observed。A:1977–2130 Skill03 先给全敌施加煞火缠身，再扣生命上限的 20%（保底 1），施加 Super，执行 ModifySPNew.AddRatio=1。A:5127–5264 用事件 96217 建立速度 70 的倒计时，暴击率 +20%、暴击伤害 +60%。A:4121–4647 与 7638–7665 对应倒计时结束。A:5705–5757、3770–4120 对应致死救援，先移除结界及其子效果，解除负面并按生命上限 50% 治疗。共享一次性 reviveRatio 用于战败提交前恢复。倒计时按维护者转波规则重置。
- Derived。Super.AdditionConfig.SubModifierList 给 AllLightTeamWithAllLightTeamUnselectable.RemoveBattleEvent 附加 Super_ToMember。A:6561–6627 监听 OnAfterAttack，对 AttackTargetList 施加或刷新煞火缠身，给施术者 1 充能。A:5758–5842 PointB2 受敌方攻击时也加 1 并给攻击者施加状态。按攻击收束处理，含本人、本人额外战技。灵砂的浮元通过灵砂为攻击来源。场地事件和附加伤害没有独立充能。煞火缠身在目标上持续 2 回合，防御力降低 30%、易伤 50%（A:6628–6692）。
- 维护者裁定。9 是触发阈值，允许超过，没有证据支持硬上限。结界结束保留充能。A:4928–5042 监听阈值变化，A:7417–7637 覆盖恢复生命、波次等再次检查。按资源、解控、恢复、波次和结界开启复检，活跃队列避免重复预约。保留额外技能执行后下一次已满足的合法请求。
- Derived。PointB1（1507101）使入战与结界结束时能量不足 75% 补至 120。A.AbilityList[14].Modifiers 下 StockSpValue 以 RawDelta 和实际增量计算正溢出，积攒上限 80。仅实际正增量使能量达到上限才净化。ReturnSpValue 在终结技 AfterSkillUse 清空存量，以 FixedAddValue 回填，不重复乘效率。能量、溢出能量和充能均独立投影。
- Derived。PointB2（1507102）在结界中提供仇恨比 +10、减伤 50%、受治疗量 +50%。PointB3（1507103）为我方增伤 50%。有另一名虚无命途角色时，OnBeforeHitAll 为终结技伤害额外增伤 75%，否则给自身额外 75% 通用增伤。A:6725–6959。秘技 A:4648–4895 首波施加群体嘲讽 1 回合，自身减伤 90% 持续 2 回合。

## 证据边界与验证

维护者裁定（acheron-3）。执行时扣除 160，展开结界，SPBase 5 乘回能效率，AfterSkillUse 清空并固定返还储能。独立回能单算。无条件回满解释已否定。

> 历史候选（已否定，acheron-2）。首个终结技 Skill03 的显式回满与技能表 SPBase=5 是否同时计算、AddRatio 是否额外形成受效率影响的储能，原生表不足以确定。维护者同意延后。当前候选仅回满，再按已确认逻辑返还原溢出。无初始溢出、当前 124.4394% 效率下，其他候选为约 6.22、39.10、45.32 储能。最小验证为无初始溢出、禁用其他回能效果，观察使用首大后百炼骨层数。不可据此候选宣称能量观测已通过。

Observed。录像 PTS 27631423 与 27721449（转阶段前后）为 9/9、HP 3638，PTS 27811429 为 0/9、HP 3119。排除在首领耗尽生命后、下一阶段尚未入场时立即扣费。待转阶段时暂停执行，phaseStarted 时重新检查充能、HP、存活目标和结界。清波后由 waveStarted 重新检查，合成测试分别覆盖转阶段仍有其他敌人存活及转波更换全部目标。

Inferred。Skill21 的 PreCheck 类型 IKDAKCBKFAB 未获原生函数说明，以等待同类请求至多一条和执行时资格复检实现。致死救援目前同步执行，未单独证明与其他复活请求同窗的排序。

运行 `pnpm exec vitest run tests/mortenax-blade.test.ts`。13 项合成用例覆盖结界与倒计时、首波秘技、超额充能、再次触发、回能分项、攻击和伤害分类、同窗双序、额外回合与追击、1 HP 取消、救援和 Replay。
