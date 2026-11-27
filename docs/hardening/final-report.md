# Hardening 交付与未完成验收

本轮完成了可独立验证的通用框架重构。指定三名商业游戏角色及其行为复刻仍有范围障碍。原规格保持完整，整体 Phase A–H 尚未全部通过。 [验收矩阵](acceptance-matrix.md)

## 架构变化

- 以显式指令帧替换运行期间持有的 continuation 闭包。公开运行状态、合法输入、请求优先级、窗口、因果事件和可检查执行帧。
- EntityRegistry、ActionRules、EventJournal、ModifierRuntime、ResourceLedger 和 CombatResolution 分担注册、报价和合法性、事件、状态、账本与伤害的状态所有权。BattleEngine 协调阶段、提交和系统调用。
- Ability 具有参数、进入、完成、取消和明确的任务提交点。技能可指定在支付前执行的准备 Ability。Callback 使用独立作用域，能够读取类型化事件字段。Task、Target、Predicate 和 Expression 可通过扩展处理器组合。
- 原创 Arena 编译器用带来源标记的严格 JSON 加载、限定符号及类型注册，将有限配置转换为可执行 IR。未知字段、未知类型和有损数值报告原位置。

## 验收与延伸

独立扩展测试验证计时和子状态、回调上下文、动态排队、支付及容量、独立行动实体、多源限制、行动者死亡。初审及终审的关键反例在实现后复验。模型测试使用独立的队列、十进制资源与绝对截止时间参考模型；行动距离、随机数及重放另有组合性质测试。 [初审](audit.md) · [终审](final-audit.md) · [独立扩展](../../tests/extension-acceptance.test.ts)

新来源首先登记格式及字段证据，再加入严格类型规则并保留源指针。为转换后的 IR 先做公开接口验收，未知字段及不完整机制继续在配置覆盖登记。完整官方公式、运行时抢占、计时和动态表达式语义仍需单独验证。 [配置覆盖](config-coverage.md) · [未知语义](unsupported-semantics.md)

## 实际运行

- `pnpm typecheck`、`pnpm test`、`pnpm build` 通过。26 个测试文件合计 297 项通过。
- `pnpm battle 41` 产生 171 条事件，盟方在时钟 2 获胜。
- `pnpm battle --pack fixtures/hardening/arena.json 41` 完成三对二原创场景，产生 127 条事件与 30 条转换来源记录。
- 两种 CLI 均各运行两次独立进程，对应 JSON 逐字节一致。原创 Arena 同时验证多个速度产生的浮点同刻残差修复。

后续核对补充真实来源的静态依赖图。19 条技能入口找到单一候选。额外配置的两条通用目标、四条表达式、四条 Modifier Task 和两条共享模板调用经转换器在原创探针中执行。 [静态索引](source-dependency-index.md)
