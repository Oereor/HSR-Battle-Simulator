# F · 通用操作及特化边界

[证据](../evidence/F.tsv) 逐项列出 [4.8.0](../SOURCES.md) 配置的类型计数与样本，统计包含活动与 AI，不代表实际执行次数。结构为 Confirmed，语义单列置信度。B 指 src/battle，T 指 tests/unit。测试坐标表示断言范围，不代表游戏实测。

## F-001 攻击、修正、韧性

进阶黑天鹅 DamageByAttackProperty 指向目标和 AttackProperty，ModifyDamageData 则单列防御比例。活动变身样本 DamageStance 带数值、忽略攻击方加成标志和倒计时开关，怪物 ResetStance 另含空值门控。High confidence，攻击请求、局部数据修正、削韧、恢复应分别观测。不能认为每次削韧都造成一次 HP 伤害。B/runtime.ts:1442–1447,1627 与 B/state.ts:933–950 已分开命中、攻击收尾、恢复与强制耗尽，T/break-recovery-delay.test.ts:56,89 区分自然和显式恢复。Unknown 为额外削韧能否独立触发攻击后被动，比较同一技能在差一次击破与韧性锁定时的攻击后计数及击破来源。

## F-002 治疗、扣血、设置和下限

进阶藿藿按治疗者最大生命引用比例及修正值，进阶镜流以 MaxHP 和 Floor 表达比例扣血。进阶刃 SetHP 同时出现 ClearNegativeHP 与 ShowText，敌方另有 LockHP 阈值。用治疗的负数表达全部扣血缺少依据。High confidence，应保留请求值、实际值、来源与变化原因。B/state.ts:743–755 已区分治疗与扣血，T/battle-runtime.test.ts:151 对共享生命濒死收尾提供边界，未覆盖全部设置操作。Unknown 为直接设置能否触发治疗，比较接近满血时的等量设置与回复，记录治疗旁观者、实际溢出和 HP 变化通知。

## F-003 战技点、能量及计数

进阶花火 ModifyTeamBoostPoint 用 Add；进阶萨姆 ModifySP 用 Set 并指定目标；黄泉 ModifySpecialSP 另含 IgnoreBlock，进阶黑天鹅 SetDynamicValue 则写 ContextCaster。进阶藿藿 SetEnergyBarState 含图标和显示计数，不能据此判定为能量入账。High confidence，团队与个人资源、内部计数和显示需拆分。团队 BoostPoint 对应战技点为 Hypothesis，SP 系列与能量槽的精确映射 Unknown。按同一次增益分别在战技点封顶、个人能量封顶、黄泉残梦封顶时比较队伍余额、可施放性、溢出和事件。B/state.ts:714–740、B/energy.ts:31–60 已区分资源事实、计数和能量归属。B/profiles/allies/acheron.ts:60–83 的目标计数转移仍特化（tests/acheron.test.ts:87–97 核对击杀转移，182–196 指 acheron.ts 的扣层），适合先审计来源、溢出及转移共同条件，保留角色阈值。T/energy.test.ts:86,184 核对归因和不同召唤代际。

## F-004 调整、置位及插入

进阶萨姆 ModifyActionDelay 写 AddNormalizedValue，异宠样本 SetActionDelay 给 Value。进阶刃 TurnInsertAction 指向 PrepareAbilityName 并允许终结技插入；进阶黑天鹅 TurnInsertAbility 带优先级与行动条显示。High confidence，提前或延后、直接置位、发起插入是不同观察项。Unknown 为归一化基准、方向符号与越界截断，不能据行动条可见性确定何时消耗回合。固定两种速度，在行动条半途与临近行动时分别施加同一提前或延后，记录剩余行动值及回合末计数。B/state.ts:884–897 和 B/runtime.ts:1851–1872 分开批量调整与请求资格，T/battle-scheduler.test.ts:207,257,273 明确保护、同边界排序及取消清理。见 [CF](../reviews/CF.md)。

## F-005 技能控制和替换

进阶镜流 SetControlSkillMapping 将控制位关联到 SkillTriggerKey。活动样本 AttachSkillTypeDisable 还含 Types 与提示 ID。自动战斗 UseSkill 样本仅有类型，显式目标并非必填。High confidence，应分别追踪可选技能、控制位、策略发起和目标资格。仅有映射字段不足以证明发生了技能替换或完成了施放。B/eligibility.ts:16–32 和 T/battle-runtime.test.ts:222,248 覆盖重新选目标及提交，无法说明上游替换后旧预约的去留。实验为在普通选技窗口插入导致变身的终结技，记录原技能、控制位、目标候选与最终消耗。

## F-006 创建、关联与清理

GridFight 的 SummonMonster 同时给出召唤数据、站位与朝向，通用忆灵被动则用 ByHasSummonRelation 分别引用召唤者和忆灵。High confidence，创建、关系查询与表现参数可分开；朝向没有足够证据影响本模拟器。活动敌人样本不能外推忆灵的所有权继承。B/state.ts:310–377,954、T/battle-runtime.test.ts:188 和 T/energy.test.ts:184 提供生成、清理和代际证据。Unknown 为同槽重召时旧目标绑定是否延续，比较召唤者死亡、暂离和重召后待处理请求及能量归属。

## F-007 概率、抽值与重选

进阶黑天鹅 Retarget 的嵌套任务内可见 ByRandomChance，活动三月七则把 Min、Max 间的值写入 ContextModifier 下的 PowerCounter。High confidence，候选重定向、条件判定、抽取后持久化有不同结果形态。Retarget 独立出现不能证明消耗随机数。B/runtime.ts:778–812 单候选仅记录，多候选按观测或种子处理。T/acheron-equipment.test.ts:133,145 覆盖过滤与空候选，T/harmony-trailblazer.test.ts:51 覆盖逐段随机弹射。Unknown 为端点及重抽规则。对照单目标与双目标，多次记录每段的受击者及计数极值，只能验证可观察分布，不能据此证明上游随机算法与本地一致。
