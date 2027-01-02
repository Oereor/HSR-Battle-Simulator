# 战斗 Profile DSL v2 正式规格

格式 `dslVersion: 2`，执行语义 `dsl-runtime-2.3`，场景规则 `endgame-node-12` 和 `arbitration-node-6`。完整角色参考 [风堇](../../../../src/battle/profiles/rules/hyacine.json)，独立装备参考 [memory-equipment](../../../../src/battle/profiles/rules/memory-equipment.json)，最小可执行样例见 [合成测试](../../../../tests/unit/dsl-rules.test.ts)。v1 的技能、Modifier 与 Trigger 语法继续由 [原规范](../phase-7.2/SPEC.md) 描述。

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

- `createRuleCharacter(compiled, variant?)` 读取 `character` 入口。多个注册形态共用声明时，传入数值 variant 作为入口首参，返回的 avatarId 必须与之相等。返回值还包含 form、maxSupportedEidolon、openingRules、servant 布尔值和 profiles 入口名。指定 servant 为 true 时必须提供关联模板数据。角色与各代召唤物共享一组定义，实例标识由生成动作和 Runtime 管理。
- 角色元数据 observeTargets 为可选布尔值。任一成员启用时，全队和敌方按锁定的 targets 表解析技能目标。装备行为上的同名开关只启用持有者一侧的解析。关联技能可声明正整数 targetRuleId 指定表行。技能的布尔值 holdWhenObserved 仅在全队观测且命中目标表时让终结技预约等待本技能结算完成。
- 可选布尔值 trackEnergyOverflow 启用角色能量溢出跟踪。entryParts、enter、passive、technique、attack 均为可选入口名，装配前检查引用。passive、attack 接收角色和忆灵，technique 另接收可选目标 ID，enter 的第三参为均衡等级。上述四个常规开场入口均返回 Step 列表。
- profiles 入口依次接收已解析的角色、忆灵、均衡等级，返回 EntityProfile 数组。entryParts 接收开场选择、角色、忆灵、均衡等级，按相位返回 OpeningPart 或无值，未匹配时沿用通用开场流程。技能合法性、目标、支付、计划、技能前后钩子和监听按照领域接口取参。
- 装备入口以光锥编号或套装编号/件数注册。参数为持有者 ID、光锥数据或套装参数数组。输出独立的 EquipmentBehavior，支持 opening。命途和件数过滤在上游装配层进行，静态属性不在装备行为重复注入。
- `identity` 包括语义版本、规范化完整声明及共享库。用 `bind(...args)` 合入实际输入，装配到实体或装备的 inputKey。变更表达式语义时同步更新身份与严格回放测试。

## 2.3 敌方装配与决策

[敌方装配器](../../../../src/battle/dsl/enemy.ts) 的 createRuleEnemy(declaration) 复用 compileRules。共享库为 [common](../../../../src/battle/profiles/rules/enemies/common.json) 加已有欢愉模块的 punchline、pointsFor。入口与模板仍遵循 v2 词法作用域及执行预算。

- profile(entry, ...inputs) 返回单个 EntityProfile，profiles 返回列表，encounter 返回包含 profiles 的装配结果，可同时包含 entities 和 opening。行为入口绑定输入快照，所有从属 profile 带相同声明、入口和实参的 inputKey。run 用于取定义、开场步骤及独立模板结果。
- [目录](../../../../src/battle/profiles/enemy-catalog.ts) 按 MonsterID 声明装配入口、召唤模板顺序、互相印记、在场代理和初始站位要求。bindEnemyWave 解析 occurrence 身份，校验关系，合入命名空间、容量及关联输入。召唤代次、共享 HP、行动跟随和死亡传播使用通用运行时。
- 技能可声明 ai 对象。when(view, actor) 为只读条件。priority 为有限数值，默认 0。先求合法技能，再取满足条件的最高优先级组，同级保留原顺序。没有 ai 的技能默认参与优先级 0。required 为可选布尔值，为真时 when 同时约束合法性，适用于不可手动越过的固定序列。普通推荐保留自然行动的 enemySteering 和 aiOptions。DSL 不接受旧 enemyAi 字段。
- 可选 transition 包含非空 key 和延迟规则 next(view, actor)。在构造本次技能计划时求出有限数值，前置一条针对行动者、set 为真的 counter。预览和合法性查询不写入状态。将走哪条分支由决策时点的视图决定，若依赖实际命中、伤害或召唤结果，应在相应事件中处理。
- 技能 targets、targetSelection 与插入请求 targetPolicy 决定目标。选择与效果分离，随机只经运行时的决策、chance、choose 和逐击随机目标机制发生。详见 [AI 模型](../phase-7.5/AI-MODEL.md)。

下例在第一步选中后将行动者的 cycle 写为 2。其他技能可声明后继和回环，条件与技能计划各自复用命名模板。

```json
{
  "ai": {
    "required": true,
    "when": ["@rule",{"params":["v","actor"],"steps":[
      {"yield":["@===",["@||",["@call","counter","$v","$actor","cycle"],1],1]}
    ]}],
    "transition": {"key":"cycle","next":["@rule",{"params":[],"steps":[{"yield":2}]}]}
  }
}
```

### 2.3 表达式和记录

|名称|语义|
|---|---|
|@indexOf、@isSafeInteger|按严格相等返回首次位置，不存在为 -1。后者检验安全整数|
|formationTargets(entities, team, direction)、isFormationOccupant(unit)|按方向选择阵型内可被选取者，或独立判断占位资格|
|availableEnemySlots(entities, capacity?, releasing?)|按占位计数，先排除可选的待释放 ID 列表。未限制容量时沿用运行时的无上限结果|
|aggroTargets(view, actor, excludeServants?)|优先有效嘲讽，否则按命途及仇恨修正生成带权目标。可排除召唤单位|
|cancelRequest、breakDelay|分别要求 id 和 reason，或 targets 和 reason|
|lockToughness、restoreToughness、depleteToughness|均要求 entity，锁定还要求 locked，耗尽还要求 source|
|selfBreak、exitBreak|均要求 target，自击破还要求 element|

字段存在性由 rule-record 校验，领域约束及状态提交仍由现有运行时执行。对应测试见 [通用敌方契约](../../../../tests/unit/dsl-enemy.test.ts)。

## 模板和作用域

|子句|语义|
|---|---|
|let、value|按当前帧求值，建立局部绑定。普通右值只读已有绑定。单个名称直接绑定 @rule 时，延迟规则体可用 @call 递归调用自身，受同一深度与调用次数限制|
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
|`@**`、`@%`、`@abs`、`@ceil`|幂、按被除数符号取余、绝对值、向上取整|
|@startsWith|将两个参数转为字符串，判断第一项是否以第二项开头|
|@get、@entry、@merge、@text|动态字段读取、单键记录、后项覆盖前项、拼接文本|
|@map、@flatMap、@filter、@find、@some、@includes、@unique|保持集合顺序。回调只能来自编译规则和白名单|
|@slice、@flat、@toReversed|按起点和可选终点截取列表，含起点不含终点，负索引从尾部计。后两项分别展开一层和反转顺序。均返回新列表|
|@toSorted、@findIndex|使用二元比较规则稳定排序并返回新列表，或返回首个满足条件的索引。无匹配为 -1。列表为 null 或无值时两者均返回无值|
|@reduce|依次传入列表、归约规则和初值。规则接收累计值、当前项、索引和原列表。空列表返回初值|
|@currentDamage|读取复合行动进度提供的实时累计伤害。进度缺省时返回无值|
|@spread、@copies、@repeat|列表展开、重复同值、逐项构造。后两种最多 256 项|
|@stat、@plan|在战斗视图上按属性层读取。@plan 只可调用通用 basic 生成的技能计划|

白名单在 [rules.ts](../../../../src/battle/dsl/rules.ts) 的 primitives 定义。包含技能与养成参数、实体和编队查询、目标评分、属性与状态构造、治疗量汇总、能量和通用普攻。禁止执行配置中的代码、动态方法名和未登记函数。

### 2.2 新增的 @call 原语

|领域|接口与语义|
|---|---|
|数据转换|Number(value) 按数值转换。fromPairs(pairs) 接收二元组列表，键遵循动态字段限制，重复键取最后一项|
|在场与阶段|isActive(unit) 排除暂离单位。matchesAliveMask(unit, mask) 只检测生命周期。depletedPhase(unit) 检查独立生命池处于耗尽或待结算状态并且有下一阶段|
|伤害与效果|hasAttackCategory(attack, category) 按行动攻击分类，hasDamageCategory(attack, category) 尊重伤害分类覆盖，两者均检查附加分类。effectProbability(base, hit, resistance, specialResistance?) 计算概率，随机决策交给 chance|
|弱点与击破|hasWeakness(view, target, element) 含植入弱点。isBroken(unit) 查询击破状态。isImmediateBreak(kind) 判断即时击破类型|
|战技点|pointLimitAura(view, holder, name, delta) 返回点数上限及持有者状态。quotePayment(view, actor, cost, key, priority) 返回可支付的 points 效果或无值，执行时重新核算|
|能量|resolveEnergyOwner(view, id) 查找自身或直接召唤者的有效能量条。teamEnergyTargets(view) 按实体顺序返回在场且持有自身能量条的友方 ID，避免共享能量条重复受益|
|贡献与护盾|aggregateContributions(rows) 接收含 id、amount 和可选 aggregation 的候选列表，返回同序的选中标记。effectiveShield(modifiers, holder) 读取有效保护量。isShieldGrant(event) 判断新增或补充护盾的事件|

[合成样例](../../../../tests/unit/dsl-v2-extensions.test.ts) 覆盖列表顺序、字段限制、资源归属、复合行动和注册形态。[领域记录表](../phase-7.4/RECORDS.md) 列出新增结算、行动请求和必填字段。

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
- 「造成的伤害为原伤害的 X%」「提供的护盾量为原护盾量的 X%」等效果各自贡献独立倍率 X / 100。先按不可叠加规则取同组最强项，再将各有效独立倍率连乘。普通同乘区增益仍按加算处理。授盾倍率只作用于本次提供量，既有护盾余量和叠加上限不随之变化。丹恒 E2 强化与昔涟直赠「献予『大地』之诗」共同生效时，龙灵本次授盾量为原值的 2.0 × 1.5 = 3.0 倍。
- hpShield 表示单个实例的当前余量。同实例设置 shieldStackCap 时在余量上累加并封顶。不设置时按原重施规则更新。独立护盾同时承受同一段伤害。effectiveShield 取目标最大余量，shieldAbsorbed 记录实际阻止的伤害，absorbedDamage 仍表示其他缓冲。

## 结算与诊断

`kind` 记录通过 [rule-record.ts](../../../../src/battle/dsl/rule-record.ts) 检查公共结算类型、必需字段和事件名称。复杂值在绑定或实际执行时仍有领域约束。JSON 非数据属性、循环、非法引用、越界调用、错误入口应通过 DslError 或明确的领域诊断定位。构造 @merge 时把必需的静态字段放在同一个记录中。

v1 仍可使用 defineProfile、compileProfile、createEntityProfile、createProfileBehavior。两个编译前端都产生同一 Runtime 的 Step、Effect 与行为接口，允许同一场混装。不得只把旧声明的版本数字改成 2。
