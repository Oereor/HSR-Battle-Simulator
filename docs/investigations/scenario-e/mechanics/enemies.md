# E6.1–2 in-progress
调查两波原生 AI 与技能。
Observed 4.7.0 957e082a，路径 Config/ConfigAI/Monster_XP_Elite02_03_AI.json、Monster_W3_Figure_01_AI_Solo.json。AIFlag 1 起，OneMore 代表第二动。前者 1→2 普攻，2→3 群体随机，3→4 随机，4→5 蓄力，5→6 螺旋，6→7 普攻，7→8 随机，8→5 蓄力。后者 1→2 群挂，第二动 2→2 群挂；首动 2 有 DOT 则 4 号蓄力转 3，否则单挂。3 引爆转 4，4 单挂转 1。
Config/ConfigAbility/Monster/Monster_XP_Elite02_03_Ability.json Deathrattle_LV1/2 + Config/ConfigCharacter/Monster 同名 Config 解析 PassiveSkill01 0/3 HP、1/2 与 4/5 两个延迟、6 笑点、7/8 韧性。MonsterConfig.CustomValues.SummonID1/2 对应 5023011/5023012；InitHP_LV1/2.OnStack 以最大值为分母，AIFlag 7。Derived 从表生成子体，EliteGroup 175 为 Inferred。Skill02 FirstHit 和两个后续模板，ElationControl.OnAfterSkillUse 普攻概率回点。
Monster_W3_Figure_01_Ability.json Skill01/02 等权 Poison 和 Electric；Skill04 双施加；Skill05 TriggerModifierCustomEvent。OnPhase1 风雷伤害。
Observed Monster_W5_Pam_00_AI 两组按阶段执行。Skill08 参数 20 为保姆充能需求。BattleEventAbility_W5_Pam_Summon、SummonMonster、PassiveSkill_PhaseChange_Insert 及 DeathRattle_Insert 需继续追踪，禁止混入 FantasticStory 变体。501212003 死亡给 5 点。帕姆王 02/04/06 各给 3/5/8，03 长效抗菌参数 [0.3,2,0.3,0.1,2,0.45]。未实现第二波。
E6.1 implemented 天人分裂、AI、极乐、螺旋；盛会单体、群体施加风雷、引爆和清除。Inferred 极乐三段独立随机、协攻命中来源、OneMore 调度、快照和过期。当前仅引爆本 Profile 两种 DOT，其他 DOT 待通用回调。新增子体提取与 initialToughness，准备合成验证。E6.2 in-progress。

E6.1 合成 vitest 2/2 通过，首跑 fixture 遗漏 opening 已修。天人双代 2→4→0、笑点 5→15、Replay，双敌连续 90 窗口。E6.2 BattleEventConfig 20033 速度基数 120，20032 中立保姆；PamPart AI 1→2→1。
E6.2 Observed 20033 以 0.55 初始延迟，等级修正后 158.4。20032 队友事件 145.2，Avatar_AvatarChange_W5_PamPart_00_Ability.json OnElationPointChange 仅累加正差，额外回合门槛 20，Skill02 带目标 MaxHP × 0.015 真伤。Pam Skill03_Phase02 按阶段选 p1/4 层、p2/5 减伤，DefenceUp.OnStack 乘层数；Boom p3 为 0.1 生命上限真伤。Skill04 普攻触发 ToMonster，战技 ToPlayer 返战技点。实现候选并合成验证。

## 帕姆王 AI 决策表补充（2026-12-17）

Observed · `Config/ConfigAI/Monster_W5_Pam_00_AI.json` 的两个 `AIStepperDecisionGroupConfig` 以 MonsterPhase 选择阶段，再比较 `AIFlag`。AIFlag 2、4（第一阶段）及 2、4、6（第二阶段）的分支显式查询 Caster 是否持有 `OneMore` Modifier。

Derived · 将 `DefineDynamicValue(AIFlag)` 与 `UseSkill` 配对后可得下表。`OneMore` 分支为当次行动的第二动条件。

|阶段|进入 AIFlag|条件|技能|下个 AIFlag|
|---|---:|---|---|---:|
|一|1|无|Skill01|2|
|一|2|OneMore|Skill01|2|
|一|2|无 OneMore|Skill03|3|
|一|3|无|Skill01|4|
|一|4|OneMore|Skill01|4|
|一|4|无 OneMore|Skill02|3|
|二|1|无|Skill04|2|
|二|2|OneMore|Skill01|2|
|二|2|无 OneMore|Skill02|3|
|二|3|无|Skill02|4|
|二|4|OneMore|Skill02|4|
|二|4|无 OneMore|Skill05|5|
|二|5|无|Skill06|6|
|二|6|OneMore|Skill01|8|
|二|6|无 OneMore|Skill01|7|
|二|7|无|Skill04|8|
|二|8|无|Skill02|3|

Observed · Phase-2 `Skill05_Phase02` 进入蓄力状态，添加 `Monster_W5_Pam_00_MainStory_ActionImmediately`、`Modifier_Monster_W5_Pam_00_Charge` 与 `Monster_W5_Pam_00_Protect_Weakness`；而不是直接造成伤害。`Skill06` 是后续饱和清扫。`Skill04_Phase02` 对 `AllEnemy` 添加 `MCommon_Pam_ElationControl`。Skill08 是两段群攻，分摊比分别为 0.6 和 0.4。正式战斗用 `Config/ConfigAbility/Monster/Monster_W5_Pam_00_Ability.json`，排除 `_IF`、`_MainStory` 变体。

Unknown · 配置里的 OneMore 是 Modifier 生命周期，项目 Runtime 用 `extraActionTurn` 表示执行第二动；二者在中断、击破或控制下的等价边界必须由合成测试验证。Pam 状态 `MCommon_Pam_ElationControl` 对普攻与战技有不同回调，但当前实现未表达其全部持续与触发条件。不得据技能描述外推出每段命中、施加与资源授予的先后顺序。

Observed · `MCommon_Pam_ElationControl.OnBeforeSkillUse` 仅在 `MDF_TriggerMark=0` 时分流。第一个 `ByCurrentSkillType` 成功分支给持有者添加 `MCommon_Pam_ElationControl_ToMonster`，并把 Skill04 的 P3/P4 作为值传入；失败分支再次以 `SkillType=Skill` 判断，成功时添加 `..._ToPlayer` 并传入 P6。两个分支均把 TriggerMark 设为 1。`OnAfterSkillUse` 在标记为 1 时移除主 Modifier。`ToPlayer.OnAfterSkillUse` 调用 `ModifyTeamBoostPoint` 并移除两层状态。`ToMonster.OnAfterAttack` 会对攻击结果目标执行 `Retarget`，调用 `JDOLDFECMPL` 并清理状态；目标端 `..._ToMonster_02.OnStack` 有延迟伤害计算。

Maintainer-confirmed · 2026-12-17 回复确认：普攻走 ToMonster，对普攻攻击目标追加少量真实伤害；战技走 ToPlayer，恢复战技点。这解决核心 Skill04 两条路径的调用类别，不外推到追加攻击、欢愉技或其他特殊类别。

Unknown · 配置没有说明多段普攻的 ToMonster 附伤和笑点是按一次攻击还是每个命中触发；Skill04 有范围及多目标攻击分支，`OnAfterAttack` 的目标集合如何消费还需专项测试或观察。实现按一攻击一次结算并按目标处理前，需以 `OnAfterAttack` 任务链和 Runtime attack boundary 对照，不假设逐 hit。

## ELA-D013 配置复核增量（2026-12-17）

Observed · Skill04 P3/P4 分别传入 ToMonster 的 `Skill04_P3_ToMonsterHpPercentage` 与 `Skill04_P4_ElationPoint`；ToPlayer 分支传入 P6 `Skill04_P6_BPPoint`。ToPlayer 的 `OnAfterSkillUse` 调用 `ModifyTeamBoostPoint(Add)`。ToMonster 的 `OnAfterAttack` 针对 `AttackTargetList` 执行 `Retarget(ByRandom=true)`，随后将 P3/P4 和 boss 标记传给被选中的 `MCommon_Pam_ElationControl_ToMonster_02`；其 OnStack 延迟执行伤害/笑点任务。

Maintainer-confirmed in-game observation · 2026-12-17，维护者确认群体普攻的每个受击目标均受到真伤，数值为各目标生命上限 2%。举例为昔涟强化普攻对合金保姆造成 26186 真伤跳字，与其生命上限 2% 相符。该观察支持 ELA-D014，但未提供录像文件，不视为本轮录像验证。

Cross-reference · 原生 Pam `Retarget` 以 `AttackTargetList` 执行并逐个向 `ParamEntity` 添加附伤 Modifier；当前行动证据与维护者实际观察一致。Audit `05-context-expression/report.md` 仍指出 Retarget 随机和数量缺省语义 Unknown；Robin 案例显式配置 `MaxNumber=1`。本实现按 ELA-D014 对每个本次普攻有效目标结算 2% 真伤。未决范围缩小为特殊行动类别、一次技能内多个 attack boundary 的计触时点及录像留存。
