# Hardening 独立终审

审查按模块作者之外的人员分工。调度作者复核状态、资源、战斗与适配器；系统作者复核调度、行动、能力与回调；第三名验收者通过公共接口编写独立扩展配置。基线与实现阶段均保留实际反例。

| 反例 | 修复及复验位置 |
| --- | --- |
| 延迟取消继承已结束的能力守卫，取消任务被跳过并生成重复终态。 | 请求保留需要的变量作用域，剥离能力存活守卫。[跨系统回归](../../tests/hardening-integration.test.ts) |
| 多目标动态费用已可支付但合法动作查询遗漏。 | 统一目标选择、付款者与费用的校验规则。[跨系统回归](../../tests/hardening-integration.test.ts) |
| 非法动态费用绕过结构化诊断；无效请求实参先排队。 | 规则读取由推进路径包装，实参先绑定再接受请求。[跨系统回归](../../tests/hardening-integration.test.ts) |
| 抢占窗口依赖是否注册空监听；策略可改写嵌套请求数据。 | 独立指令帧提供提交后的窗口，策略读取分离副本。[跨系统回归](../../tests/hardening-integration.test.ts) |
| 父状态销毁后，子状态继续限制自定义抢占。 | 先摘除子树和关联护盾，再执行钩子与通知。[跨系统回归](../../tests/hardening-integration.test.ts) |
| 多目标容量修改部分提交，队伍池可经实体别名重复修改。 | 批量容量、变化与交换均按实际池事务提交。[资源模型](../../tests/hardening-resources.test.ts) · [跨系统回归](../../tests/hardening-integration.test.ts) |
| 未知伤害钩子落入乘法；未定义状态可被命中率掩盖。 | 校验钩子操作和参与方，目标效果进入时验证状态引用。[跨系统回归](../../tests/hardening-integration.test.ts) |
| 大额护盾的扣减量超过入射伤害。 | 吸收先校验可表示精度，失真时拒绝提交。[战斗系统契约](../../tests/hardening-combat.test.ts) |
| JSON 数值可静默下溢或舍入。 | 读取时核对十进制表示并报告原指针。[跨系统回归](../../tests/hardening-integration.test.ts) |
| 嵌套条件与模板跳过能力的死亡中断。 | 嵌套任务保留活跃能力守卫，清理使用独立策略。[独立扩展回归](../../tests/extension-acceptance.test.ts) |
| 转换产物和实际运行缺少可核验的连接。 | 两份原创来源使用相同规则转换并执行，事件链接到具体 Task 源指针。[适配器桥接](../../tests/battle-adapter.test.ts) |

指定角色转换及行为支持仍未进入验收。最终审查的结论只适用于当前通用引擎、原创数据及测试集。 [完整矩阵](acceptance-matrix.md)

最后的完整 CLI 试跑另外暴露了重复分数行动时间的残差。公共自然进度系统现在按明确精度阈值处理减法残差，五实体原创 Arena 已加入精确同刻及重放回归。 [距离与重放模型](../../tests/hardening-replay.test.ts)

主代理后续重跑真实来源静态依赖及片段探针，核实文本哈希超出 Number 精度并补一项无损读取回归。保留严格默认和显式绑定诊断。 [来源核验](source-dependency-index.md)

独立复核另外核验了真实 PostfixExpr 的形态和两种 `0A` 的区别，并通过独立生成的 500 条算术程序检查解码。复核指出未知操作码可能被先前未绑定参数掩盖。当前结构诊断优先，保留无绑定的旧式程序回归。 [回归测试](../../tests/postfix-fragment.test.ts)

独立来源复核核对全部 SkillParam 连接，并复现同文件局部声明被当作根作用域的问题。当前绑定器验证规范 Floats 指针，审计脚本单列可见等级区间空档并保留大整数哈希词元。 [绑定测试](../../tests/skill-param-index.test.ts) · [实测来源](source-dependency-index.md#skillparam-静态参数来源)

独立复核重跑显式星魂与行迹绑定，确认 25 个原始槽的修订、归属、选中行和数值指针。审计的缺失哈希集合只与角色根 Floats 比较。 [实测报告](source-dependency-index.md#显式星魂与行迹选择)

独立复现验证准备能力被抢占后恢复一次，以及准备开始或结束回调使行动者失效时只发出一个请求终态。复现指出取消事件缺少已选行动 ID，已修复。公开取消保持仅限队列，所选请求的终态由执行帧结算。 [执行回归](../../tests/hardening-execution.test.ts) · [语义契约](semantic-contracts.md)

独立复核重跑 Modifier 片段迁移并核对实例清理、缺失上下文错误及原始指针。复现同时暴露继承字段、稀疏数组、字典访问器和无效扩展表达式会通过目标绑定验证。现校验自有数据属性、密集数组、表达式结构、循环及类型化事件载荷字段。状态定义缺失也会在目标为空时显式报错。 [Modifier 片段回归](../../tests/modifier-task-fragment.test.ts) · [目标绑定回归](../../tests/target-fragment.test.ts)

独立模板复核确认了源声明漏索引、参数声明校验和调用点归因缺口，并复现模板内取消污染能力清理目标，以及不同绑定产物发生 ID 冲突。已补索引和来源身份，清理使用能力自己的上下文，编译定义 ID 包含已绑定任务体。保留带退出条件的原创模板递归。 [模板回归](../../tests/task-template-fragment.test.ts) · [固定来源探针](../../scripts/probe-template-migration.mjs)

独立复核验证了数值实参的作用域隔离、缺失调用方变量诊断和十进制精度拒绝。Postfix 作用域绑定只读取自有数据属性，并冻结公开作用域清单。固定来源脚本核对读值指针和加载偏移。 [作用域回归](../../tests/template-arguments.test.ts) · [实测证据](source-dependency-index.md#模板数值实参及读取位置)

独立复核验证属性读取的目标基数、源作用域匹配及组件缺失。失败的更新保留已存在的状态变量。属性目标表达式及输出校验只接受声明的绑定数据，继承字段和访问器无法产生有效写入。 [回归](../../tests/property-read-fragment.test.ts) · [固定来源探针](../../scripts/probe-property-migration.mjs)

独立伤害复核确认实际攻击者参与属性和钩子结算，并复现了回调直接伤害和子能力继承外层攻击者、接续攻击带有旧命中目标及目标选择早于攻击者解析。已修复并独立复验，同时在转换时拒绝可确定的负倍率常量。 [攻击回归](../../tests/attack-fragment.test.ts) · [固定来源探针](../../scripts/probe-attack-migration.mjs)

独立除法复核遍历全部 256 种操作字节，确认显式选项只扩大 `0x05` 的范围。复现的继承属性和访问器启用漏洞已在攻击及模板适配器修复。运行回归覆盖除零、上溢和精确操作数顺序。 [除法回归](../../tests/postfix-fragment.test.ts) · [固定来源探针](../../scripts/probe-postfix-division.mjs)

独立复核验证选定取负、旧版字节拒绝、数值写入失败及子能力上下文隔离。属性读取与普通写入对 `TargetEntity` 的不一致已在共享绑定器修复。变量槽追踪创建时的持有者，跨实体请求清理的两个方向均有回归。 [运行回归](../../tests/variable-write-fragment.test.ts) · [固定来源探针](../../scripts/probe-variable-migration.mjs)

实体变量独立复核验证批量写入、回调读取与实例隔离。复现的非法默认容器已在生成时拒绝。无法克隆的 Postfix 目标及失效绑定产生哈希位置和字节偏移诊断。同一哈希的目标每次编译只复制一次，并按每处加载累计展开后的目标节点数。组合结果在返回前还会检查整体表达式深度。未识别字节继续优先诊断。 [运行回归](../../tests/entity-variables.test.ts)
