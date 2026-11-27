# 真实配置静态依赖索引

TurnBasedGameData 使用本地 4.7.0 修订 `25cf028e97b54a640c674bd8ce0c8a4d65805c8d`。索引读取角色、技能、星魂、行迹、晋阶和共享定义。输出包括文件、JSON Pointer、字段结构、根节点、定义归属和静态候选边。字段值和任务体留在原始来源。

```sh
pnpm build
node scripts/trace-source-references.mjs
node scripts/trace-source-references.mjs ../TurnBasedGameData 8002,1001,1002 ../HSR-Battle-Engine-Audit
node scripts/probe-target-migration.mjs
node scripts/probe-postfix-migration.mjs
node scripts/probe-postfix-division.mjs
node scripts/probe-variable-migration.mjs
node scripts/probe-modifier-migration.mjs
node scripts/probe-property-migration.mjs
node scripts/probe-attack-migration.mjs
node scripts/probe-template-migration.mjs
node scripts/probe-template-arguments.mjs
node scripts/check-source-coverage.mjs
node scripts/audit-skill-parameters.mjs
node scripts/audit-skill-entries.mjs
```

可给脚本传入 TurnBasedGameData 根路径。依赖索引还接受逗号分隔的 AvatarID 和可选审计索引根路径。以上命令从已提交的 Git 对象读取数据，来源修订与实际读取内容一致。

## 核对结果

| AvatarID | 已定位的显式 EntryAbility | 到达的本地声明 / 已索引本地声明 | 带指针结构节点 | 单一静态候选边 | 当前范围无候选边 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 8002 | 7 / 7 | 23 / 24 | 1,068 | 75 | 13 |
| 1001 | 6 / 6 | 19 / 22 | 1,249 | 84 | 18 |
| 1002 | 6 / 6 | 29 / 31 | 1,160 | 94 | 13 |

无候选项按当前关系字段分为 14 条技能成员、14 条 `AbilityName` 和 16 条 `ModifierName`。报告逐条输出原位置。当前三份索引未出现同一匹配层有多个候选的情况。索引也能报告歧义与动态或空引用。

查找层依次为最近声明作用域、同文件顶层、公共 Avatar Ability 文件，以及共享 Modifier 和 TaskList Template 目录。单一候选边会进入下一轮遍历。候选层及关系是静态研究规则，文件名和符号命中只支持定位。运行时加载、别名语义、参数绑定、上下文注入和完整作用域仍须单独验证。 [覆盖记录](config-coverage.md)

## 历史索引回查

可选历史索引固定为审计仓库修订 `f94da7eecc63deff048f51f92fe8029df119812d`。对当前作用域无候选的 44 条边，40 条在历史索引中各有一处额外定义位置，并在当前 dump 的同一 JSON Pointer 核实存在。历史位置作为独立线索保留，当前索引的遍历边与计数保持原口径。

其余四条按来源去重为两个位置。三个角色均引用公共配置的 `/GlobalModifiers/MAvatar_Common_Departed/_CallbackList/5/CallbackConfig/0/SuccessTaskList/2/ModifierName`，字面为 `ParamModifier`，实际绑定尚未恢复。1001 另在 `/AbilityList/6/OnStart/22/ModifierName` 引用一个缺少静态定义的标识。历史索引也将这两处列为 unresolved。 [历史未解析清单](https://github.com/Oereor/HSR-Battle-Engine-Audit/blob/f94da7eecc63deff048f51f92fe8029df119812d/03-modifier/unresolved-or-ambiguous.tsv)

## 真实片段结构迁移

两份额外 Ability 配置的目标片段含 `TargetConcat` 和两个 `TargetAlias`。同一个转换器把组合节点映射到项目的有序目标并集，别名通过调用者显式绑定。每份片段生成三条节点转换记录，并在原创两实体战斗中命中两个探针目标。使用空绑定时，两份片段均在第一个 `Alias` 字段报告 `missing-symbol`。探针中的绑定用于验证转换和目标执行，官方别名行为仍待证实。 [转换器](../../src/target-fragment.ts) · [复现场景](../../scripts/probe-target-migration.mjs)

真实文件还包含超出普通 Number 精度的文本哈希。严格读取默认报告具体字段。研究脚本显式选用无损词元模式。数值消费者仍须做可表示性检查或选择显式的无损转换。

独立复核验证了配置到探针的执行，并复现工作树被误标为 HEAD 和无效别名目标已转换的边界。当前脚本按 Git 对象读数据，绑定及转换输出按目标 IR 结构校验。

## 真实 Modifier Task 片段

`compileModifierTaskFragment` 支持只有显式 `TargetType` 和字面 `ModifierName.Value` 的 `AddModifier`，以及无额外字段的 `RemoveSelfModifier`。添加任务要求调用者提供项目 Modifier ID 和目标别名，复用目标转换并保存逐节点记录。自移除在项目运行时删除当前上下文中的状态实例，缺少上下文时报告执行诊断。

固定修订中的两条添加任务分别取自额外 Avatar 文件和共享 Modifier 文件，两条自移除任务分别取自装备和怪物 Ability 文件。每对任务在同一个原创场景中运行。两个施加者各创建一份状态及其独立护盾，原创回调触发移除后保留第二个施加者的状态和护盾。原始任务指针可在装配、移除事件与转换记录中核对。

三个实际反例在 `LifeTime`、`AliveOnly` 和 `MuteVisualStateRecover` 字段分别产生 `unsupported-field`。原始定义、官方目标别名、状态的默认施加者、回调时机和视觉恢复行为仍待验证。探针的目标、回调和护盾均由原创定义提供。 [固定修订及精确指针](../../scripts/probe-modifier-migration.mjs) · [转换器](../../src/modifier-task-fragment.ts)

### 指定角色候选图中的 Modifier Task 覆盖

现有候选图用占位绑定逐条调用同一转换器。候选只说明结构通过，实际定义、别名绑定及事件上下文仍待证实。结果保留每条成功候选的上下文需求及每条失败的第一个源字段诊断。公共节点可出现在多个角色的图中。

| AvatarID | AddModifier 结构候选 | AddModifier 不支持 | RemoveSelfModifier 结构候选 |
| --- | ---: | ---: | ---: |
| 8002 | 13 | 13 | 2 |
| 1001 | 17 | 14 | 1 |
| 1002 | 13 | 24 | 0 |

51 条添加任务的首个诊断分布为 `Chance` 28 条、`DynamicValues` 11 条、`LifeTime` 6 条、`MaxLayer` 4 条和 `LifeStepImmediately` 2 条。 [覆盖命令](../../scripts/check-source-coverage.mjs)

## 公共任务模板

固定修订的 10 份公共模板文件含 133 个唯一声明。`TaskTemplateSourceScope` 要求调用方提供同修订的可见模板数组，可以接收 `/TaskListTemplate`、`/GlobalTemplates` 或局部容器。精确名字匹配必须唯一。已补充候选图对文件顶层 `GlobalTemplates` 的索引。模板的官方加载优先级仍待证实。

参数为空的模板调用可带显式 `ParamTarget`。有限编译器复用已支持的目标和 Modifier 转换器，并递归链接嵌套模板。多入口编译共享同一份定义。不同的定义源位置或已绑定任务体产生不同项目 ID。缺失、歧义、循环、未知任务和额外字段在原始位置报告诊断。

两个独立怪物配置中的真实调用连接到公共 `/TaskListTemplate/52`，该模板含两个添加状态任务。把目标别名和状态名绑定到原创定义后，两个探针分别产生 4 条和 2 条 Modifier 事件。各事件保留调用、模板定义和任务体指针。三个真实反例分别在 `ParamTarget/$type`、`DynamicValues` 和 `TemplateParamSequences` 产生诊断。 [固定修订与精确指针](../../scripts/probe-template-migration.mjs) · [链接器](../../src/task-template-fragment.ts)

三个指定角色的各自主 Ability 和镜头文件都无直接 `IncludeTaskListTemplate`。三份静态候选图各到达公共 Ability 中的同一组 14 条引用，均携带 `DynamicValues`。对应公共定义位于 `/TaskListTemplate/7` 到 `/TaskListTemplate/20`，首条任务均为 `SetDynamicValueByProperty`。这些调用和任务体超出已执行子集。参数注入、目标默认值和序列参数语义仍待证实。 [逐条覆盖](../../scripts/check-source-coverage.mjs)

### 模板数值实参及读取位置

`compileTemplateArguments` 读取 `DynamicValues` 字典，要求调用方明确提供原始键到项目形参的一一映射。`IsDynamic: false` 读取 `FixedValue.Value`，`IsDynamic: true` 使用有限 Postfix 解码。动态哈希可显式绑定到调用方的 Ability 参数、模板、执行、状态或回调变量。每个实参保存原始键、包装字段、值或字节码的位置。未知键、冲突的形参、无绑定哈希和未支持操作码均有诊断。 [转换器](../../src/template-arguments.ts) · [作用域回归](../../tests/template-arguments.test.ts)

两份额外战斗事件配置里的实际定值和 Postfix 实参来自同一个公共模板 `/TaskListTemplate/43` 的调用。两个值均在原创模板中执行，Postfix 输入由原创 Ability 的执行变量提供。独立复核确认定值和 Postfix 两个探针分别得到 1 和 3，旧式 `0A` 在实际样本的第 2 字节报告 `unsupported-opcode`。公共定义的源指针记录在静态连接中。 [复现命令](../../scripts/probe-template-arguments.mjs)

三个指定角色候选图中的同一组 14 条调用，每条都通过已知数值包装结构检查，共含 42 个定值槽。按历史 ASCII 名称哈希候选核对，公共定义中出现 42 处相应的 Postfix 操作数，各自有解码后的加载偏移，位置均在 `/DisplayData/AdditionalDisplay/`。模板只声明 `Name` 与 `TaskList`。现有证据支持显示字段的静态读值位置。官方默认形参、名称碰撞、变量注入时机和完整任务体语义仍待验证。 [逐项覆盖报告](../../scripts/check-source-coverage.mjs) · [哈希候选证据](../investigations/phase-0-combat-runtime/postfix-expression-dynamic-input-contract.md)

### 属性读取与变量作用域

`compilePropertyReadFragment` 处理 `SetDynamicValueByProperty` 的 `DynamicKey`、`ReadTargetType` 和 `Value`。项目绑定分别指定读目标、属性、写入的作用域和声明或更新方式。源节点提供 `ContextScope` 时，绑定需精确匹配该字面值。读取要求恰好一个可用实体，缺少相应状态时报告执行诊断。

固定修订中的活动、装备和公共模板片段分别通过攻击、防御和最大生命值探针。共享模板 `/TaskListTemplate/7` 到 `/TaskListTemplate/20` 的 14 个首节点在 `ParamEntity` 和 `MaxStance` 上使用明确的项目绑定。探针先削减当前韧性，再读取未改变的最大韧性。另有一条真实 `ContextModifier` 节点在原创状态中写入变量，省略作用域绑定时在 `ContextScope` 报告诊断。独立的真实 `TargetFetchUniqueNameEntity` 节点在选择器类型字段报告诊断。 [18 组执行及两条负例](../../scripts/probe-property-migration.mjs)

| AvatarID | 候选图属性读取 | 有项目探针绑定 | 尚无度量绑定 |
| --- | ---: | ---: | ---: |
| 8002 | 22 | 17 | 5 |
| 1001 | 24 | 19 | 5 |
| 1002 | 22 | 17 | 5 |

每组未绑定节点的 `Value` 均为 `BreakDamageAddedRatio`。各角色候选图包含重复的公共来源。原始 `MaxStance` 的官方度量和读写时机、缺省 `ContextScope` 的解析规则及共享模板的完整任务链仍待验证。 [逐项覆盖报告](../../scripts/check-source-coverage.mjs)

### 伤害片段与攻击者身份

`compileAttackFragment` 处理带显式目标及 `DamagePercentage` 的有限 `DamageByAttackProperty`。调用方为这些省略公式字段的任务明确选择项目攻击规则，并绑定元素、已声明的类别、目标及动态参数。`OverrideAttacker` 与受击目标分别转换。存在 `StanceValue` 时要求选择项目削韧规则。未支持字段、缺失绑定及不合法常量在各自的源位置报告诊断。

固定修订中的活动、Avatar 和怪物三条真实节点分别在原创探针中结算为 6、14、22。转换记录保留任务、目标及 AttackData 位置。一条真实 `OverrideAttacker` 选择器在原创攻击中记录了行动发起者和实际攻击者。探针的攻防数值、元素名和类别由调用方提供。 [固定来源与精确指针](../../scripts/probe-attack-migration.mjs) · [转换器](../../src/attack-fragment.ts)

三个指定角色的候选图分别含 30、31 和 32 个伤害节点。各节点均保留超出当前子集的首个字段。14 个共享模板伤害节点的首个诊断均在 `CanTriggerLastKill`，同时可见 `ByBreakDamage`、`ByPureDamage`、`DisplayData` 和两个候选除法字节。原始公式、击杀触发和表现字段分类仍待验证。

共享模板的属性读取之后，槽 7 首先遇到 `SetDynamicValueByBreakBaseDamage`，槽 10 遇到带怪物等级谓词的分支，槽 8、9、11、12、13 遇到带概率、寿命和动态值的状态写入，槽 14 到 20 遇到击破伤害。 [逐项覆盖报告](../../scripts/check-source-coverage.mjs)

## 真实 PostfixExpr 片段

编译器按历史研究中有较强静态证据的候选解释处理定值加载、显式动态加载、加减乘及单结果终止。输出为项目表达式，动态哈希对应调用方提供的 Ability 参数名。每条指令记录 JSON Pointer 和字节偏移。数组、字节长度、AST 深度和最终栈值均受检查。

固定修订中的两份额外 Avatar 配置分别提供单动态读取、固定值与动态值相乘、双动态相加及双动态相乘。四份原始节点完成转换并在原创探针中执行。移除调用方绑定后，四份节点均在原动态哈希条目产生诊断。另有两个实际节点分别包含旧式 `0A` 和未实现的当前一元 `0E`，均在原操作码字段与字节位置产生 Unsupported。

动态哈希绑定和最终效果属于探针输入。候选算术与栈结构的证据见历史调查。官方虚拟机语义和角色的动态参数提供链尚须独立证实。 [历史表达式调查](../investigations/phase-0-combat-runtime/postfix-expression-dynamic-input-contract.md) · [转换器](../../src/postfix-fragment.ts) · [执行探针](../../scripts/probe-postfix-migration.mjs)

### 指定角色候选图中的表达式覆盖

覆盖命令输出每组节点签名、代表位置，以及每个 PostfixExpr 的逐项诊断。只针对当前静态候选图，公共节点可以出现在多个角色的图中。

| AvatarID | 静态签名组 | PostfixExpr 节点 | 落在候选编译子集且需要动态绑定 | 未支持操作码 |
| --- | ---: | ---: | ---: | ---: |
| 8002 | 145 | 124 | 108 | 16 |
| 1001 | 180 | 169 | 153 | 16 |
| 1002 | 169 | 147 | 130 | 17 |

结构检查仅给哈希提供符号名，保留首次实际运行绑定缺失诊断。报告中的 391 个候选表达式全部需要动态绑定。49 个未支持节点各自保留操作码、源字段与字节偏移。统计给出子集和阻碍的位置。 [覆盖命令](../../scripts/check-source-coverage.mjs)

### 显式启用候选除法

固定修订的 HP 比例、能量比例及递增时间戳支持 `0x05` 的候选解释 `左值 ÷ 右值`。其中一处 HP 比例先写最大值、再写当前值，字节仍按当前值、最大值的顺序加载。时间戳的四组源操作数按该顺序得到递增结果。调用方设置 `{ division: 'candidate' }` 后可将该字节转换为项目除法，默认解码仍保留源位置诊断。项目计算要求有限 Number 结果，除零和溢出会阻止无效的数值提交。此前已结算的回调效果保留。官方舍入和异常值规则仍待证实。 [历史证据](../investigations/phase-0-combat-runtime/postfix-expression-dynamic-input-contract.md#e11) · [转换器](../../src/postfix-fragment.ts)

三个额外真实表达式覆盖动态除动态、定值除定值、动态除定值。14 条共享击破表达式也在原创探针执行，两个除法位于字节偏移 8 和 13。显式传入两组不同的探针参数时，结果与 `m × (2 + 左值 / 右值) / 4` 一致。探针通过资源事件测量求值结果，避免生命值差量的舍入参与算术对照。原始伤害公式、参数注入与模板副作用仍待验证。 [固定修订探针](../../scripts/probe-postfix-division.mjs)

第二个动态哈希 `-276098552` 与 `StanceUnit` 的历史候选名称算法一致。一份局部模板在相同片段中显式声明 `StanceUnit = 30`，其表达式与公共槽 7 逐字段一致。另一份配置在含公共槽 7 调用的能力子树中显式声明相同值。探针单独用局部声明的值绑定第二操作数。公共模板的通用默认值、作用域继承和实际分母时机仍待验证。 [声明与调用指针](../../scripts/probe-postfix-division.mjs)

启用候选除法后，三份候选图各多 16 条表达式通过结构检查。440 条记录中合计 439 条通过结构检查，仍须绑定运行时输入。剩余一条位于 1002 的 `/AbilityList/7/Modifiers/SkillPreShowModifier2/ModifierAffectedPreshowConfig/ActionDelayPreshowConfig/AddSpeedRatio/PostfixExpr`，在偏移 2 报告 `0x0e`。公共节点会在多份角色图中重复计数。 [覆盖对照](../../scripts/check-source-coverage.mjs)

### 候选取负与变量声明

固定修订保留同一个装备操作的两种编码。旧 `01 00 07 0A` 与当前 `01 00 0E 11` 的操作数表相同，当前 `0x0e` 在独立的定值表达式中也呈现相同的一元栈结构。1002 的正值技能参数与同键的减速配置另提供符号方向线索。显式设置 `{ negation: 'candidate' }` 可执行项目取负。取得的三个真实标量在原创探针中得到 −0.625、−1、−0.25。默认解码保持原诊断，旧 `0x07` 仍报告未支持。两个候选算术选项同时开启时，当前三个角色候选图共 440 条表达式均通过结构检查。作用域、实际数值与官方算术默认值各自仍需证据。 [固定修订负例及执行](../../scripts/probe-variable-migration.mjs) · [结构对照](../../scripts/check-source-coverage.mjs)

`compileVariableWriteFragment` 在显式项目规则下，把带初始化值的 `DefineDynamicValue` 和数值 `SetDynamicValue` 分别转换为声明和更新。源键可为裸字符串或 `{Value}`。词法槽位的写入目标必须选择原始持有者，显式源作用域须与绑定匹配。取值为数值后才执行写入。省略初始化、不透明键、默认配置下的 `TargetEntity` 和未知模式字段保留诊断。

固定修订中的 `StanceUnit` 探针现在先从原始声明创建执行槽，再让相同模板里的 Postfix 读取该槽作为分母。另验证了其他来源的模板局部初始化与既有执行槽更新，保留初值缺失、实体作用域以及模式字段的真实负例。角色候选图中的 70 条 `SetDynamicValue` 记录里，8002、1001、1002 分别有 20、29、15 条通过显式占位绑定的结构检查。1001 另有 6 条 `ContextCaster` 无可用作用域绑定。公共调用的默认注入、重置语义及完整击破链仍待验证。 [初始化与读取探针](../../scripts/probe-postfix-division.mjs) · [变量写入回归](../../tests/variable-write-fragment.test.ts)

## 实体实例变量

实体存储转换要求显式 `projectVariable` 策略、`entityVariables: true`、原始 `ContextScope: TargetEntity`、键到项目实体槽的绑定及可转换的 `TargetType`。Postfix 的实体槽加载独立绑定哈希、槽名与读目标。缺失任何必需绑定、未识别的目标类型或不透明键继续报告原始字段位置。

固定修订的 `Config/ConfigAbility/Level/Rogue_S4/Level_RogueBuff_Ability_Harmony_S4.json` 中，`/AbilityList/0/OnAdd/3/SuccessTaskList/0` 声明实体槽，`/AbilityList/8/OnAdd/1/FailedTaskList/2` 加法更新，`/AbilityList/6/Modifiers/Modifier_StageAbility_616941_Avatar/_CallbackList/2/CallbackConfig/0/TaskList/0/MaxLayer/PostfixExpr` 有相同哈希的单次加载。在原创探针中，项目为两个相同定义的实体分别注入 4、9，另一行动者将第一个实体更新为 7，回调经显式读取绑定得到 4、7。装备的同类节点保持默认拒绝。怪物配置 `Monster_W2_Xuanlu_04_Ability.json#/AbilityList/3/OnStart/6/TargetType/$type` 的 `TargetSequence` 在启用实体槽后仍明确诊断。官方实体槽生命周期、重复声明和隐式加载位置待验证。 [固定来源探针](../../scripts/probe-variable-migration.mjs)

## SkillParam 静态参数来源

绑定器先核对声明文件与 AvatarConfig 的 `JsonPath`、根 `/DynamicValues/Floats/<hash>` 作用域，并要求输入源为同一修订。以 AvatarConfig 的 `SkillList` 限定技能 ID，再用声明的 `ReadInfo.TriggerKey` 和显式选择的等级匹配 AvatarSkillConfig。唯一行的 `ParamList[Index].Value` 给出静态值。结果保留角色成员、声明、技能行和数值的四处源指针。缺失等级、重复候选、越界索引、未知限定字段和不同修订分别诊断。 [绑定器](../../src/skill-param-index.ts) · [契约测试](../../tests/skill-param-index.test.ts)

| AvatarID | SkillParam 声明 | 声明 × 可见等级的唯一连接 | 其他 Floats 声明 | Ability 文件引用且未出现在角色 Floats 的不同哈希 |
| --- | ---: | ---: | ---: | ---: |
| 8002 | 8 | 115 | 16 | 5 |
| 1001 | 15 | 178 | 25 | 13 |
| 1002 | 11 | 132 | 19 | 9 |

34 个声明均可连接一级表记录。这些声明在各自可见等级共形成 425 个连接。一级有三个哈希跨角色重复，其中两个连接到不同静态值。任意角色的一次全局哈希查找都可能绑定到其他角色。报告逐项保存来源位置和跨角色差异标记，省去原始技能数值。

其他 Floats 包含 `SkillRank`、`SkillTreeParam` 和 `None` 等不同输入来源。Ability 文件中的额外哈希可能来自局部写入、参数传递或其他上下文。静态表连接成立后，实际注入时机、运行时遮蔽、选择有效等级、星魂及行迹绑定仍须独立证实。绑定器与表达式的组合测试使用原创数据，单独验证从表值到 Ability 参数的通路。 [只读审计命令](../../scripts/audit-skill-parameters.mjs)

独立复核提出同文件局部作用域误用和可见等级中间跳号两项边界。绑定器现在校验根 Floats 指针及安全整数哈希，审计命令逐个检查相邻等级区间。此次快照可见等级中未发现空档。脚本也验证了 14 个 SkillRank 和 11 个 SkillTreeParam 声明的单一数值候选。星魂模型使用角色的 `RankIDList` 与 `RankNN` 候选标签，行迹使用角色 ID 与 `PointTriggerKey`。它们保留候选值的指针及证据口径，激活条件和运行时选择仍待验证。

## 显式星魂与行迹选择

新增两个绑定接口，复用 SkillParam 的文件、修订、根哈希作用域及参数索引检查。

- 星魂绑定要求调用方提供所选 RankID。绑定器检查 AvatarConfig 中的 RankIDList、唯一行、RankNN 候选标签和该行 Trigger.Hash。独立复核用历史候选哈希计算交叉检查固定修订的全部 630 行。60 个表中 RankID 未出现在任何角色的 RankIDList。
- 行迹绑定要求调用方提供 PointID 与等级。绑定器同时匹配 AvatarID 和精确 PointTriggerKey。固定修订有 500 组重复的角色、触发键与等级组合，包含 PointB3。按角色、PointID 与等级查询的组合在此快照均唯一。

8002、1001、1002 共 14 个星魂槽与 11 个行迹槽通过显式表选择及完整来源绑定。原创探针将两类选定值经 Postfix IR 送入 Ability。实际选择、解锁、启用、等级覆盖和注入发生在运行时，仍须独立证据。 [两个绑定接口](../../src/auxiliary-param-index.ts) · [回归测试](../../tests/auxiliary-param-index.test.ts)

## 技能等级行到 Ability 声明

通用索引先校验显式选择的 SkillID 属于 AvatarConfig 的 SkillList，并匹配唯一等级行。该行的 SkillTriggerKey 精确匹配同修订角色配置的 SkillList.Name。EntryAbility 和 PrepareAbility 分别在调用方给定的 Ability 文档中查找，声明以及找到的定义分别保留 JSON Pointer。重复行、重复符号和缺失关联分别诊断。

| AvatarID | 所属技能等级行 | 有明确 EntryAbility | 其中同时有 PrepareAbility | 只有 PrepareAbility | 空触发键 | 补充搜索范围内定位的关联条目 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 8002 | 87 | 71 | 0 | 15 | 1 | 5 |
| 1001 | 57 | 56 | 15 | 0 | 1 | 5 |
| 1002 | 57 | 56 | 15 | 0 | 1 | 4 |

201 条所属记录中，198 条完成入口或准备能力定位。另有三条空触发键在表字段明确诊断，三个角色配置各有一条未连到非空主表键的独立被动入口。所有所属技能 ID 至少有一条表记录，所有非空触发键匹配的角色入口均完成定义解析。8002 的 Skill03 在角色配置只声明 PrepareAbility，解析结果保留这个准备入口。多等级行可以引用同一声明。

SkillAbilityList 始终作为独立关联组记录。三份配置各有 15 条关联项。其中 14 条在本地 Ability 加公共 Ability 的基础范围内缺定义，显式加入各自补充镜头文件后，45 条均可定位。文件路径与命名约定用于本审计发现候选，库接口的搜索范围由调用方明确提供。关联条目仅证明静态引用，正式派发、准备后的分支选择和效果转换仍待验证。 [入口索引](../../src/skill-entry-index.ts) · [契约测试](../../tests/skill-entry-index.test.ts) · [审计脚本](../../scripts/audit-skill-entries.mjs)

### 准备入口与后续引用

独立审计和主代理分别读取固定 Git 对象，核对三条角色配置 `/SkillList/2` 的准备入口、执行入口与直接能力引用。下表中的索引相对于各角色的配置文件。同一命名的 Camera 文件位于 `Config/ConfigAbility/Avatar/Camera/`。

| AvatarID | 准备定义 | 角色配置声明 | 已定位的直接引用 |
| --- | --- | --- | --- |
| 8002 | 本地 `/AbilityList/8` | `WaitPrepareFinish` 为 true，`ChildSkillList` 连接角色 `/SkillList/3` 与 `/SkillList/4`，各有独立的执行入口。 | 准备定义 `/OnStart/1/AbilityName/Value` 指向 Camera `/AbilityList/4`。 |
| 1001 | 本地 `/AbilityList/4` | 独立执行定义位于本地 `/AbilityList/5`。 | 执行定义 `/OnStart/3` 和 `/OnStart/4` 分别指向 Camera `/AbilityList/3` 和本地 `/AbilityList/6`。 |
| 1002 | 本地 `/AbilityList/4` | 独立执行定义位于本地 `/AbilityList/5`。 | 执行定义 `/OnStart/1` 和 `/OnStart/2` 分别指向 Camera `/AbilityList/2` 和本地 `/AbilityList/6`。 |

8002 准备定义及其直接引用的 Camera 定义中均未发现通往两个候选子技能执行入口的静态调用。1001 和 1002 的独立准备定义各自无 `AbilityName` 引用。`IsSkillPerform`、`WaitPrepareFinish`、子技能选择、目标重选和支付时机的运行行为仍待证实。原创准备能力测试使用显式入口与独立执行规则。 [原创契约](semantic-contracts.md#从技能到效果)
