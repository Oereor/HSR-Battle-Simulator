# Hardening 验收矩阵

编号对应 [规格第 15 节](../spec/ENGINE_HARDENING_SPEC.md#15-最终完成条件)。部分验收只涵盖已实际运行的用例。

| 编号 | 验收对象 | 当前证据或状态 |
| --- | --- | --- |
| 1 | Prototype 独立审计 | 完成。三组只读审计及固定 Git 对象复现。 [审计记录](audit.md) |
| 2 | 三名指定角色的配置依赖 | 部分完成。真实主数据、201 条所属技能等级行的入口或准备查找及候选图已核对。44 条关系缺少作用域内候选，40 条已核实额外位置，34 个 SkillParam 声明的静态表连接已核对，实际加载和运行时注入仍待验证。 [静态索引](source-dependency-index.md) |
| 3 | 重构公共领域模型 | 通用模型已实现并经独立扩展验证。指定角色的完整需求驱动仍未验收。 [架构](../architecture.md) |
| 4 | 调度优先级、窗口和请求生命周期 | 通用契约已测试。 [队列模型](../../tests/hardening-scheduler.test.ts) · [执行回归](../../tests/hardening-execution.test.ts) |
| 5 | Ability 参数、上下文、身份和生命周期 | 通用契约已测试，准备及执行入口各有独立参数和因果轨迹。 [独立扩展](../../tests/extension-acceptance.test.ts) · [准备能力回归](../../tests/hardening-execution.test.ts) |
| 6 | Modifier 所有权、计时、叠加和生命周期 | 通用契约已测试。 [Modifier 模型](../../tests/hardening-modifiers.test.ts) · [跨系统回归](../../tests/hardening-integration.test.ts) |
| 7 | 类型化事件载荷与回调隔离 | 通用契约已测试。 [独立扩展](../../tests/extension-acceptance.test.ts) |
| 8 | Task、Target、Predicate、Expression 通用扩充 | 四种外部处理器通过同一引擎组合验证。 [跨系统回归](../../tests/hardening-integration.test.ts) |
| 9 | 可追踪、有限范围、严格报错的 Dump Adapter | 部分完成。选定公共模板、数值实参和属性读取已在原创配置中执行。显式入口、等级、星魂与行迹来源绑定已验证。隐式注入及完整原始战斗节点转换仍待验证。 [转换覆盖](config-coverage.md) |
| 10 | 指定三名角色的基础技能及天赋运行 | 未完成。 |
| 11 | 指定三名角色的实际交互 | 未完成。 |
| 12 | 指定三人队完整战斗 | 未完成。另有两个原创 CLI 场景实测通过。 |
| 13 | 独立人工配置扩展验收 | 完成。独立代理编写 10 项测试，保留两项失败反例直至修复。 [扩展验收](../../tests/extension-acceptance.test.ts) |
| 14 | 其他真实配置片段迁移性 | 选定片段已验收。目标、表达式、Modifier、共享模板、属性读取和伤害均有真实片段执行探针和源位置诊断。 [静态索引与迁移探针](source-dependency-index.md) |
| 15 | 性质及参考模型测试 | 通用测试通过。覆盖队列、资源、时长、速度变化和重放。 [终审](final-audit.md) · [重放](../../tests/hardening-replay.test.ts) |
| 16 | 最终独立 adversarial review | 已完成通用部分终审。 [独立终审](final-audit.md) |
| 17 | 修复关键缺陷并回归 | 通用反例已复验。 [缺陷记录](findings.md) · [跨系统回归](../../tests/hardening-integration.test.ts) |
| 18 | 类型检查、测试、构建及 CLI | 类型检查、297 项测试、构建和两种 CLI 各两次独立进程重放均通过。 [交付报告](final-report.md) |
| 19 | 未知和未支持配置记录 | 现有调查、静态覆盖和可执行范围分别登记。 [未知语义](unsupported-semantics.md) |
| 20 | 核心引擎无三个角色的硬编码特判 | 已核对 `src` 中的角色 ID 及配置名称引用。角色身份用于只读审计脚本，公共运行时使用定义和实例 ID。 |

整体 Phase A–H 保留未完成状态。真实角色条目保留原始门槛。
