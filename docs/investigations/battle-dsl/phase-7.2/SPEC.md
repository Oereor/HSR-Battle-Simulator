# DSL v1 执行规格

完整实体与装备请查阅 [DSL v2 执行规格](../phase-7.3/SPEC.md)。本页保留 v1 兼容语法。

[公共类型](../../../../src/battle/dsl/ast.ts) 给出每个字段的类型与可选性。[结构校验](../../../../src/battle/dsl/schema.ts) 是运行时白名单。格式版本 1，解释语义版本 dsl-runtime-1。JSON 仅允许有限数字、布尔、字符串、普通数组和普通对象，具体约束见 [校验](validation.md)。

## 绑定与执行

入口为 Profile.skills 中的唯一技能 ID。Skill 通过 ability 绑定无必需参数的 Ability。abilities 和 templates 是各自独立的命名字典，call 和 template 按字典取定义。定义内的 params 声明数值参数名，调用时 args 完整匹配，在调用者当前快照求值。调用不生成 skillStarted 或行动时钟。

|数据|读取与写入|
|---|---|
|binding|compileProfile 的第二参数，只读数值字典，适合等级、倍率、养成开关|
|param|本次调用按值绑定，调用者局部量不会隐式传入|
|local|let 创建，set 修改。分支和每次循环结束只回写进入块之前已声明的键|
|counter|profile.counters 声明初值。实体上的键按 Profile ID 隔离。首次写入采用初值作为 before，实际增量产生 resourceChanged|
|value|实例 values 初值。写入需活跃实例，触发 modifierChanged。移除时保留只读快照|
|field、points、energy|共享场地资源、团队点数和实体能量，按引擎规则结算|
|eventAmount、actor、target|触发和移除事件上下文。事件缺失 amount 时为零，缺失实体时为空集|

属性 stat 从 BattleView.stat 读取。Expr 支持数字、四则运算、min、max、trunc 和 if。trunc 向零取整。比较符 eq、ne、lt、le、gt、ge 使用数值比较。and 和 or 从左到右短路，空 and 为真，空 or 为假。if 仅执行选中分支。除零或非有限结果使战斗 blocked。

## 选敌与随机性

- self 为执行实体，在 Modifier 内为施加者。holder 和 source 绑定当前实例。selected 取玩家或技能绑定目标，在 choose 成功分支内临时绑定抽样 ID。actor 和 target 取事件字段。
- allies 包含自己，enemies 排除中立。初始集合按视图顺序保留历史身份。living 只看生死，selectable 复用阵型筛选。技能候选和攻击另行强制检查 selectable。summoner 查直接召唤者，associated 查当前行动关联。
- filter.where、sort.by 和 apply.stacks 按当前实体绑定 candidate。稳定排序，take 从头取项。union 首次出现优先，intersection 与 difference 保留左序。比较实体或队伍关系以存在匹配为真。
- 标量读取取首个实体，无目标则为零。stacks 汇总该持有者同定义的所有来源。集合写入遍历去重后的结果。无目标攻击跳过。正式技能无合法候选时不允许启动。
- choose 在执行时采样，空集执行 onEmpty 或跳过。chance 要求概率在闭区间 [0,1]。二者统一使用引擎的 seeded 和 observed 模式。单候选和确定概率保留决定记录，不推进随机流。选择器和资格检查不抽样。

## 任务时点

普通任务按序在 compute 内重新取 BattleView。攻击在该任务绑定目标与倍率，hits 表示同一攻击内重复相同倍率的段数。属性结算、逐击伤害、暴击、削韧、死亡由引擎处理。弹射使用 repeat 和 choose 每次重取候选，各 attack 是独立攻击。

sync、pay、onRemove 与 onExpire 只接受 Immediate，表达式共读进入该批次的快照。同步响应由引擎提交后下一个监听可见。同步任务中同一实例多次写入会被拒绝，依赖前次提交值时改用 steps。steps 在派发时检查条件，在引擎排空事件后按现有栈顺序执行。详细重施、时钟与事件范围见 [Modifier 与 Trigger](modifier.md)。

advance、delay 分别接受非负提前和延后比例。spawn 创建同队、同等级、绑定召唤者的简化实体，显式指定 ID、槽位、HP、速度和已装配 Profile，攻击和防御初值 1。depart 交给引擎处理离场。新实体 ID 和槽位必须合法。

## 行动与恢复

request 的 key 按当前 Profile 隔离。同一行动者同键只允许一条活跃请求，覆盖 queued 至 executing。独立额度用不同 key。cancel 仅撤回未启动请求。eligible 可被多次求值，捕获申请时参数、局部量和事件身份，查询当前实体和状态。实例仍存在时读取最新值，移除后保留申请快照。需要随状态失效时显式检查 has。

原目标取申请时 target 首项。仍合法则优先执行，否则 fallback 为 abort、first 或 random。提供 target 时默认 abort。两者均省略时沿用技能原选敌流程。acrossWave 必填，retain 保留原尝试，cancel 在清波边界撤销。waveEnd 仍受专用窗口约束。重试只在声明事件下发生。pending 为 true 的 Modifier 在最后一波取消请求后按 finalWave 移除。详见 [恢复样本](waves.md)。

## 边界与诊断

静态拒绝循环调用，调用深度最多 32，每次 repeat 最多 256，每个入口共用 10,000 条动态任务预算。事件链继续受引擎总预算保护。编译和运行时 DslError 含 code、path 和消息。运行错误通过现有 blocked 快照与诊断呈现，预算超限附最近解释路径。
