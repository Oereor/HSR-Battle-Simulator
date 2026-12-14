# 普通回能与忆灵能量归属

## 依据及边界

基线 main 3bd60f18a1dec9ac5e34d68fcb00b7e5f17041da，Schema 2。锁定 TurnBasedGameData 957e082a26，以下配置相对 Config/ConfigAbility。交叉核对 HSR-Battle-Engine-Audit 的 06-resource-scheduling 和 07-case-studies/03-tingyun-huohuo，参见[忆灵能量矩阵](memosprite-mechanics/energy-and-resources.md)。

* 维护者裁定普通击杀每敌 10 基础点，受 ERR 影响。[SCV-007](damage-expansion/scenario-c-video-verification/repair-report.md) 记录大丽花 128/130 的缺口。未定位全局数值的原生实现。虚构叙事 5 点仅作社区例子及参数测试。普通、附伤、击破、超击破、延迟及真实伤害均采用最终死亡的 actor，不从 DoT 列表猜击杀者。换阶段、移除、随主人死亡、敌方自伤及中立场地不发放。失活来源暂不补发。
* 维护者裁定忆灵技、受击、击杀和合资格单体回能归忆师，双受击独立。小伊卡 1140901 的技能基础值 5 与 1140905 召唤收益独立，未发现额外 10 点击杀配置。长夜技能与 1413102 行迹独立。四种忆灵保留自己的实例 ID。死龙和德谬歌的主人无普通容器，专属资源由 Profile 处理。
* Avatar/Avatar_Tingyun_00_Ability.json 的 AbilityList/6/OnStart/7/FailedTaskList/0 指向 AbilityTargetEntity 的 FixedAddValue。Avatar_Huohuo_00_Ability.json 的 AbilityList/6/OnStart/1 使用 AllTeammateOnlyAddSPOnceForServant 和 FixedAddMaxSPRatio。EquipmemtAbility.json 中 Ability21007（同一种心情）指向 AllTeamMember，Ability23019（镜中故我）经 AllTeamMember 给 ModifierOwnerEntity 固定回能。别名的原生展开未证实。依据 [KQM](https://hsr.keqingmains.com/misc/memosprite-mechanics/) 的结果，仅对此类团队效果选择活跃普通持有者，单体合法性由对应效果判断。
* 现有小伊卡面板 119.4% 无法区分倍率读取者。暂按受影响实体有效 sp_rate 计算，可显式指定倍率来源。沿用现有召唤属性种子，未证明动态同步。致死受击缺少可分辨证据，保持零血提前返回。以上是模拟边界。
* 施技、击杀、受击、场地弹射、同谐主击破天赋、大丽花入场及装备额外收益的倍率集中计算。风堇召唤、长夜月行迹、花火、流萤比例和初始补足等已定量效果保留既有语义。终结技扣费和充满沿用 State，流萤监听实际增量。

## 实施及回归

Runtime 在场地监听器后注册一次死亡奖励，回放指纹包含有效监听器及非默认 defeatBaseEnergy。删除 Attack.killEnergy 和 hitEnergyToSummoner。energyGain 区分基础、固定、已解析值并记录 gain，State 裁剪后由 energyChanged.amount 报告实际增量。已满无变化时不发布变化事件。

本地 .video-evidence/energy-3bd60f1 保存 a/b/c 及 na/nb/nc 回放，后缀 h 为轨迹，r 为观测报告。A 用 --steer-enemies --branches 40，B 从本地 v30 候选按 v31 校验输入和终点，C 用 --branches 271 导出联合见证。A、B 的新规则按原选择逐窗口重新提交，C 直接使用原见证。三组新回放分别以 58、277、383 个输入重放，完整历史可重复，输入窗口种类、选项选择、可用终结技列表及行动顺序与基线相同。未改观测及容差。

| 场景 | 轨迹与结果 |
|---|---|
| wave-one-16 → wave-one-17 | AV 82.565 Archer 击杀新增 10 点，能量事件 72 → 73，5 次终结技意图不变。90 匹配，26 仅局部分支匹配，1 项原有差异。小伊卡首次技能总伤 129093.2478，录像 129094，按截断相差 1。无共同见证。 |
| remembrance-31 → remembrance-32 | AV 57.508 长夜第三代击杀给长夜月 10 点，另有技能 10 点。AV 207.550 小伊卡对 sprout:4 的收益移至延迟死亡后，受上限裁剪到账 8.61665835，仍在风堇扣除 140 前。能量事件 98 → 99，19 次终结技意图及 667 次资源事件的时点和增量不变。194 匹配，1 证据不足。 |
| break-3 保持 | 148 次能量变化的 AV、接收者和金额一致，10 次终结技意图一致。旧联合见证直接重放 98 匹配，1 证据不足。功能回放通过。 |

Node 24.21.0、pnpm 11.9.0。pnpm install --frozen-lockfile、pnpm typecheck、pnpm lint、pnpm test、pnpm build 和 pnpm damage 的 basic-damage、additional-damage、bleed 三例均通过。测试从 423 增至 437。Windows 沙箱禁止 junction，完整测试在沙箱外运行。保留原测试超时及比较规则。
