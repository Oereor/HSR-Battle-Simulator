# 待证
Q1 真实站位已由维护者确认并记录 ELA-D012，解决。账户仓库技及其启用配置仍待核验；Q2 参演受益者与离场；Q3 同技能段内取值；Q4 最低保留与返还顺序；Q5 固定笑点消费；Q6 末波与阶段转换。先查正式服，再列录像操作。
Q7 E6.3：污染黑血转换、负债量与治疗转换的精确算式和同阶段切换读数。已确认 MazeBuff 3034003 经 StageAbilityBeforeCharacterBorn 绑定 `ChallengePeakBattle_GluttonyAbility_LV3` 并传 `[0.65,0.3,0.5,1,0.5]`；StageMonsterInvasionParam `[0.6,0.8,1,3,1.44]` 是独立的 Invasion 配置源，具体消费点待研究。LV3 Gluttony Modifier 从 ParamEntity 索引 0–4 接收参数，HP 回调针对普通与 ElationDamage 使用不同转换参数。PostfixExpr 单位和换算仍待解码。影响 Boss/敌方有效生命、污染额外扣血及过量伤害。代码位置 `src/battle/state.ts`、`src/battle/profiles/pam-king.ts`，当前尚无 E6.3 回归测试。
Q8 E6.2 · 核心分流及多目标结果已由维护者确认，见 ELA-D013/D014。群体普攻每个受击目标各承受 2% 最大生命真伤；Runtime 已覆盖一次 `attackEnded` 全部有效目标，笑点每个回调一次。尚待确认特殊行动类别是否触发、一个多段技能跨多个 attack boundary 时 ToMonster 是只生效一次或逐边界消费，以及对应录像留存。见 `mechanics/enemies.md` 和 `tests/unit/pam-labor.test.ts`。
Q9 E7 · 身份冲突已由维护者确认：场地 30150 阿哈就是共享中立阿哈（ELA-D015）。待验证组合调度：一个 `aha` 实体/行动条怎样同时承载自然阿哈时刻和场地 30150 的 cycle 反应技能，确保优先级、exclusive、AG 和笑点只结算一次。见 `mechanics/turbulence.md`。
