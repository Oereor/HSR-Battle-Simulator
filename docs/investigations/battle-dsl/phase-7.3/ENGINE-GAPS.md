# 能力与实现归属

|需求|实现|验证|
|---|---|---|
|完整角色、开场、关联模板|character 目录适配器读取声明入口，绑定完整 PlayerData、ServantData 和均衡等级。spawn 提交实体种子及归属|opening、四组实体测试|
|实例隔离、快照与重新求值|模板调用帧、局部 let、条件、遍历和闭包。compute、事件与属性求值各取当前视图|dsl-rules、dsl-modifier、hyacine-eidolons|
|条件选敌与技能评分|阵营、编队、邻位、选择资格、稳定评分及集合变换|evernight-profile|
|多段与联合攻击|生成 attack、jointAttack、skillUse 和延迟结算记录。Attack.skillId 提供稳定技能身份|castorice-profile、remembrance-echo|
|特殊资源与治疗|counter、batch、loseHp、heal、syncHp 和战斗事件字段表达名义值、实回及转存|hyacine-eidolons、cyrene-profile|
|持有者联动与动态属性|buff、父子关系、时钟和实时贡献读取 white、convertible、effective。装备 Behavior 带独立 inputKey|memory-equipment、cone-ranks、memory-cones|
|请求窗口与跨波|沿用请求队列、取消、重新选敌、去重与行动边界。步骤和监听由声明构造|dsl-waves、cyrene-profile、remembrance-echo|
|校验与复现|JSON 快照、作用域、引用、表达式、结算类型和必需字段校验。模块、共享库和绑定均影响指纹|dsl-rules、portable-replay、dsl-solver|

本次没有新增独立的攻击引擎或调度器。现有 Runtime 足以承接这些领域操作。尚未提供对任意嵌套返回值的完整静态类型推导。未接入的角色专属赠诗和暂未裁定的优先级见 [不确定项](OPEN-QUESTIONS.md)。
