# 第一波 · 先锋、斗士和吞神子嗣

上游 4.7.0 957e082a，StageConfig 30127122 第一波，EliteGroup 167，等级 95。按 MonsterConfig.SkillList、MonsterTemplateConfig.AIPath 关联 Config/ConfigAI/Monster_{原生名}_AI.json，技能与参数分别在 Config/ConfigAbility/Monster/Monster_{原生名}_Ability.json 和 Config/ConfigCharacter/Monster/Monster_{原生名}_Config.json，均采用 00 普通变体。

|原生名|模板|HP|速度|内部韧性|
|---|---|---:|---:|---:|
|W4_Claymore_00|4013010|4650781.9626|174.24|480|
|W4_Strongman_00|4012010|671779.61682|132|90|
|W5_Eater_00|5023020|4134028.4112|158.4|540|

## 战甲和先锋

Observed 原生先锋 Ability 3195、4784、5329、6642。MMonster_Heaven_StoneShieldController.OnStack/OnPhase2 赋满战甲，OnAfterBeingAttacked 按一次攻击扣一层。五个数值依次是延后、减伤、零层追加、回能比例、破裂伤害。最后一层按 ModifySPNew.AddMaxSPRatio 加能量，ModifyActionDelay 延后，战甲归零，Pursued / ByMaxHP / ByBaseDamage 结算。先锋与斗士分别 6 和 3 层，减伤均 10%，层数不乘入减伤。第二波蛮神 Monster_W4_Nikadory_00_Ability 805 参数顺序不同，依次含 7 层、延后 10%、破裂 10%、回能 15%、减伤 10%、零层 1%。

维护者裁定先锋裂甲 697617。由独立 fixedDamage 记录，排除额外攻击、附伤和场地扣甲。Observed 源帧 3210 / PTS 4814988 灵砂战技后两名斗士各 201533，合计显示 11822。源帧 3300 / PTS 4949990 浮元两次独立目标各 67177，合计显示 14141。Derived 上述均符合精英组 167 的斗士 HP 乘 30% / 10% 并截断，裂甲排除在聚合之外。两次斗士出现顺序与 BeforeCaster、AfterCaster 一致，默认 10000 AG，首动 75.76 AV。

AIFlag 从 1 开始，Skill01 与 Skill02 从相反方向取存活序列第二位及阵型相邻目标作横扫。1 → 5（召唤）→ 2 → 3。3 若处于 OneMore 且无 M314070，追加一次横扫，保留 3。否则执行蓄力、停用额外行动，下一回合使用 4 后恢复。蓄力期间 OnBeingBreak 清除蓄力并回到 1。召唤走 Ability 2036 两侧生成，场上四人时 2152 仅生成一名；普通变体最多吸收两名，倍率 (12 + 4 × 人数) / 活目标数，后置易伤 1.2 / 活目标数，2 回合。斗士使用 Skill01_Phase02 的物理单体，战甲存在时 40% 基础概率施加震荡，否则自身震荡。MCommon_Unstable、MCommon_Shake 参照 Monster_W2_Valkyrie01_00_Ability.json 265、349，下次受击转强烈震荡并延后。

## 吞神子嗣

Observed AIFlag 1 → 2 → 1，OneMorePerTurn。暴食祭两段 30% / 70% 分摊 10 基础回能，80% 基础概率降防 20%，持续 1 回合。若已经饱腹或没有未吞噬普通角色，改用群兽的飨宴，8 等分火伤分摊 5 点回能。受击整次回能由维护者确认。

吞噬使用 Skill02_Phase02 和 MMonster_W5_Eater_00_Skill02_Ate、Eater（1777、1993）。读取 BaseAttack 取 100% 上限 1000，AttackAddedRatio 实现扣减，DirtyHPRatio 50%，自身攻击加成 50%。MonsterStatusConfig 11861、11882 均为 Other，不可用普通驱散移除。OnAfterBeingAttacked 每次 TeamLight 攻击归还六分之一，并 HealByTargetMaxHP。OnBeingBreak、OnDeathrattle 或六次攻击解除后，以 AttackConvert 给触发者提供初始扣减值的 50%，持续 3 回合。维护者确认同窗我方 TurnInsertAbility 先于返还。普通单体选择按 AvatarPromotionConfig.BaseAggro 及实际增幅加权，嘲讽覆盖。吞噬排除忆灵。

## 验证范围

pnpm exec vitest run tests/acheron-wave.test.ts 覆盖战甲、蛮神参数、单目标仇恨权重、嘲讽、群伤、召唤、吸收、蓄力、回能、吞噬与三种解除。缺员横扫仍需取证。孤立空位按维护者允许的自选解释开放 before / after 两个分支，权重相同，真实分布未知，最后一层战甲在致死前回能。OneMore 表示还有第二动，第 2 回合先横扫再蓄力。吞噬的 HealByTargetMaxHP 引用公共治疗公式，含受疗加成，录像 126.6 秒及 132.95 秒刃为 3162 / 3812。

`endgame-node-6` 复核战甲的攻击后回调。黄泉奇缘星魂的同次攻击命中先锋及斗士，先锋破甲伤害致死并清除随主退场的斗士和其战甲。之后轮到斗士的战甲回调时，读取实时 Modifier，只有仍持有战甲的目标继续处理。锁定上游 `957e082a` 的 `Config/ConfigAbility/Monster/Monster_W4_Claymore_00_Ability.json` 5329–5366 行在 `OnAfterBeingAttacked` 中检查战甲与层数。相同文件的 5382–5408 行继续处理最后一层和回能。以合成群攻复现同次攻击内的退场顺序，并核对退场斗士无额外破甲伤害或回能。[黄泉队伍实验](../../../roadmap/general-solver-transition/acheron-team-optimization.md)
