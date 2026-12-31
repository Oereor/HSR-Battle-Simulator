# A 技能、能力与任务

坐标按 [证据索引](../evidence/A.tsv) 编号查找，基线见 [来源](../SOURCES.md)。以下直接观察的结构为 Confirmed，推断另标。计数为 config 组全层级字段出现次数 / 文件数，可能包含非战斗用途和空数组。

## A-001 技能身份与入口

SkillList 1767 / 1746，EntryAbility 8916 / 1650。Excel 表中索引 3708 的 130801 与同 ID 十个等级共享 Skill01。黄泉的角色配置将 Skill01 与选敌、入口 Phase01、镜头参数写在同一条记录。High confidence，技能可用作输入与选目标的边界。反例是同一触发键跨角色及等级复用，因此只按键全局连接会误配。先限定角色与技能 ID、等级、版本，再核对入口名称。脚本 scripts/player-skills.mjs:84 另有别名与按 ID 等分支，需用同名异人和不同等级做连接测试。

## A-002 声明关联与入口

SkillAbilityList 1272 / 1272，AbilityList 9299 / 3560。角色顶层列出字符串引用，技能分组内也为字符串，能力文件顶层却为命名对象。Skill01 分组首项是 Camera，明确入口为第二项 Phase01，故“首项总是入口”是 Contradicted。分组是否仅用于装配为 Unknown。检查其他角色的入口在列表内位置，并对比无分组的入口，不能由数组顺序推导时间线。

## A-003 跨文件行为图

黄泉 Skill01 → EntryAbility Phase01 → OnStart 中分别引用 Camera（另一文件）、Phase02（同文件）。后续同列还含等待动画和模糊效果。High confidence，入口可组合多个行为；TriggerAbility 的同步性、动画等待与结算是否耦合仍为 Unknown。实现侧可对照 src/battle/profiles/allies/acheron.ts:262 起的技能装配。验证时按同一次普攻记录命中、能量和行动结束，不能给每条触发边都分配一次独立行动。

## A-004 生命周期入口

OnStart 12012 / 1502，OnAdd 5493 / 700。活动能力的 OnAdd 可向自身施加 Modifier。共享被动 Avatar_Common_PassiveSkill 由角色顶层引用，其定义含 OnStart 而无 OnAdd，故不能直接按“被动=OnAdd”归类。黄泉 Phase02 同一 OnStart 内同时出现伤害结束与技能结束标记，中间还有条件任务。High confidence，多种入口和收尾值得分别建模，实际回调时点 Unknown。分别观察开战、换波时常驻效果是否重挂以及单技能末击和收尾间的触发次数。对照 tests/acheron.test.ts:42、54 的开场及多段用例，这些用例无法证明完整回调顺序。

## A-005 中止路径可变更战斗状态

OnInsertAbort 217 / 108。黄泉选目标 Ability 的 OnStart 有动态写与按存活敌人区分的成功、失败子列表，OnInsertAbort 另加 InsertCheck 状态。高级萨姆样本中同名钩子位于 TurnInsertAction 任务内，写 Rank02_CD。Confirmed，同名钩子有不同宿主。High confidence，取消请求可能有显式副作用。“条件失败等于中止”缺乏证据，两个路径触发时点及是否互斥 Unknown。对照 acheron.ts:111、126 与 tests/acheron.test.ts:62 的正常触发。建议测试插入请求后敌人全灭或换波、下波再次触发的次数，区分已消费、返还和重新武装。不可从表达式编码推出增减方向。

## A-006 三种跨行为复用

GlobalModifiers 921 / 921，GlobalTemplates 394 / 394，GlobalTargetAlias 163 / 163。黄泉同文件可追三条边，分别是局部 Modifier 的监听条件引用共享状态名、战技 Phase02 多层条件成功分支引用加花模板、被动回调重选时使用目标序列别名。模板内部又有写值、条件列表和写值。High confidence，状态定义、行为序列和目标求值应在证据图中分别表示。Global 不足以说明跨角色共享实例，尤其同名模板在全库有多定义候选。对照 acheron.ts:45–100 目标排序、计数与转移和 tests/acheron.test.ts:71 的单行动多次叠层。最小验证为同场不同来源连续施加同类状态，核对计数及目标转移是否隔离，模板变量继承仍需 E 专题。

## 行为图的使用边界

从输入连接到入口，再分别追踪有宿主的回调、条件和子列表。给每条边保留用途、来源坐标及解析置信度。镜头触发、表现等待、战斗标记可能在同一数组，标签应落到节点及其上下文。以上例证只覆盖局部机制，未证明全部活动和 AI 配置遵循同一执行模型。源码位置均相对模拟器，简称 acheron.ts 指 src/battle/profiles/allies/acheron.ts。
