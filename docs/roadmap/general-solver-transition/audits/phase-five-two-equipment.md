# Phase 5.2 · 装备覆盖矩阵

范围取 `equipment.ts` 的 `coneFactories` 和 `setFactories`，展开 `break-equipment.ts`、`elation-equipment.ts` 的合并注册。核对 18 个光锥、20 个动态套装效果，并复用 [历史逐项源码定位](../../../investigations/profile-semantic-audit/audits/gear.tsv) 和 [Phase 5.1 记忆队](../../../investigations/phase-five-one-battle-semantics.md)。表中配置文件相对于锁定的 `TurnBasedGameData@957e082a` 的 `Config/ConfigAbility/Equip`。光锥各叠影档由 `ExcelOutput/EquipmentSkillConfig.json` 按技能 ID 与等级读取。套装由 `ExcelOutput/RelicSetSkillConfig.json` 按 SetID 与件数读取。

命途资格、实际生效者、属性贡献及套装件数由正式装配路径选择。已通过静态数值绑定的套装贡献见 [历史装备清单](equipment-support.tsv) 相应纯静态行，也受 `resolve-properties`、`composition` 和 `data:check` 覆盖。表中「已核」只表示所列行为与配置和覆盖范围相符。写有待证的情况需要对应反例验证。

## 光锥

| ID | 配置证据 | 已核行为与状态 | 回归入口 |
| --- | --- | --- | --- |
| 21015 | `EquipmemtAbility.json:5193` | 命中者按自身来源判定攻陷。首次普通伤害使用旧防御，同次超击破读新减防，失败可逐段重试。时序已有 SCV-003 裁定。 | `break-equipment` |
| 21018 | `EquipmemtAbility.json:5511` | 装备者终结技后同批提前可自然行动的友方。 | `composition` |
| 21021 | `EquipmemtAbility.json:5792` | 自然回合开始从符合能量比例的队友中随机，排除自身及无能量单位，空候选不抽。 | `acheron-equipment` |
| 22000 | `EquipmemtAbility.json:11529` | 一次攻击中有减防目标时回能一次。P2 待证原生行为标志与负防御贡献不一致、以及目标阵亡清理时的资格。 | `acheron-equipment` |
| 24003 | `EquipmemtAbility.json:23557` | 终结技后施加持续伤害增益。目标死亡时按装备者持续伤害来源判定回能。 | `break-equipment` |
| 23025 | `EquipmemtAbility.json:19007` | 即时击破前施加自身溃败来源，保证本次击破可受益，叠影取注册参数。 | `break-equipment` |
| 21044 | `EquipmemtAbility.json:10767` | 对减速或降防目标加暴伤。P2 待证原生标志与负值不一致的通用行为。 | `acheron-equipment` |
| 21046 | `EquipmemtAbility.json:11043` | 入场按同命途非召唤成员计数，独立计算每个装备者。P2 待证换波和同命途成员阵亡后的重算点。 | `composition` |
| 24005 | `Equip31.json:72` | 按装备者实际战技回调向当前友方阵型发放限时增伤。 | `composition`、`cyrene-profile` |
| 23042 | `Equip33.json:104–185,407` | 分开追踪支付方、余额来源与真正触发附伤的忆灵。P1 待证原生逐单位扣血之间能否派发影响下一对象的回调，当前在同一批次核算。异叠影联合命中限制沿用 Q2。 | `memory-cones`、`evernight-profile`、`castorice-profile` |
| 23040 | `Equip32.json:130–162,240–391,520` | 损血方与回合主体可分别为主人或忆灵。已确认上轮修复了每回合一次标记和回合开始重置。额外回合与引擎回合身份的罕见组合仍待证。 | `memory-cones` |
| 21056 | `Equip34.json:730` | 同组覆盖并跟随有效来源，支持新入场目标。P2 待证多个来源中最后覆盖者离场后是否恢复较早来源，异叠影限制沿用。 | `break-equipment` |
| 23046 | `Equip34.json:1688` | 首波按战技点上限触发，装备者施放战技后叠加攻击力并封顶。 | `ally-profiles` |
| 23049 | `Equip36.json:119–164,274,540` | 已确认上轮修复未眠门控与跨代。光锥效果由装备者施加，符合资格的友方忆灵均获独立无视防御。P2 待证特殊离场和叠影冲突。 | `memory-cones`、`cyrene-profile` |
| 21064 | `Equip40.json:279` | 按真实欢愉攻击给敌方挂易伤，只作用于适用伤害类别。 | `elation-equipment` |
| 23053 | `Equip40.json:1856` | 计算战技点上限、支付叠层及团队推流。P2 暂缓战斗中改命途与多装备来源死亡后的刷新。 | `elation-equipment` |
| 23054 | `Equip40.json:2252` | 入场和换波回能，其他成员终结技刷新上上签。分别记录装备者、触发者与增益持有者。 | `elation-equipment` |
| 23057 | `Equip42.json:327` | 自身终结技获得笑点，按实际普攻次数解除限制。 | `elation-equipment` |

## 动态套装

| 套装 / 件数 | 配置证据 | 已核行为与状态 | 回归入口 |
| --- | --- | --- | --- |
| 108/4 | `RelicAbility.json:796` | 对逐个受击者检查量子弱点，保护相应无视防御及伤害边界。 | `ally-profiles` |
| 110/4 | `RelicAbility.json:994` | 装备者施放终结技后只推进本人。 | `acheron-equipment` |
| 118/4 | `RelicAbility.json:2650` | 对友方终结技前触发团队击破增益，按同组效果替换。 | `break-equipment` |
| 119/4 | `RelicAbility.json:3023` | 实时读取击破特攻阈值，区分即时击破和超击破的无视防御档。 | `break-equipment` |
| 121/4 | `RelicAbility.json:3426` | 友方单目标战技或终结技使用者触发限时暴伤增益。P2 待证带额外副目标的施技。 | `acheron-equipment` |
| 124/4 | `Equip30.json:606` | 首波低速门槛，将对应暴率效果给予装备者及其新忆灵。 | `castorice-profile` |
| 125/4 | `Equip33.json:1095` | 主人与召唤物治疗时使用原装备者的甘霖计数与增益生命周期。P2 待证提前驱散后可否在同回合重新触发。 | `ally-profiles` |
| 127/4 | `Equip36.json:1029` | 装备者普攻或战技后，核对活跃阵型、召唤者关系与团队增伤。P2 待证施技后召唤物先离场时的根状态寿命。 | `cyrene-profile`、`evernight-profile` |
| 129/4 | `Equip40.json:815` | 仅计正向笑点，跨档累加无视防御并封顶。 | `elation-equipment` |
| 133/4 | `Equip46.json:493` | 其他友方的单目标施技触发对应欢愉效果，剩余好活条件决定团队暴伤。P2 待证实际副目标参与资格。 | `elation-equipment` |
| 308/2 | `RelicAbility.json:5165` | 首波满足有效速度门槛时提前，换波不重复。 | `composition` |
| 309/2 | `RelicAbility.json:5330` | 逐次命中核对暴率及普攻、战技伤害类别。 | `ally-profiles` |
| 314/2 | `RelicAbility.json:6888` | 首波按非召唤同命途成员决定暴率。 | `acheron-equipment` |
| 316/2 | `RelicAbility.json:7428` | 同次攻击的首个火弱点命中触发击破特攻，攻击结束清理资格。 | `break-equipment` |
| 317/2 | `RelicAbility.json:7548` | 以阵型一号位决定受益者，装备者本人处于一号位时跳过。 | `composition` |
| 319/2 | `Equip31.json:1016` | 实时最大生命门槛改变主人和忆灵的暴伤，重召重新绑定。 | `evernight-profile` |
| 320/2 | `Equip31.json:1529` | 实时有效速度决定治疗量，更新装备者与适用的召唤物。 | `composition` |
| 323/2 | `Equip37.json:753` | 以忆灵身份和父状态维持团队加速，单独清理旧实例。 | `cyrene-profile` |
| 325/2 | `Equip41.json:1146` | 欢愉度跨门槛升档，高档取代低档。 | `elation-equipment` |
| 329/2 | `Equip47.json:482` | 首波达到欢愉度门槛时提前，战中达到门槛不补发。 | `elation-equipment` |

## 支持边界及验证

- 绑定参数和装配入口通过 `resolve-properties`、`composition`、`data:check`。不同叠影同名效果冲突继续保留 [Q2](../maintainer-questions.md) 的显式诊断。目录外动态工厂未注册，匹配条件成立时由装配报出缺口。纯静态属性由同一数据链读取。
- `23042` 最小实机对照是首个队友扣血触发第二个队友的实质 HP 变化，对比第二笔扣血和忆灵附伤数值。`22000` 与 `21044` 用击杀前后或零幅度标志区分原生标签和实际负属性。其余待证组合沿用历史逐项验证入口，保留现有实现，并在复验后再修改规则。
