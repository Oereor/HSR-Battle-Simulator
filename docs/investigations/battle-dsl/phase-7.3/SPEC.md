# 战斗 Profile DSL v2 正式规格

格式 `dslVersion: 2`，执行语义 `dsl-runtime-2`。完整角色参考 [风堇](../../../../src/battle/profiles/rules/hyacine.json)，独立装备参考 [memory-equipment](../../../../src/battle/profiles/rules/memory-equipment.json)，最小可执行样例见 [合成测试](../../../../tests/unit/dsl-rules.test.ts)。v1 的技能、Modifier 与 Trigger 语法继续由 [原规范](../phase-7.2/SPEC.md) 描述。

## 模块与装配

`compileRules(input, library?)` 接受纯 JSON 对象。先制作不可变快照，再校验名字、记录和引用，预编译表达式。库先于主模块解析。原语、库常量、库模板和主模块全局名称不可重名。入口仅可引用本模块命名模板。允许局部遮蔽。

```json
{
  "dslVersion": 2,
  "id": "charge",
  "constants": {"rate": 2},
  "templates": {
    "restore": {
      "params": ["target", "count"],
      "steps": [
        {"when": ["@<=", "$count", 0], "then": [{"yield": []}]},
        {"yield": [{"kind": "energy", "entity": "$target", "amount": ["@*", "$count", "$rate"]}]}
      ]
    }
  },
  "entries": {"after": "restore"}
}
```

`run('after', 'unit', 3)` 构造一条回复 6 能量的 Effect。执行器负责提交。模板的参数按位置绑定，缺省值由 `{"bind":"level","fallback":1}` 表达。对象参数可写为 `{"actor":"source"}`，数组位置可写为 `{"0":"speed"}`。常量优先解析标量再解析组合表，同组按规范化键顺序。常量必须求值为无损 JSON。

- `createRuleCharacter(compiled)` 读取 `character` 入口。返回值包含 avatarId、form、maxSupportedEidolon、openingRules、servant 布尔值和 profiles 入口名。entryParts、enter、passive 为可选入口名。指定 servant 时必须提供关联模板数据。角色与各代召唤物共享一组定义，实例标识由生成动作和 Runtime 管理。
- profiles 入口依次接收已解析的角色、忆灵、均衡等级，返回 EntityProfile 数组。entryParts 接收开场选择、角色、忆灵、均衡等级，按相位返回 OpeningPart 或无值，未匹配时沿用通用开场流程。技能合法性、目标、支付、计划、技能前后钩子和监听按照领域接口取参。
- 装备入口以光锥编号或套装编号/件数注册。参数为持有者 ID、光锥数据或套装参数数组。输出独立的 EquipmentBehavior，支持 opening。命途和件数过滤在上游装配层进行，静态属性不在装备行为重复注入。
- `identity` 包括语义版本、规范化完整声明及共享库。用 `bind(...args)` 合入实际输入，装配到实体或装备的 inputKey。变更表达式语义时同步更新身份与严格回放测试。

## 模板和作用域

|子句|语义|
|---|---|
|let、value|按当前帧求值，建立局部绑定。右侧可读外层同名值|
|when、then、else|只运行选中分支，分支局部变量不外泄|
|each、as、steps|按输入顺序遍历，迭代帧独立，最多 256 项|
|append、items|只向本次模板内 let 建立的局部列表追加。使用新数组，禁止修改跨调用捕获和外部输入|
|yield|返回值并结束当前模板，含条件或遍历中的提前返回。未返回时无值|
|reject、args|invalid 报配置错误，equipment 抛出既有异叠影诊断|

`["@rule", {"params":[...],"steps":[...]}]` 是延迟求值规则。捕获声明位置的词法环境，在实际回调时创建独立帧。若需召唤前快照，先绑定数值或实体 ID。若需逐击重算，在 hit、run、evaluate 等规则内部读取当前视图。每次同步调用链深度最多 32、模板调用最多 10000 次。跨行动额度和可变状态由 counters、Modifier.values、持有者时钟及请求维护。

## 表达式

字符串以 `$` 开头时按点路径读自己的数据字段，不走原型链。其余字符串、有限数值、布尔值与 null 是常量。列表和对象递归求值，以 `@` 开头的列表首项表示运算符。

|运算|求值|
|---|---|
|@call|首参数为已声明的模板名、局部规则名或白名单原语名。其余参数从左至右求值|
|@if、@&&、@\|\|、@??|短路求值。@missing 表示无值|
|@===、@!==、@<、@<=、@>、@>=、@not|严格相等、关系比较和取反|
|@+、@-、@*、@/、@negate、@min、@max、@floor、@isFinite|数值运算和边界条件|
|@get、@entry、@merge、@text|动态字段读取、单键记录、后项覆盖前项、拼接文本|
|@map、@flatMap、@filter、@find、@some、@includes、@unique|保持集合顺序。回调只能来自编译规则和白名单|
|@spread、@copies、@repeat|列表展开、重复同值、逐项构造。后两种最多 256 项|
|@stat、@plan|在战斗视图上按属性层读取。@plan 只可调用通用 basic 生成的技能计划|

白名单在 [rules.ts](../../../../src/battle/dsl/rules.ts) 的 primitives 定义。包含技能与养成参数、实体和编队查询、目标评分、属性与状态构造、治疗量汇总、能量和通用普攻。禁止执行配置中的代码、动态方法名和未登记函数。

## 结算与诊断

`kind` 记录通过 [rule-record.ts](../../../../src/battle/dsl/rule-record.ts) 检查公共结算类型、必需字段和事件名称。复杂值在绑定或实际执行时仍有领域约束。JSON 非数据属性、循环、非法引用、越界调用、错误入口应通过 DslError 或明确的领域诊断定位。构造 @merge 时把必需的静态字段放在同一个记录中。

v1 仍可使用 defineProfile、compileProfile、createEntityProfile、createProfileBehavior。两个编译前端都产生同一 Runtime 的 Step、Effect 与行为接口，允许同一场混装。不得只把旧声明的版本数字改成 2。
