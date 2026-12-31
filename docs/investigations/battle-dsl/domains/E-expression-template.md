# E 动态值、表达式与任务模板

沿用 [基线](../SOURCES.md)，坐标在 [证据表](../evidence/E.tsv)。以下频次只计 config 组，结构事实 Confirmed，语义逐项另评。用 query.mjs --field 字段名或 --type 类型名核对。

## E-001 定义、读、写应分开记录

DynamicKey 有 45,440 次对象形态和 8,802 次字符串形态。DefineDynamicValue 6,881 次，5,015 次含 ResetValue。SetDynamicValue 20,094 次均带 DynamicKey 和 Value。ByCompareDynamicValue 17,761 次中，17,736 次带 DynamicKey，另有 DynamicValue 字段 25 次。GridFight 示例在同一任务列表中定义 AIFlag，却比较 SkillFlag 并分别写 2 和 1。活动示例又从 ModifierOwnerEntity 取 MaxHP，用字符串键标识。High confidence，键形态和读取来源均需保留。按任务相邻关系推断定义支配下一次读取会混淆两个键。SkillFlag 首次取值 Unknown，观察首次出手和后两次技能选择，配合不同波次开场核查跨波保留。

## E-002 表达式保留结构，运算未知

PostfixExpr 对象、OpCodes 字符串、FixedValues 数组、DynamicHashes 数组各 73,355 次，两个数组全库分别含 10,398 个对象与 88,290 个数。景元样例中比较两侧均有表达式，固定项一侧有值、另一侧为空。E-001 另有直接 FixedValue。IsDynamic 全库 185,445 次中 3 次为字符串，白厄目标条件即一例。字段名不足以划定表达式边界。操作符、精度、求值时间及动态引用绑定 Unknown。保留输入与结果观测，固定队伍只改变景元神君层数，核对跨阈值速度；阈值相符也只支持该机制。

## E-003 实体和上下文是两个维度

ContextScope 的 15,969 处显式值分布为 TargetEntity 12,197、ContextModifier 1,383、ContextCaster 1,187、ContextAbility 510、ContextOwner 460、ContextTaskTemplate 156、AITag 65、CallbackTemporary 6、SummonerEntity 5。Anaxa 模板与 Evanescia 监听均有 Caster 目标，前者声明模板上下文，后者声明回调临时上下文。SetDynamicValue 仅 2,168 次显式给出作用域。High confidence，应分别记录寻址目标、上下文和缺省状态。默认作用域、重入隔离、跨回调可见性 Unknown。最小实验在同一行动连续两次触发，再对照拆成两行动时第二次的计数，排除每回合上限。

## E-004 调用点与定义点的参数形态不同

DynamicValues 共 27,670 处对象。IncludeTaskListTemplate 5,490 次，全部含 Name，另有 DynamicValues 1,371、ParamTarget 648、TemplateParamSequences 151、DynamicStrings 60，允许重叠。FateChess 样例同时传入动态伤害比例、目标与序列。同名 DealSuperBreakDamage_DamagePerformance 候选的定义以 Retarget 开始，DynamicValues.Floats 含两个数字形式的键。High confidence，研究调用链需区分明示实参、模板默认数据与隐式环境。键的对应关系和传值时间 Unknown，不能从数量猜测。比较同一机制不同倍率和命中前后增益变化，观察各目标伤害是否随中间状态改变。

## E-005 引用边界

对本地 config-refs 的 Template| 项仅取 uses 中路径以 /Name 结束的调用，再按 defs 长度分组。1,084 个名称的 4,847 次调用各有唯一候选，80 个名称的 643 次调用各有多个候选。合计与类型实例数一致，未见零候选。RealityShow 的同文件两个 Ability 都定义 StageAbility_RealityShow_09_RefreshServantBonus，GlobalModifiers 下有同名引用。镜头 NormalConfig 下另有 TemplateName，泛索引的未匹配不能直接认作任务缺失。全库按名称唯一绑定的假设 Contradicted。可在同名但参数不同的两个宿主分别触发，比较忆灵增益变化，若两定义等价则不足以判定优先级。

## E-006 黄泉调用与引擎界线

A-006 的调用只有类型与名称。唯一候选 Acheron_AddFlower_Skill 先列出写入 Acheron_FlowerCountBySp_Snapshot 的任务，再按 ByIsContainModifier 分支，末尾列出写入 Acheron_FlowerCountBySp 的任务。两写均有表达式。Hypothesis，处理过程可能需要保存分支前数值；缺少绑定证据，不能从 Snapshot 后缀推断赋值方向。比较单行动内重复施加、跨行动刷新及满层溢出时的资源和目标层数。

六项共同引擎对照为 src/battle/profiles/allies/acheron.ts:36–37、88–92 的来源与目标分层、资源上限和显式状态读取，tests/acheron.test.ts:71–86 已有重复施加、溢出与目标层数断言。src/battle/state.ts:546 和 tests/acheron-wave.test.ts:90 起另涉及状态复制与监听隐私。以上仅支持自研状态边界与可观测结果，未验证上游表达式、模板优先级或 AI 初值。若将来研究局部变量，需在同一决策点复制两支并比较重放，排除临时值泄漏。
