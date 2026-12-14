# 普通回能与忆灵能量归属

## 依据及边界

基线 main 3bd60f18a1dec9ac5e34d68fcb00b7e5f17041da，Schema 2。锁定 TurnBasedGameData 957e082a26，以下配置相对 Config/ConfigAbility。交叉核对 HSR-Battle-Engine-Audit 的 06-resource-scheduling 和 07-case-studies/03-tingyun-huohuo，参见[忆灵能量矩阵](memosprite-mechanics/energy-and-resources.md)。

* 维护者裁定普通击杀每敌 10 基础点，受 ERR 影响。[SCV-007](damage-expansion/scenario-c-video-verification/repair-report.md) 记录大丽花 128/130 的缺口。未定位全局数值的原生实现。虚构叙事 5 点仅作社区例子及参数测试。普通、附伤、击破、超击破、延迟及真实伤害均采用最终死亡的 actor，不从 DoT 列表猜击杀者。换阶段、移除、随主人死亡、敌方自伤及中立场地不发放。失活来源暂不补发。
* 维护者裁定忆灵技、受击、击杀和合资格单体回能归忆师，双受击独立。小伊卡 1140901 的技能基础值 5 与 1140905 召唤收益独立，未发现额外 10 点击杀配置。长夜技能与 1413102 行迹独立。四种忆灵保留自己的实例 ID。死龙和德谬歌的主人无普通容器，专属资源由 Profile 处理。
* Avatar/Avatar_Tingyun_00_Ability.json 的 AbilityList/6/OnStart/7/FailedTaskList/0 指向 AbilityTargetEntity 的 FixedAddValue。Avatar_Huohuo_00_Ability.json 的 AbilityList/6/OnStart/1 使用 AllTeammateOnlyAddSPOnceForServant 和 FixedAddMaxSPRatio。EquipmemtAbility.json 中 Ability21007（同一种心情）指向 AllTeamMember，Ability23019（镜中故我）经 AllTeamMember 给 ModifierOwnerEntity 固定回能。别名的原生展开未证实。依据 [KQM](https://hsr.keqingmains.com/misc/memosprite-mechanics/) 的结果，仅对此类团队效果选择活跃普通持有者，单体合法性由对应效果判断。
* 现有小伊卡面板 119.4% 无法区分倍率读取者。暂按受影响实体有效 sp_rate 计算，可显式指定倍率来源。沿用现有召唤属性种子，未证明动态同步。致死受击缺少可分辨证据，保持零血提前返回。以上是模拟边界。
* 施技、击杀、受击、场地弹射、同谐主击破天赋、大丽花入场及装备额外收益的倍率集中计算。风堇召唤、长夜月行迹、花火、流萤比例和初始补足等已定量效果保留既有语义。终结技扣费和充满沿用 State，流萤监听实际增量。
