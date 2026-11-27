# 配置覆盖

## 数据来源与观察范围

仅在本地只读核对 TurnBasedGameData 快照，修订为 `25cf028e97b54a640c674bd8ce0c8a4d65805c8d`，标记为 4.7.0。本地独立审计修订为 `f94da7eecc63deff048f51f92fe8029df119812d`。四份主数据文件均为顶层数组。行数量用于固定此次检查的输入形态。 [历史证据登记](../RUNTIME_SEMANTICS.md)

| 文件 | 行数 | 首行可见的结构信息 | 转换状态 |
| --- | ---: | --- | --- |
| `ExcelOutput/AvatarConfig.json` | 95 | 基础类型和外部资源或配置路径与其他字段同表。 | 结构观察。 |
| `ExcelOutput/AvatarSkillConfig.json` | 7,131 | 行中同时出现等级、费用、参数列表和附加效果引用。 | 结构观察。 |
| `ExcelOutput/AvatarRankConfig.json` | 630 | 行中可见等级、能力引用、参数与触发配置。 | 结构观察。 |
| `ExcelOutput/AvatarSkillTreeConfig.json` | 5,439 | 行中可见锚点、所属定义、等级和能力引用。 | 结构观察。 |

引用解析、等级参数、树节点选择、动态输入和能力作用域需要分别建模。表间字段形态本身只提供静态结构证据。历史调查记录了多处引用链和研究边界。 [Ability 与配置加载](../investigations/phase-0-combat-runtime/combat-ability-reconnaissance.md) · [动态输入研究](../investigations/phase-0-combat-runtime/postfix-expression-dynamic-input-contract.md)

## 实际可运行覆盖

| 原语/输入 | 当前行为 | 验证 |
| --- | --- | --- |
| 受限 JSON 来源 | 文件、修订和 JSON Pointer 随节点传播。严格解析、拒绝重复键、越界路径、非法编码和超限输入。 | 转义、重复键、UTF-8、深度、节点数、字节数、外部符号链接。 |
| 定义符号 | 使用命名空间与词法作用域。支持绝对限定引用、名称遮蔽及循环诊断。 | 两个原创文件、同名定义、缺失引用和循环。 |
| 类型转换 | 按域与精确类型名选择转换器。每个源字段须读取或明确登记处理理由，输出须通过域验证器。 | 原创数值调整、聚合及别名。未知类型、未知字段、遗漏字段、非法输出和转换上限。 |
| 表现分类 | 仅允许该域白名单精确匹配的节点、字段及结构。 | 原创展示节点、附带未知字段或嵌套对象的失败反例。 |
| 参数与表达式 | 原创后缀算术示例支持常量、显式参数、加法和乘法。每个表达式节点携带来源位置。 | 参数绑定、未绑定参数、操作码诊断、栈错误、深度上限。 |
| 跨来源迁移 | 同一注册表处理多个原创文件，执行契约及定位随文件独立保留。 | 等价数据形态的替代来源、跨文件符号引用。 |

原始类型转换框架及原创 Arena 编译器均已实现。选取的额外配置片段已通过迁移探针。规格中的 8002、1001、1002 角色完整转换及交互战斗仍未完成。 [适配器](../../src/adapter.ts) · [契约测试](../../tests/adapter.test.ts) · [未支持语义](unsupported-semantics.md)

## 角色入口的只读结构核对

`node scripts/read-source-shapes.mjs` 通过 AvatarConfig 的 `SkillList` 和 `RankIDList` 连接技能和星魂表，按 AvatarID 连接行迹与晋阶。CharacterConfig 路径来自主表，关联 Ability 文件按文件命名定位。三个 Ability 文件均存在 `AbilityList` 与 `GlobalModifiers`。

| AvatarID | AvatarConfig 指针 | 主表关联技能等级行 | 星魂行 | 行迹行 | 晋阶行 | ConfigCharacter 技能入口数 / 含 EntryAbility 的行 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 8002 | `/86` | 87 | 6 | 50 | 7 | 8 / 7 |
| 1001 | `/0` | 57 | 6 | 50 | 7 | 6 / 6 |
| 1002 | `/1` | 57 | 6 | 50 | 7 | 6 / 6 |

同一脚本在两份额外 Avatar Ability 文件中定位了 37 个共享 `$type` 与字段集合。输出包含两个实际来源路径和 JSON Pointer。静态形状对照支持按类型建立转换器，执行迁移仍需每一字段的语义及对应测试。指定角色完整依赖图、参数绑定和角色执行覆盖均未验收。

## 原创来源执行桥接

`compileBattlePack` 接受原创 Arena 格式中的 Unit、Move、Program、Snippet、Damage、Heal、Call、Use 等有限节点。每个接受字段按域校验，各 Task 和 Program 的原始指针随 IR 保留。Move 可通过 `preparation` 引用同一作用域中的准备 Program。两份带独立修订的原创数据共用转换规则，并经公共引擎实际执行。CLI 支持为原创数据生成带转换记录的战斗 JSON。 [转换器](../../src/battle-adapter.ts) · [桥接测试](../../tests/battle-adapter.test.ts)

两份额外配置的通用目标节点已通过带显式别名绑定的转换和执行探针。缺失别名产生原始字段指针。更多原始类型需要独立证据。 [静态依赖与迁移结果](source-dependency-index.md)

真实 PostfixExpr 的有限候选子集可转为项目表达式。四份额外实际节点执行验证覆盖读取、定值与动态相乘、双动态加法及乘法。运行参数由探针提供。未绑定条目与旧代／未知操作码显式失败。 [来源及诊断](source-dependency-index.md#真实-postfixexpr-片段)

四条额外真实 Modifier Task 节点完成转换和原创探针执行。两条添加任务使用显式目标与定义绑定，两条自移除任务使用当前 Modifier 上下文。三个带额外参数的实例在原始字段报告诊断。 [来源及诊断](source-dependency-index.md#真实-modifier-task-片段)

两处真实调用及其同一份公共任务模板通过链接、转换和原创运行探针。输出保留调用点、定义和任务体三个层级。指定角色候选图到达的动态模板仍产生显式诊断。 [公共模板来源](source-dependency-index.md#公共任务模板)

真实定值与有限 Postfix 表达式可作为模板实参单独转换。两条实参经原创模板执行。共享 14 条调用中的 42 项定值通过结构检查，并核对定义端的显示字段读取位置。原始调用的隐式注入和任务体仍需证据。 [数值实参与读取位置](source-dependency-index.md#模板数值实参及读取位置)

显式属性、目标及写入作用域绑定可迁移有限的 `SetDynamicValueByProperty`。两份额外配置、公共模板片段和一个显式源作用域样本均有原创运行验证。缺少绑定的属性、作用域或选择器报告原始位置。 [属性读取覆盖](source-dependency-index.md#属性读取与变量作用域)

三条真实伤害节点可在明确项目攻击规则及绑定后运行。一条真实攻击者覆盖选择器在原创攻击中验证了归因。指定角色候选图中 93 个按角色计的伤害节点保留逐项首个阻塞字段。 [伤害片段及诊断](source-dependency-index.md#伤害片段与攻击者身份)

显式启用候选除法后，三个额外真实表达式、14 条共享模板表达式和一条局部模板表达式均通过原创算术探针。真实模板的完整攻击及状态写入在覆盖报告中继续诊断。 [候选除法及覆盖变化](source-dependency-index.md#显式启用候选除法)

候选取负和显式变量写入可执行选定的真实片段。`StanceUnit` 探针通过原始声明创建槽位，再在同一项目作用域中读取。显式启用和绑定后，真实实体槽的声明、更新与跨 Callback 加载亦通过原创探针。缺省初始化、未启用的实体作用域及未支持的选择器报告源字段诊断。 [实体槽迁移](source-dependency-index.md#实体实例变量) · [算术及词法写入](source-dependency-index.md#候选取负与变量声明)

34 个根角色 SkillParam 声明已通过同修订、同所有者和显式等级静态连接，425 个连接均为唯一。运行时绑定按独立条件登记。 [参数来源](source-dependency-index.md#skillparam-静态参数来源)

25 个星魂与行迹槽均验证了带显式选择的静态来源绑定。真实源只读报告会列出选择身份与表值指针。 [选点歧义与绑定契约](source-dependency-index.md#显式星魂与行迹选择)

选定 SkillID 与等级可通过精确触发键连接角色声明和调用方指定的 Ability 定义。固定修订中的 201 条所属技能等级行经实测分类为 183 条有执行入口、15 条只有准备能力及 3 条空触发键。 [技能入口来源](source-dependency-index.md#技能等级行到-ability-声明)
