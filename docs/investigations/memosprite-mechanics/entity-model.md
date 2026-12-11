# 召唤实体与行动身份

配置定位以 TurnBasedGameData 4.7.0 `957e082a26122ad5a9f41d7b7746a363c7fcef25` 为准，既有审计来自 HSR-Battle-Engine-Audit `f94da7eecc63deff048f51f92fe8029df119812d`。文中 `Avatar/<角色>` 和 `Servant/<忆灵>` 指 `Config/ConfigAbility` 下相应的 `*_Ability.json`，表内的 `#/` 后为 JSON Pointer。

## 两条创建路径

| 维度 | 普通行动序列召唤物，神君和账账 | 忆灵，例如衣匠和小伊卡 |
| --- | --- | --- |
| 创建和身份 | **Configured**：`CreateBattleEvent` 的 `EventID` 在 BattleEvent 表域解析。神君 `11203` 用事件能力名单，账账 `11216` 从 `BattleEventData` 联到另一套角色和技能配置。 | **Configured**：`CreateServant` 的 `ServantID` 联到 `AvatarServantConfig.Config` 和 `SkillIDList`，后者再联到 `AvatarServantSkillConfig` 和忆灵自己的 Character/Ability 定义。阿格莱雅恰有同号 `11402` 的两类实例，Event 是另一个倒计时。 |
| 场地与选中 | **Confirmed（维护者范围说明）**：普通召唤物通常只有行动序列身份。账账局部 OnCreate 明写 `AttachEntityUnselectable`。神君、账账的独立 HP 面板在本轮无实测。 | **Observed/External**：小伊卡独立占风堇右侧、可选且有 HP/属性/状态面板。KQM 报告衣匠、迷迷等可进入相邻范围、被治疗和受击。**Configured**：德谬歌有 `StackCustomUnselectable`，死龙在特定受益阵营的选择限制有单独配置。 |
| 属性与攻击执行 | **Configured**：神君创建显式填 `PropertyFromTarget=Caster` 与具名速度入参，事件回调用 `BattleEventCaster` 请求插入；账账用事件标记找事件本体，事件回调选存活敌人。**Unknown**：原生转接后的所有伤害读取层级、固定属性和归属接口。 | **Configured**：衣匠的伤害任务是自身 Ability 里的 `DamageByAttackProperty(AttackType=Servant)`；小伊卡可用累计治疗作伤害基值，其治疗模板又显式读取 `CasterSummoner.MaxHP`。**External**：KQM 区分忆灵技能伤害与联手攻击，后者有两套倍率与面板。需要按技能记录攻击发起者、伤害来源和属性参照。 |
| Buff 和减益 | 账账可以持有内部标记，事件可被特定延迟操作定位。内部状态与普通角色的可选增益目标是两项权限。**Unknown**：各 Event 可接收的跨技能公开 Buff 及其计时。 | **Observed/Configured**：小伊卡拥有六项可见增益，且其自身被动另写 `ImmuneDebuff`；KQM 列有可接收减益和受控的旧版忆灵。各效果需要自己的目标筛选及免疫规则。 |
| 行动及计时 | **Configured**：神君、账账由各自事件回调在 `OnPhase1` 发起行动，账账有独立行动延迟改动。内部回调顺序和所有计时边界仍需实测。 | **Configured/External**：衣匠与迷迷可通常行动；小伊卡在特定条件取得额外回合，技能后另有减自身持续效果的机制；德谬歌平时关闭自然行动但可由技能插入。计时见 [Buff 覆盖](buff-coverage.md) 和 [既有行动序列设计](../../design/action-order.md)。 |
| 资源及击杀 | `PropertyFromTarget` 只直接证明创建时配置了参照对象。两普通召唤样本的受击、击杀与能量结算缺少同版本隔离观察。 | **External**：3.2 的各类普通能量常归忆师，迷迷仍使用独立充能语义。小伊卡、衣匠等存在各自显式回能任务。见 [能量与资源](energy-and-resources.md)。 |
| 总体生命周期 | 神君配置有 `OnListenCharacterDie` 的局部清理标记。账账与其他 Event 的死亡、消失、重召规则需分别核对。 | **Configured**：公共忆灵能力 `Avatar/Avatar_Common_Ability.json#/AbilityList/2/OnStart/0` 安装 `Servant_Common_PassiveModifier`，其 `/_CallbackList/0/CallbackConfig/0` 在 `ParamEntity` 为持有者的召唤者时对持有者 `ForceKill`，请求取消未执行插入并带静默控制参数。首波规则也记录召唤者阵亡时召唤物立即死亡。角色还可有独立的退场计时和余留效果。 |

来源：[召唤实体既有审计](../../../../HSR-Battle-Engine-Audit/07-case-studies/10-summons.md) · [实体和 Ability](../../../../HSR-Battle-Engine-Audit/01-entity-ability/report.md) · [调度审计](../../../../HSR-Battle-Engine-Audit/06-resource-scheduling/report.md) · [德谬歌审计](../../../../HSR-Battle-Engine-Audit/07-case-studies/11-cyrene.md) · [维护者裁定](../../design/runtime-decisions.md#第一波实现裁定) · [KQM 3.2 指南](https://hsr.keqingmains.com/misc/memosprite-mechanics/)。

## 忆灵对照

| 忆灵 | 创建和初始化配置 | 单独的行为控制及用途 |
| --- | --- | --- |
| 小伊卡 `11409` | 风堇战技 `Avatar/Avatar_Hyacine_00_Ability.json#/AbilityList/3/OnStart/0/SuccessTaskList/0`、终结技 `#/AbilityList/6/OnStart/1/SuccessTaskList/0`；两处传累计治疗与天赋叠层参数。 | `Servant/Servant_HyacineServant_00_Ability.json#/GlobalModifiers/MServant_HyacineServant_00_Passive/_CallbackList/5/CallbackConfig` 明写关闭行动、延迟隐藏行动条、锁行动延迟和 `SpeedOverride=0`。实机仍可显示 E2 加速状态。 |
| 衣匠 `11402` | `Avatar/Avatar_Aglaea_00_Ability.json#/AbilityList/3/OnStart/1/SuccessTaskList/0` 与 `#/AbilityList/12/OnStart/1/SuccessTaskList/0`；`#/AbilityList/12/OnStart/9` 另建同号倒计时 Event。 | `Servant/Servant_AglaeaServant_00_Ability.json#/GlobalModifiers/MServant_AglaeaServant_00_AddSpeed/_CallbackList/1/CallbackConfig/5` 写自身 `SpeedDelta`；同文件 `#/AbilityList/0/OnStart/1`、`/2` 分别读 `CasterSummoner.Speed` 和 `Caster.Speed`。参照双方速度、普通继承和加速层数的转接各有独立路径。 |
| 迷迷 `18007` | `Avatar/Avatar_PlayerBoy_30_Ability.json#/GlobalTemplates/0/TaskList/0/SuccessTaskList/1` 用哈希 `-1997937270` 指定动态 ID；主表配置独立忆灵技能。 | `Servant/Servant_PlayerBoyServant_30_Ability.json#/AbilityList/7/OnStart/3` 将特殊进度条显示在 `Caster.GetSummoner` 上，消费和显示位置要分开看。对应局部被动 `OnDynamicValueChange` 读取并响应 `CurEnergy` 键。技能描述确认这是迷迷充能。 |
| 死龙 `11407` | `Avatar/Avatar_Castorice_00_Ability.json#/AbilityList/8/OnStart/3` 的 `CastoriceServant_CurrentHP`、`CastoriceServant_MaxHP` 均读动态哈希 `778854283`；秘技创建的当前 HP 实参另有表达式。 | `Servant/Servant_CastoriceServant_00_Ability.json#/AbilityList/15/Modifiers/MServant_CastoriceServant_Passive/_CallbackList/2/CallbackConfig/2` 重置 `BaseHP`，同列表 `/6` 另设当前 HP。描述把固定上限关联至【新蕊】上限，并有独立三回合或濒零离场规则。 |
| 长夜 `11413` | `Avatar/Avatar_Evernight_00_Ability.json#/GlobalTemplates/7/TaskList/0/SuccessTaskList/0` 传 `Init_Count`、`Init_HP_Ratio`、`Init_Delay` 等动态值并声明 `OnServantCreate`，其中有条件补发暴伤。 | 同文件 `#/GlobalModifiers/MAvatar_Evernight_00_Skill02_Buff_Buff` 的堆叠和动态值变化均可写 `CriticalDamageConvert`；损失 HP 又能以另一套逻辑给双方增加暴伤。面板随战斗变化可来自显式效果。 |
| 德谬歌 `11415` | `Avatar/Avatar_Cyrene_00_Ability.json#/AbilityList/8/OnStart/7` 的创建请求只有固定 ID，主表另有 HP 比例。 | `Servant/Servant_CyreneServant_00_Ability.json#/AbilityList/22/Modifiers/MServant_CyreneServant_00_PassiveSkill01/_CallbackList/1` 配置速度覆盖、关闭行动资格、不可选和行动延迟锁；`/2` 监听昔涟 HP 变化调用 `#/GlobalTemplates/1` 的 `HPSync`。这是显式当前 HP 同步路径，与最大 HP 白字/蓝字规则应分别验证。 |

以上创建和回调声明为 **Configured**。配置能追到 `CreateServant`、主表参数、显式局部任务与标签；本地资料尚未定位 `CreateServant` 的原生属性初始化、`SyncPropertyExceptList` 的消费者或回调发布时序。也无法从 Ability 的别名推定任意玩法的目标集。 [属性继承矩阵](stat-inheritance.md)。

## 对模拟器现有能力的映射

现有实体已有 `summoner`、`natural`、`selectable`、`occupiesAfterDeath` 与站位配置。运行时按当前选中资格和场地占位分别过滤，并在时间轴同步前排除 `natural: false`。小伊卡已有独立实体 ID、召唤代次、HP、阵型、执行请求和死亡清理。首波的流星铁鹰属于另一种实际场地实体，其召唤关联、自然行动与敌方阵型容量可沿用现有能力。 [实体与回合](../../design/battle-runtime.md) · [阵型实现](../../../src/battle/formation.ts) · [属性提交及时间轴](../../../src/battle/state.ts#L230) · [小伊卡创建](../../../src/battle/profiles/allies/hyacine.ts#L62)。

后续先为已验证的属性覆盖、自然行动资格、选择性、站位和召唤关系使用现有接口。若后续新增神君或账账，先用其实际行为验证当前实体结构能否表达一个可调度、不占场地、使用明确伤害参照的对象，再决定新增能力的粒度。父子实体、父子 Modifier 和资源归属是不同关系，生命周期的测试应分别验证。
