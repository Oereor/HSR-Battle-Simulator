# 战斗 Profile DSL v2 正式规格

格式 `dslVersion: 2`，执行语义 `dsl-runtime-2.1`。完整角色参考 [风堇](../../../../src/battle/profiles/rules/hyacine.json)，独立装备参考 [memory-equipment](../../../../src/battle/profiles/rules/memory-equipment.json)，最小可执行样例见 [合成测试](../../../../tests/unit/dsl-rules.test.ts)。v1 的技能、Modifier 与 Trigger 语法继续由 [原规范](../phase-7.2/SPEC.md) 描述。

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
|reject、args|invalid 报配置错误|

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

## 数值聚合与护盾

维护者于 Phase 7.3.1 裁定，同一不可叠加数值组取实际有效贡献的最大值。不同实例保留自己的计时、触发资格和其他作用。详见 [聚合规格](../phase-7.3.1/AGGREGATION.md) 和 [护盾规格](../phase-7.3.1/SHIELDS.md)。

### 声明位置

属性 changes、resolved、live 以及 v1 的 Modifier.stats 项可附加单个 aggregation。以下两项由同一实例提供，第二项独立生效。

```json
[
  {"stat":"spd","operation":"whiteRatio","amount":-0.15,"aggregation":{"group":"shared-slow","policy":"max","direction":"decrease"}},
  {"stat":"break_dmg","amount":0.2}
]
```

Hit、damageTaken、damageDealt、hit 和 breakDamage 的伤害贡献按字段指定规则。例如仅对易伤取高，另一项降低抗性仍按原公式结算。

```json
{
  "vulnerabilities": ["@call","read",3],
  "resistanceReduction": 0.1,
  "aggregation": {"vulnerabilities":{"group":"shared-vulnerability","policy":"max"}}
}
```

- group 为非空标识符，policy 为 sum 或 max。负数表示的减益可指定 direction 为 decrease，使更负的量优先。缺省按正常数值方向。元数据使用字面量，贡献数值允许在模板内计算。使用 @merge 时把规则与对应字段放在同一记录片段。
- sum 合并同组有效值，max 只计入最强值。未分组项和不同组继续走原乘区组合。同域同组必须使用一致的策略和方向。禁止把叠影、来源位置或遍历次序作为强度。
- 先过滤目标、元素、伤害类别和来源资格。每次命中或击破重新收集当前贡献。防御无视和易伤即使同名也分开比较。不同属性、层和求值阶段分别结算。护盾、伤害缓冲和独占状态各有独立生命周期。
- 适用场景包括原伤、增伤、易伤、减伤、暴击率和暴伤、穿透、抗性、减防、无视防御、击破与超击破加成、欢愉有效笑点增量。具体可用字段以各领域接口为准。显式分组的原伤数组逐项参加同组比较。对乘算的减伤组，sum 先形成一项再与其他组连乘。
- 技能和装备的延迟规则只决定是否提供一个来源的贡献。数值比较由公共层完成。单次群体回能等事件型效果先选择有效贡献再提交实际事件，不能先逐来源发放后回滚。
- hpShield 表示单个实例的当前余量。同实例设置 shieldStackCap 时在余量上累加并封顶。不设置时按原重施规则更新。独立护盾同时承受同一段伤害。effectiveShield 取目标最大余量，shieldAbsorbed 记录实际阻止的伤害，absorbedDamage 仍表示其他缓冲。

## 结算与诊断

`kind` 记录通过 [rule-record.ts](../../../../src/battle/dsl/rule-record.ts) 检查公共结算类型、必需字段和事件名称。复杂值在绑定或实际执行时仍有领域约束。JSON 非数据属性、循环、非法引用、越界调用、错误入口应通过 DslError 或明确的领域诊断定位。构造 @merge 时把必需的静态字段放在同一个记录中。

v1 仍可使用 defineProfile、compileProfile、createEntityProfile、createProfileBehavior。两个编译前端都产生同一 Runtime 的 Step、Effect 与行为接口，允许同一场混装。不得只把旧声明的版本数字改成 2。
