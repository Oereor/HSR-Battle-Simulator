# DSL v2 玩家侧字面量校验

基线为模拟器 `3e17059e83d02929b19b9d766934ec03b1730bb5`。本次核对角色、装备及其公共辅助函数已经使用的领域记录。下表以该基线的 `src/battle/profiles/` 为相对目录。引用用于说明接口需求，具体机制仍由各实体的上游审计和专项测试裁定。

|领域|本次开放的记录及必填字段|既有调用点|
|---|---|---|
|资源与行动条|`pointLimit(amount)`、`setActionReady(targets)`|queries.ts 98–103、allies/remembrance-trailblazer.ts 47–53|
|嵌套执行|`call(label, steps)`、`chance(label, probability, success)`、`compound(label, members, finish)`|allies/acheron.ts 243、allies/welt.ts 35、elation.ts 75–86|
|击破|`extraToughness(entity, layer)`、`breakDamage(actor, target, element, ratio)`|allies/fugue.ts 95–100、allies/ruan-mei.ts 153–172|
|关联与选取|`associateAction(entity, partner)`、`skillTargeting(actor, selection)`|allies/dan-heng-permansor-terrae.ts 70、126–130|
|暂离与回场|`temporarilyDepart(entity, key)`、`returnToBattle(entity, key)`|allies/phainon.ts 162、209|
|插入请求|`followUp`、`extraAction`，并与已有的 `ability`、`extra` 统一要求 `actor` 和 `label`|allies/archer.ts 51–55、allies/seele.ts 118、allies/sparxie.ts 181|
|状态展示|`inspection.kind` 允许 `other`|allies/acheron.ts 62|

## 校验边界

编译器在遍历字面量时检查已开放的种类与必填字段，字段可绑定表达式。按字段存在性检查，允许显式传入 `partner: null` 解除关联和 `layer: null` 清除额外韧性。未指定 `steps` 或 `skill` 的额外回合仍可由运行时请求玩家输入。全量字段类型、引用后的值与战斗资格需结合运行时和专项测试验证。新增领域操作需明确加入白名单。

`src/battle/types.ts` 179–196、325–384、461–485 定义请求、效果与步骤契约。校验表按联合类型成员映射字段，保留同一成员中多个 `kind` 共用的字段约束。运行时继续负责调度、支付、命中与随机判定。

独立数值候选 `{ id, amount, aggregation }` 与属性贡献共用 `validateAggregation`。可用于 phase-six-four-equipment.ts 16–23 的分组回能。伤害贡献仍按乘区分别校验。此处保留 7.3.1 的 Max 与 Sum 语义。

## 复测

在模拟器根目录运行以下命令。首次合成验证通过 3 个文件共 40 项，其中新文件 17 项。TypeScript 与以下两个文件的 ESLint 检查通过。该结果仅覆盖本次校验扩展及相邻回归。

```sh
node node_modules/vitest/vitest.mjs run --maxWorkers=1 tests/unit/dsl-player-records.test.ts tests/unit/dsl-rules.test.ts tests/unit/damage-aggregation.test.ts
node node_modules/typescript/bin/tsc --noEmit
node node_modules/eslint/bin/eslint.js src/battle/dsl/rule-record.ts tests/unit/dsl-player-records.test.ts
```
