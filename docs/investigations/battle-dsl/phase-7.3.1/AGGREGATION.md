# 数值贡献聚合

基线 `a9071e0`。依据本轮维护者裁定，同类不可叠加贡献同时有效时取实际效果的最大值。强者失效后，仍在生效的弱者可立即参与下一次结算。装备等级、施加顺序、队伍位置均不决定数值胜出者。

## 贡献与实例

|维度|负责位置|语义|
|---|---|---|
|实例身份|Modifier 匹配逻辑|持有者、来源、键和实例 ID 决定本次重施匹配谁|
|重施|Modifier 的 reapply 等声明|刷新、叠层、封顶、替换、独立创建在聚合前完成|
|生命期|实例自己的时钟、移除条件和父子关系|弱实例保留状态、来源、剩余时间、监听器与其他独立贡献|
|适用条件|属性收集或伤害钩子|先按当前事件和目标筛出有效项，失效项不得占用胜出位置|
|数值聚合|单项贡献的 aggregation|同一结算范围中按 group 与 policy 选择本次计入的值|

以下两项可写在同一个 DSL Modifier 的 `stats` 中。速度项未胜出时，攻击力仍增加 7。

```json
[
  { "stat": "spd", "amount": 10, "aggregation": { "group": "shared-speed", "policy": "max" } },
  { "stat": "atk", "amount": 7 }
]
```

## 选择规则

`src/stat/aggregation.ts` 提供 `Aggregation`、`validateAggregation(value, path)` 和 `aggregateContributions(entries)`。调用方传入处于同一结算范围的 `{ id, amount, aggregation? }` 列表，返回与原列表逐项对应的布尔值。函数不排序或改写输入，不删除实例，不跨次缓存胜出者。

- 未分组贡献保留。显式 `sum` 组的所有项均计入。`max` 组仅保留金额最大的一项。不同组互不排斥。组内平手按稳定贡献 ID 的字符串升序取首项。属性帧要求 ID 唯一。
- 默认比较有符号数值。减速以负数编码时可加 `"direction": "decrease"`，从 −10 和 −30 中选 −30，计入时保留负号。按正数表达的无视防御或易伤使用默认方向。方向不改变 `sum` 的加法。
- group 必须是非空标识，policy 为 `sum` 或 `max`。未知字段、无效方向、非有限数值以及同域同组的策略或方向冲突均报错。配置信息复制并冻结，外部改动不会回写历史面板。

## 结算范围和观测

1. 属性按实体、属性键、层和阶段隔离。预结算层分 convertible 与 converted。实时转化的 conversion 和 afterConversion 各自单独聚合，均写入 converted。即使 group 一致也不跨阶段争用。需比较的贡献应在同一阶段生成。
2. 预结算的 whiteRatio 先乘白值再与固定值比较。实时公式在各自阶段读取相同的阶段前快照，全部求值后再选择。下一阶段只观察前一阶段已计入的数值。按原有贡献 ID 排序累加，避免输入顺序改变浮点累加顺序。
3. `StatFrame.explain` 中，分组项保留 `aggregation` 和换算后的 `rawAmount`。胜出项的 `amount` 为计入值。被抑制项的 `amount` 为 0，`suppressed` 为 true，保留原 value、来源、快照或公式读取。普通未分组项沿用原明细结构。读取原始比例的地方必须跳过被抑制项，避免再次计入。
4. 伤害层在每次命中、目标与伤害字段的适用条件确定后调用同一选择函数。显式组内先合并，再交给原乘区公式。例如同组易伤 18%、36% 与独立易伤 10% 共存，合计 46%。护盾还涉及各实例同时消耗，单纯的静态最大值选择不能替代受击结算。

## 验证与交接

`tests/unit/stat-aggregation.test.ts` 覆盖分组与未分组并存、平手与乱序、反向减益、非法声明、白值换算、层与阶段隔离、动态重算、明细冻结。合成 DSL Profile 正反顺序施加两个速度效果，验证弱者仍给独立攻击力、重复叠层封顶、强者到期回落、主动移除后复原。

单 worker 运行下列命令，7 文件 56 项通过。此结果限于属性与列出的 DSL 回归。装备、命中、护盾、Replay 与全量验证由集成记录另列。

```powershell
node node_modules/vitest/vitest.mjs run tests/unit/stat-aggregation.test.ts tests/unit/stat.test.ts tests/unit/stat-mechanics.test.ts tests/unit/stat-seed.test.ts tests/integration/stat-damage.test.ts tests/unit/dsl-modifier.test.ts tests/unit/dsl-validation.test.ts --maxWorkers=1
```
