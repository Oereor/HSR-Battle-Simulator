# Phase 7.2 声明校验与规则身份

`validateProfile(input, bindings?)` 返回 `{ ok, errors }`，首个错误含 Profile ID 和节点路径。`compileProfile` 对同一输入执行相同检查，失败抛出 `DslError`，成功返回独立深冻结的 `{ profile, bindings, inputKey }`。测试位于 `tests/unit/dsl-validation.test.ts`。

## 校验顺序

1. 复制普通 JSON 数据属性。拒绝函数、访问器、隐藏属性、Symbol、非有限数、负零、稀疏数组、循环和类实例。共享子树按出现次数展开，每个根最多 250,000 个节点、128 层父容器。字典禁止使用 Object 原型键和 prototype。
2. `schema.ts` 校验 DSL 版本、字段、节点种类和枚举。同步监听、支付与移除回调只允许 Immediate。循环上限与 Hit 数上限均为 256，次数为整数。动态表达式的值在执行时检查。
3. `validation.ts` 校验技能入口、申请技能、状态、绑定、计数器、局部变量、参数与调用图。分支只向外传播已有局部变量的写入，调用创建独立局部作用域。Ability 和 Template 共用 32 层调用限制，未调用的递归声明也报错。Modifier 实例的变量必须预先声明，移除及到期只读原实例，仍可读取事件。保留 debuff、control、taunt、aggroRatio、effectiveWeaken、basicAsElationForGluttony，防止普通变量误触发旧引擎逻辑。
4. 对按对象键排序、保留数组顺序的 `['dsl-runtime-1', profile, bindings]` 做 JSON 序列化，再交给既有 inputFingerprint。字符串保留所有声明字段，避免 Replay 通用展示字段过滤误删同名动态键。解释规则变化时更新独立语义版本，格式变化时更新 dslVersion。

## 运行期边界

holder 与 source 仅在 Modifier 上下文可用。申请行动时，目标策略只适用于声明 targets 的技能，显式 abort 必须给出 target。first 与 random 允许在未提供原目标时直接从执行时的合法集合选择。

field 为跨定义的共享资源键，事件中的技能 ID 允许来自其他 Profile，spawn 引用的 Profile 由引擎按场景核验。当前验证不执行表达式、不预判候选是否存活、不代替引擎入队与结算时的合法性检查。
