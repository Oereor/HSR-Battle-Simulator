# 行为分类目录

以宿主和读写对象复核类型，统计标签只负责导航。下表为跨域解释索引。

|问题|样本与定位|语义边界|
|---|---|---|
|输入如何落到行为|[A](domains/A-skill-ability-task.md) SkillList → EntryAbility → AbilityList → OnStart|能力分组与入口分列，OnAdd、OnInsertAbort 依附宿主|
|一个状态能做什么|[B](domains/B-modifier-property.md) AddModifier、BehaviorFlagList、_CallbackList|层数、时钟、来源、属性、伤害上下文、UI 分列|
|何时触发|[C](domains/C-event-timing.md) 85 种 OnListen 中 41 种有普通同后缀名|有配对不证明广播与本地事件的执行顺序|
|对谁求值|[D](domains/D-predicate-target.md) TargetAlias 225,041 次，PredicateTaskList 41,913 次|判断、集合、排序、随机、主体身份各自可影响结果|
|如何重用|[E](domains/E-expression-template.md) SetDynamicValue 20,094 次，PostfixExpr 73,355 处|定义、引用、传参、可见域和求值时点不同|
|改变什么|[F](domains/F-battle-operations.md) 命中、治疗、资源、插入与实体操作|保留因果、请求及实际变化，显示事件分开|
|谁选择下一步|[G](domains/G-ai-entities.md) AI、忆灵、场域、战斗事件|策略、技能行为、实体和关卡规则分层|
|当前如何执行|[H](domains/H-engine-audit.md) 预约、提交、复制和重放|Profile 负责具体机制，通用内核仅按已覆盖契约评级|

[类型表](statistics/types.tsv) 保留全名、实例、文件、首个坐标及脚本初筛。按名称规则依次识别表现候选 19 种 / 13,509 次、混合 78 / 29,493、逻辑 626 / 514,261、待定 707 / 85,377。具体规则在 lib/core.mjs 的 classify。Retarget 在自动标签中为待定，但 D-006 支持将重选作为目标操作研究。VCameraConfigChange 可包含逻辑目标，WaitAnimState 的等待时序不能因演出名就删除。UI 计数可伴随状态写入。故这些数字不代表可安全删去的节点或独立引擎功能数。角色特化须从代码和测试判断，见差距表。
