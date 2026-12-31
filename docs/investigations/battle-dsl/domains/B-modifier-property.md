# B · Modifier、属性与生命周期

采用 [基线](../SOURCES.md) 与 [逐项证据](../evidence/B.tsv)。结构均为 Confirmed，以下语义评级只针对归纳。统计使用 config 索引，字段计数跨全部对象，包括任务参数，不能当作独立状态数。代码与测试均相对模拟器，测试为静态断言审计。

## B-001 状态、监听与被动

MCommon_DOT_Poison 同时声明层上限 5、每次叠层参数 1、动态值、OnCreate / OnPhase1 / OnCustomEvent，阶段回调还读取 Modifier 值。CanBeAddedToServant 和 CanListenServantCallback 是两个不同标记。High confidence：状态有可变数据和被动响应两种职责，实体能否携带与能否接收关联事件值得分别验证。反例 OneMore 没有回调，不能要求每个状态都有监听器。针对同一来源分别给本体和忆灵施加可观测持续伤害，记录独立图标、触发次数和受伤者，区分资格与广播。对照 src/battle/runtime.ts:843–850 和 tests/unit/battle-runtime.test.ts:57–80，现引擎会跳过已移除监听器，新加者可接收嵌套事件，此顺序仅在本项目成立。

## B-002 重施与层数

Stacking 有 6,242 处显式值，含 12 种策略。下表均为 Hypothesis，名称仅用于提出区分实验。

|策略|次数|支持与限定|最小复核|
|---|---:|---|---|
|ReplaceByCaster|3577|毒同时带层数，不能推成每次覆盖为一层|两来源交错施加，查每来源层数与跳伤|
|Replace|2077|FastAction 共声明创建、叠加和销毁，无法推断执行哪一条|重施时观察清除关联效果和层数|
|Multiple|188|进阶希儿样例监听回合末，可能多实例各自响应|回合内连续触发，比较推进次数和到期次数|
|Refresh|71|活动复活标记仍声明 OnStack，不能推成只延时|持续期中途重施，比较次数、剩余时长与附带效果|

余下为 ReplaceByCasterAbility 211、EntityUnique 60、Merge 20、RetainGlobalLatest 11、ReplaceByCasterOrUnStack 10、RetainGlobalLatestUnique 9、Prolong 5、ReplaceButKeepLifeTime 3。变体名不能直接映射至施加者或唯一性键。src/battle/types.ts:107–125 支持持有者内 replace 分组，state.ts:796–873 以记录身份区分新增和改变。tests/acheron.test.ts:51,91–96 的残梦相关标记层数属于特定机制证据，不足以推广四种重施策略。

## B-003 有效期需要时钟和施加参数

LifeTime 4,874 处（整数或其他数值 1,797、对象 3,077），MaxLayer 1,881 处（数值 344、对象 1,537）。LifeStepMoment 有 ModifierPhase1End 368、Unknow 18、RoundEnd 12、ActionPhaseEnd 4、TurnEnd 1。保留上游 Unknow 拼写。OneMore 配置一次寿命及立即步进标记；毒定义给阶段，活动施加点另给寿命及立即步进参数。High confidence：时点、持续量、初次扣减应独立描述。Unknown：缺省值、覆盖顺序及插入行动是否扣减。同名附近的 OneMorePerTurn 监听多个时机，监听事件不能替代寿命时钟。对照 src/battle/state.ts:609–631 与 tests/unit/battle-runtime.test.ts:201–217，比较同一轮内行动前后施加再插入额外行动的剩余回合。

## B-004 目标与来源

33,804 个 AddModifier 中 1,665 个显式提供 InheritCaster，含 TargetSelf 1,454、CasterSelf 211。白露 PointB1 的回调将 ParamEntity 与 TargetSelf 放在不同字段。High confidence：目标选择、监听宿主、施加来源应分开追踪。Unknown：TargetSelf 在嵌套回调中的具体绑定及省略时的规则。不能把 Sub 命名当成父子清理契约。观察 A 使 B 持有状态、B 再作用于 C 时，分别移除 A、B 的状态并比较 C 的剩余效果及来源归属。src/battle/types.ts:114–125 区分 holder、source、parent，state.ts:135 记录移除主体和目标；tests/unit/battle-runtime.test.ts:156–185 覆盖代理失活，不证明来源继承。

## B-005 属性、变量与伤害上下文

StackProperty 5,544 处，SetDynamicValueByProperty 2,931 处，ModifyDamageData 1,624 处。禁锢 OnStack 写速度加成，读取属性到动态键，另有延后和表现任务。毒在 OnPhase1 读取 Layer 到变量，随后列表中有伤害任务。知更鸟领域在 OnBeforeHitAll 条件分支内提供固定暴击率及暴伤。High confidence：属性贡献、局部变量、结算参数是三类不同的数据流。Hypothesis：后者只作用于满足条件的本次结算。反证边界是配置未给出恢复点，无法排除整次攻击或多段共享。固定面板连续观察符合条件与不符合条件的两段命中，并在状态移除前后核对速度及行动条。对照 src/battle/state.ts:125–126 的 resolved/live 和 runtime.ts:1461 的目标级暴击限制；tests/unit/damage-presentation.test.ts:103 的逐命中记录仅证明观察粒度。

## B-006 UI 的切分粒度

三月七计数状态的 UIPosition 与 ModifierUIPriority 可列为表现候选（High confidence），但同一对象还保留零计数标记和动态值。知更鸟领域同时声明 UIConfig 和伤害修改。将出现 UIConfig 的整个状态视为纯 UI 与上述结构冲突（Contradicted）。是否有完整状态仅服务显示仍 Unknown，必须先排除外部查询、计数和监听依赖。对照 tests/unit/damage-presentation.test.ts:120 与 tests/unit/battle-runtime.test.ts:428–434，分别验证展示注释不改变结算、疑似展示名的数值仍保留。下一步可比较计数为零时图标消失与下一次消耗条件是否同步。
