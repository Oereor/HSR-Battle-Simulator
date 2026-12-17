# 待证
Q1 真实站位已由维护者确认并记录 ELA-D012，解决。账户仓库技及其启用配置仍待核验；Q2 参演受益者与离场；Q3 同技能段内取值；Q4 最低保留与返还顺序；Q5 固定笑点消费；Q6 末波与阶段转换。先查正式服，再列录像操作。
Q7 E6.3：污染黑血转换、负债量与治疗转换的精确算式和同阶段切换读数。已确认 MazeBuff 3034003 经 StageAbilityBeforeCharacterBorn 绑定 `ChallengePeakBattle_GluttonyAbility_LV3` 并传 `[0.65,0.3,0.5,1,0.5]`；StageMonsterInvasionParam `[0.6,0.8,1,3,1.44]` 是独立的 Invasion 配置源，具体消费点待研究。LV3 Gluttony Modifier 从 ParamEntity 索引 0–4 接收参数，HP 回调针对普通与 ElationDamage 使用不同转换参数。PostfixExpr 单位和换算仍待解码。影响 Boss/敌方有效生命、污染额外扣血及过量伤害。代码位置 `src/battle/state.ts`、`src/battle/profiles/pam-king.ts`，当前尚无 E6.3 回归测试。
Q8 E6.2 · `MCommon_Pam_ElationControl.OnBeforeSkillUse` 的首个 `ByCurrentSkillType` 未声明类型。成功分支走 ToMonster，失败后仅当 `SkillType=Skill` 才走 ToPlayer。待维护者确认成功分支对应普攻、欢愉技或其他行动类型；分流会改变保姆战斗中资源、附加攻击和状态清理。参见 `mechanics/enemies.md`。
