# 引擎能力核销

|需要表达的行为|实现|验证|
|---|---|---|
|敌方及关联事件声明|createRuleEnemy 使用 compileRules 与共享库，绑定 profile、profiles、encounter。输入快照及声明指纹与波次身份合并。原工厂保留为薄装配接口|dsl-enemy、enemy-dsl-catalog、portable-replay|
|关联模板、同类多实例、共享 HP、代理和跟随|enemyCatalog 声明依赖、站位和装配入口。bindEnemyWave 校验所有权、环、空位与伙伴对称性。已有状态层管理生命、行动及退场传播|enemy-registry、hearse、arbitration|
|技能推荐、强制序列、优先级与后继|Skill.ai 与 enemyCandidates，transition 编译成 counter。既有 enemyAi 仅供兼容旧接口，迁移后的声明不得使用|dsl-enemy、enemy-ai-sequences、pam-labor|
|阵型、释放位置、仇恨|开放 formationTargets、isFormationOccupant、availableEnemySlots、aggroTargets。释放 ID 列表转为集合传入现有占位查询|formation、enemy-profiles、enemy-registry|
|选择与参数校验|补 @indexOf 与 @isSafeInteger。敌方属性、技能行、代次、二动、护甲、侵蚀、攻击和命中在共享声明中组合。欢愉点数直接复用 elation 的常量与模板|dsl-enemy、rally、acheron-wave、arbitration-rules|
|韧性、击破及请求失效|增加七类已有 Step 的声明必填字段检查，执行保持统一运行时|dsl-enemy、black-sam、arbitration、hearse|
|随机、阶段、插入和玩家交互|复用种子决策与 Replay、phaseRecovery、spawn、depart、enqueue、关联战斗事件及技能目标观测。独立场地与象限仍由关卡负责|invariants、phase-six-four、Solver 前缀|

执行语义为 dsl-runtime-2.3。新旧规则身份分离，未追加实体专用指令、宿主代码入口或并行调度器。
