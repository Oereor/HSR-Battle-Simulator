# 通用能力核销

|需求|处理方式|验收|
|---|---|---|
|双形态与开场|character 入口接收可选注册 ID，校验注册一致性。technique、attack、trackEnergyOverflow 与既有 entryParts 共存|dsl-v2-extensions、opening|
|技能目标|角色 observeTargets 触发全队和敌方目标观测，装备只在资格成立时触发持有方的解析。关联技能用 targetRuleId 指向锁定表，holdWhenObserved 控制观测后的预约窗口|dsl-v2-extensions、phase-six-four|
|战斗记录|就绪、点数上限、关联行动、暂离与返回、追加行动、复合行动、击破与额外韧性等字段校验见 [记录表](RECORDS.md)|dsl-player-records|
|集合与递归|稳定排序使用新列表，补齐反转、切片、展开、查找、归约、键值表、数值和字符串表达式。局部延迟规则允许自递归，沿用深度和调用预算|dsl-v2-extensions|
|跨实体结算|白名单复用能量归属、队伍目标、支付报价、有效盾、伤害类别、击破、阶段及聚合查询。复合行动按需读取已结算伤害|dsl-v2-extensions、elation、phase-seven-four-earth-poem|
|正式注册与身份|角色和装备声明绑定输入，关联单位共享宿主绑定，中立单位绑定参演表|player-dsl-catalog、equipment-catalog、portable-replay|

已有运行时处理追击预占、取消、插入行动、跨波与召唤代际。7.4 开放声明及参数校验，未引入第二套调度器。详见 [正式规格](../phase-7.3/SPEC.md)。
