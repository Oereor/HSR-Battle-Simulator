# PostfixExpr 与动态输入契约调查

> 历史研究材料。现行项目规范见[单次常规伤害计算](../../../design/damage-calculation.md)。

调查日期：2026-10-06。数据基线：`724b139d8c9c32d12552eb95745a4fee72bfe48b`，版本标识 `OSPRODWin4.6.0_D16707949_A16704710_L16700845`，提交日期 2026-09-30。

本报告继承 [战斗运行时可行性调查](combat-ability-reconnaissance.md)，只研究表达式编码、动态值绑定与求值环境。配套 [操作码样本清单](postfix-opcode-samples.csv) 和 [动态输入追踪清单](dynamic-hash-resolution.csv) 可核查计数和样本。没有实现战斗模拟器、伤害公式、生产表达式解释器或完整调度器。

## 1. 执行摘要

**结论：最小表达式的操作数模型已获得强支持，普攻倍率输入已闭合；普攻削韧输入恢复了名称，但数值注入契约仍未闭合。**

- **事实：**当前快照的 71,524 个 `PostfixExpr` 都具有 `OpCodes / FixedValues / DynamicHashes`，`OpCodes` 均能严格 Base64 解码。649 是不同编码串数，不是操作码数量；其中 `ConfigAbility` 仍为上一报告的 60,301 个节点、583 种编码串。
- **推断，强支持：**`00 ii` 读取第 `ii` 个固定值，`01 ii` 读取第 `ii` 个动态槽。当前 `AQAR = 01 00 11` 可解释为“读取 `DynamicHashes[0]`，结束并产生单一结果”。没有原游戏运行验证，`11` 的精确返回、空栈和错误行为仍未知。
- **事实／推断：**旧版 `AQAK` 与当前 `AQAR` 在快照中共存，分别与 `Values`、`Floats` 绑定结构关联。对应配置还显示一元操作和多字节操作的编号变化，不能把旧表达式的所有 `0A` 全局替换为 `11`。哪些旧文件实际被加载仍未知。
- **事实／推断：**三角色一级普攻的倍率槽 `-1126825319` 均有 `SkillParam / Skill01 / Index=0` 声明，源记录数值均为 `0.5`；这是配置事实。受支持的乘法候选解释阿兰表达式中的 `0.3 / 0.7`，丹恒则把 `0.45 / 0.55` 写在直接字段中。这两种输入结构应分别保留。
- **推断，强支持：**当前 `10 nn` 很可能调用先前加载的函数，并传入 `nn` 个实参；`min / max / floor / clamp` 等名称哈希与调用栈位置吻合。因此，泛用动态环境可能需要提供可调用对象，不能只存浮点数；函数注册与精确算法仍未恢复。
- **推断，强支持：**动态名称哈希与可复现的双累加器字符串算法一致。`1659254037` 对应 `Stance_One`，且有显式子能力参数传递用例。**名称恢复不等于绑定恢复：**三个普攻仍没有可证实的“技能字段 → `Stance_One` → 确切数值”链。
- **推断：**可变槽、循环和回调支持消费时读取当前环境，反对“所有表达式在 Ability 创建时统一求值一次”的模型；不能由此排除模板绑定或 Modifier 创建时的局部快照。

因此，可开始以固定输入夹具验证最小表达式子集的研究原型，但还不能声称已经获得真实普攻执行所需的全部数值与默认规则。

## 2. 范围与证据口径

永久交付仅为本报告与两份 CSV。临时脚本使用 Python 标准库，保存在仓库外；读取 `Config` 与 `ExcelOutput`，排除 `.layout.json`，没有添加依赖或修改数据。没有游戏实测、反编译运行时或配置活跃性验证。

本地枚举先用 `rg -l --glob '*.json' --glob '!*.layout.json' 'PostfixExpr|DynamicValues|DynamicKey|DynamicHash|1659254037' Config ExcelOutput` 定位 4,210 个 JSON 文件，全部成功解析。含表达式的文件为 2,389 个，全部位于 `Config`；`ExcelOutput` 提供参数记录，未发现 `PostfixExpr`。单独对整个数据仓库搜索完整数字 `1659254037`，命中仍只在 `Config` 的 191 个非 layout 文件内。

证据标签：**事实**＝可直接复现的配置、字节或算术结果；**推断**＝受到多实例约束的解释；**假设**＝隔离场景或待验证候选；**未知**＝当前没有闭合证据。操作码另用“已确认／强支持／合理候选／未知／被反证”标记；“已确认”不用于未经运行验证的 VM 语义。

CSV 均为 UTF-8 BOM，数组保留紧凑 JSON，路径相对 `TurnBasedGameData`，JSON Pointer 按 RFC 6901 转义。操作码清单每种编码串一行，共 649 行；频次为节点数，涉及文件数另列，代表数组不是该编码的唯一数值。动态清单按消费者逐项记录，分开来源数值、表达式结果候选、未知和省略字段。

## 3. 当前 PostfixExpr 结构

| 目录 | 表达式节点 | 涉及文件 |
|---|---|---|
| Config/ConfigAbility | 60301 | 1006 |
| Config/Level | 6668 | 932 |
| Config/Activity | 1820 | 154 |
| Config/Gameplays | 1657 | 154 |
| Config/ConfigGlobalModifier | 602 | 12 |
| Config/ConfigGlobalTaskListTemplate | 144 | 3 |
| Config/ConfigAdventureAbility | 143 | 50 |
| Config/ConfigCharacter | 95 | 52 |
| Config/ConfigAdventureModifier | 56 | 4 |
| Config/ConfigAI | 22 | 14 |
| Config/ConfigAnimEvents | 12 | 5 |
| Config/ConfigSummonUnit | 4 | 3 |

**事实：**所有表达式字段集都恰为 `DynamicHashes, FixedValues, OpCodes`；外层字段集都恰为 `IsDynamic, PostfixExpr`，且本次IsDynamic均为true。所有固定数组元素都是 `{ "Value": number }`，均为有限数；本次共见 11,425 个固定数组项。动态哈希数组共涉及 13,177 个不同32位有符号数字标识，名称空间和上下文未必相同；数字标识不证明被读取对象都是浮点数，见4.4的函数候选。

**事实：**字节长度为 1～81；3 字节有 54,285 个，6 字节有 11,773 个，9 字节有 1,959 个，12 字节有 781 个。3 字节的常见模式是一个两字节加载加一个结束字节；6 字节的常见模式是两个加载、一个二元操作、一个结束。不能由数组长度直接推断操作数读取次数：相同索引可反复读取，一元／三元／带附加字节的操作会改变长度关系。

**事实：**最短可解码串是 `EQ== → 11`，4 个节点、2 个场景文件，两个数组都为空。这只能叫“编码有效的空操作数样本”，不能叫已证明有效的 VM 表达式；本报告的单结果栈候选在这 4 个节点上失败，默认零、占位符或运行错误均未验证。最短有操作数的常见模式为 `AAAR → 00 00 11` 与 `AQAR → 01 00 11`。


### 3.1 高频编码

| OpCodes | 字节 | 节点数 | 结构候选 |
|---|---|---|---|
| AQAR | 01 00 11 | 53306 | D0 E17 |
| AQABAQQR | 01 00 01 01 04 11 | 3063 | D0 D1 O4 E17 |
| AQAAAAIR | 01 00 00 00 02 11 | 2608 | D0 F0 O2 E17 |
| AQABAQIR | 01 00 01 01 02 11 | 1598 | D0 D1 O2 E17 |
| AQAAAAQR | 01 00 00 00 04 11 | 1116 | D0 F0 O4 E17 |
| AQAAAAMR | 01 00 00 00 03 11 | 818 | D0 F0 O3 E17 |
| AQABAQMR | 01 00 01 01 03 11 | 642 | D0 D1 O3 E17 |
| AQAOEQ== | 01 00 0E 11 | 569 | D0 O14 E17 |
| AAABAAMR | 00 00 01 00 03 11 | 565 | F0 D0 O3 E17 |
| AAAR | 00 00 11 | 499 | F0 E17 |
| AQAK | 01 00 0A | 478 | D0 E10 |
| AQAAAAUR | 01 00 00 00 05 11 | 422 | D0 F0 O5 E17 |

记号：`F0`＝固定数组第 0 项；`D0`＝动态数组第 0 项；`O4`＝字节 `04` 的操作候选；`C1`＝多字节调用候选 `10 01`（旧版为 `09 01`），1个实参加可调用对象的解释见4.4；`E17 / E10`＝代际对应的末字节候选。数字后缀按十进制显示，解码字节列按十六进制显示。

原始字节频次包含索引与附加字节，不能直接当作操作码频次。完整计数可以从 CSV 的解码字节乘以节点频次复算。

## 4. 字节码与操作码发现

### 4.1 最小结构与算术候选

| 字节／结构 | 解释候选 | 证据与约束 | 状态 |
|---|---|---|---|
| `00 ii` | 加载 `FixedValues[ii].Value` | 单固定值 `AAAR` 的数组为2022010；同规则能解释常量比例与多次引用，扫描中索引均在界内 [E02](#e02) | 强支持 |
| `01 ii` | 根据 `DynamicHashes[ii]` 从环境取得值 | 三普攻参数声明、局部写入后读取、跨域复用；索引均在界内 [E01](#e01) [E04](#e04) | 强支持 |
| `11`，位于当前模式末尾 | 结束并产生一个结果 | 70,913 个节点都以此结束；单加载和组合式均符合，4 个空栈节点例外 | 强支持：单结果子集；空栈未知 |
| `02` | 左操作数＋右操作数 | 三月七基础寿命加已激活／未激活分支赋值的增量；`_LifeCount` 自读写后按1～4选分支；另见乘积再加常量的独立结构 [E04](#e04) [E06](#e06) [E05](#e05) | 强支持 |
| `03` | 左操作数－右操作数 | `_LifeCount` 创建／消失路径配对、回调减1；多处耗用计数路径重复该结构 [E07](#e07) | 强支持，但弱于加载与乘法 |
| `04` | 左操作数×右操作数 | 阿兰两段0.3与0.7，倍率和削韧均使用；独立星魂输入为比例、施法者防御和常量，先乘后加 [E03](#e03) [E05](#e05) | 强支持 |
| `05` | 左操作数÷右操作数 | HP／MaxHP 归一化结构及新旧同数组组合用例；除零和舍入未知 | 合理候选，见4.3 |
| 当前 `0E`／旧 `07` | 一元取负 | 新旧相同减延迟输入的成对配置和一元栈约束；精度／边界未验证 | 强支持：一元结构；取负为合理候选 |
| 当前 `06..0C` | 部分二元比较／逻辑候选 | 可用二元栈模型解析，存在布尔字段和条件选择结构；尚未逐项证明比较方向和相等边界 | 未知：精确映射 |
| 当前 `0D` | 消费三个值的选择结构候选 | 220 个节点内可按三操作数归一；条件、真分支、假分支的模式受到配置约束 | 强支持：元数；选择与短路未知 |
| 当前 `10 nn`／旧 `09 nn` | 调用：`nn`个实参加可调用对象 | `nn=1,2,3,8`，消费`nn+1`个栈值可闭合；min、max、floor、clamp名称哈希与调用位置交叉吻合 | 强支持：调用与实参数候选；函数注册与实现未知 |

**推断：**加载规则、操作数在操作之前出现、表达式最终归一为单值，以及独立输入关系，共同强支持后缀／栈模型。以上不是从 `$type` 或字段名直接推出的完整规范；算术候选同时受到绑定记录、常量关系、读改写和跨样本组合约束。

三月七独立星魂样本的数组为 `[-943382035, -866033058, 258166872]`，字节为 `01 00 01 01 04 01 02 02 11`。前后输入分别有 `SkillRank / Rank02 / Index=0、2` 与 `CasterDefence` 写入路径；星魂记录的 `Param=[0.24,3,320]`。由此支持候选组合 `0.24 × CasterDefence + 320`，不在本阶段实现护盾公式。[E05](#e05) [E08](#e08) [E09](#e09) [E10](#e10)

### 4.2 反证与结构约束

先检验一个过于简单的候选：除`00/01`外都只占一个字节，并把多数操作视为二元。该模型在 **880 个节点**上出现索引越界、栈失衡或下溢，已被反证；这些失败不表示原数据损坏。

将当前`10`／旧`09`解释为带附加字节的结构，将当前`0D`解释为三操作数结构、当前`0E`／旧`07`解释为一元结构后，**71,520 个节点**通过候选索引与单结果栈约束，只有上述4个`EQ==`空操作数节点失败。全部 **60,301 个 ConfigAbility 节点**通过这一结构约束。

多字节结构共见：当前`10 01` 651次、`10 02` 574次、`10 03` 13次、`10 08` 2次；旧`09 01`4次。尾部只含一个该结构的独立表达式要求消费的栈值数分别为2、3、4；`10 08`的长表达式可约束为9个栈值。统一消费数为附加字节＋1。进一步的名称与栈位置核查支持“nn个实参＋1个可调用对象”，比单纯的元数或函数编号猜测更具体，见4.4。通过栈检查仍不证明每个函数算法正确。

### 4.3 未恢复的操作不阻塞单加载结论

`05`的候选例包括先写入`_CurrentHP`与`_MaxHP`，再用`01 00 01 01 05 11`读取二者，形成归一化输入候选；同一运算还出现在光锥参数组合。这里仅检查输入结构，不重建特殊模式机制。[E11](#e11)

当前`0A`实际出现在31个非末尾二元操作位置。例如怪物警告配置读取动态值与固定阈值0.7，再执行`0A`，最后以`11`结束。这是比较类候选；方向、布尔数值表示和边界均未知。它足以反证“`0A`在所有代际都是结束”的规则。[E12](#e12)

没有恢复所有操作码，不给未验证字节强行命名；`08 / 0F`未在当前操作位置观察到。单动态值普攻只需要`01 ii`和结果结构，阿兰额外需要受支持的`00 ii / 04`。

### 4.4 多字节调用与函数输入候选

| 名称候选 | 哈希 | 实参数候选 | 调用位置数 |
|---|---|---|---|
| min | 339799074 | 2 | 148 |
| floor | 1776456860 | 1 | 259 |
| max | 696029444 | 2 | 112 |
| abs | 1099313850 | 1 | 53 |
| ceil | -514975797 | 1 | 25 |
| clamp | -1355705909 | 3 | 11 |
| pow | 1502598836 | 2 | 3 |
| round | 1554761690 | 1 | 43 |

**方法与限制：**先验证第7节的四个命名槽及字符串算法，再对已经由栈结构提示的常见函数名称作有界检验（`min/max/clamp/floor/ceil/round/abs/pow/sum/sqrt/sin/cos/lerp`共13个），没有枚举未知字符串空间。表中8个名称的哈希实际出现在对应调用栈的可调用位置，实参数与其通常调用形式一致；匹配共654个调用位置。其余590个位置的可调用标识未恢复，不能沿用普通数值读取器强行求值。

独立约束例：

- `01 00 01 01 01 02 10 02 11`的DynamicHashes为`[339799074,1597087427,-1323226751]`。339799074与`min`匹配，并位于两个实参之前；它消费3个栈值并产生1个结果。[E13](#e13)
- `D0 D1 F0 02 F1 F2 10 03 11`的D0哈希与`clamp`匹配，常量为`[1,0,15]`；计数加1后与上下界0、15共同传入，消费4个栈值符合可调用对象＋3实参。[E14](#e14)

**推断，强支持：**当前`10`／旧`09`是调用类结构，附加字节是实参数；函数标识来自先前的动态加载。尚未证明具体函数注册表、函数对象类型、参数顺序的全部规则、min/max的NaN行为、clamp边界、floor精度或round舍入方式。对未命名调用仍保留未知；本次没有编写函数求值器。这个发现改变了泛用表达式的环境要求：不能把所有DynamicHashes都解释成数值槽，但三个基础普攻没有这些调用操作。

## 5. AQAR 与旧版 AQAK

### 5.1 可支持的最小规范

对已观察到、具有单一动态输入的当前样本：

```text
AQAR -> 01 00 11
01 00：取 DynamicHashes[0]，从当前读取环境解析这个哈希
11：结束并产生该值（强支持的最小规范）
```

这不指定具体槽值、作用域查找顺序、缺失槽默认值、数值表示、空栈处理或异常类型。`FixedValues=[]`不意味着数值为零；`DynamicHashes[0]`也不是直接数值常量。

旧式 `AQAK → 01 00 0A` 与单加载结构一致。全域共有611个旧式节点、18种串、6个文件；当前末字节`11`有70,913个节点、631种串、2,383个文件。每个表达式文件只出现其中一个末字节族。

### 5.2 本地旧式位置

| 文件 | 旧式节点 | 证据 |
|---|---|---|
| Config/ConfigAbility/BattleEvent/Chess_01_Definitions.json | 13 | [E15](#e15) |
| Config/ConfigAbility/BattleEvent/Chess_02_Groups.json | 10 | [E16](#e16) |
| Config/ConfigAbility/BattleEvent/Chess_03_Paths.json | 5 | [E17](#e17) |
| Config/ConfigAbility/EquipmemtAbility.json | 422 | [E18](#e18) |
| Config/ConfigAbility/RelicAbility.json | 150 | [E19](#e19) |
| Config/ConfigGlobalTaskListTemplate/GlobalTaskListTemplate_Chess.json | 11 | [E20](#e20) |

旧式表达式所属 Ability 文件的动态声明使用`Values`；对应当前同名光锥文件使用`Floats`。全扫描动态声明项为`Values`621项、`Floats`45,287项。`GlobalTaskListTemplate_Chess`本身没有同形声明，不能据此补造它的声明结构。

### 5.3 成对配置支持“编码代际变化”

`Ability20000`的旧式属性读取为`AQAK`，当前为`AQAR`，动态数组相同；旧声明的`Type=None, Str=""`与当前`Type=SkillEquip, TriggerKey="", Index=0`不同，说明不能仅靠修改末字节迁移整个绑定对象。[E21](#e21) [E22](#e22)

按“相同Ability名称＋Ability内相对字段路径”配对，旧光锥文件422个表达式中找到396个操作数数组完全相同的当前样本；在加载、当前／旧式一元结构和带附加字节结构的归一模型下，这396对的结构全部一致。没有匹配的26个保留未配对，不推断它们等价。

两个独立编号变化样本：

- `MEquip_20015_Main`：旧`01 00 07 0A`，当前`01 00 0E 11`，同一动态数组。[E23](#e23) [E24](#e24)
- `MEquip_21039_Main`：旧`01 00 01 01 01 02 05 09 01 0A`，当前`01 00 01 01 01 02 05 10 01 11`，数组相同，Ability下标由99改为61。此例按 Modifier及字段关系单独核查，不计入上述同名配对数量。[E25](#e25) [E26](#e26)

**推断，强支持：**旧／新表达式格式确实有结构延续和编号变化，而非只是碰巧存在两个相似串。**假设：**操作枚举扩展或重排可以解释这些变化。**未知：**准确变更版本、引擎选择代际的规则和作者为何修改枚举；快照4.6包含旧文件，不意味着这些文件全部用于4.6战斗，也不能证明旧文件就是2024文章使用的版本。

## 6. 动态值来源与作用域

必须把三层分开：`DynamicHashes`是表达式的输入索引表；`DynamicValues.Floats/Values`是容器中的声明与读取描述；任务的`DynamicKey`、参数字典和运行时内建输入负责命名写入或提供实际值。一个声明不自动提供值，也不决定全局查找顺序。

### 6.1 来源分类与实例



| 类别 | 机制边界 | 证据 | 例子 |
|---|---|---|---|
| A 静态输入 | 调用参数中绑定字面量；不可由Type=None推导常量 | [E27](#e27) | AddModifier的MDF_AggroUp参数固定0；与直接数值字段分开 |
| B 技能／装备等参数 | ReadInfo指定参数域、TriggerKey与Index | [E28](#e28) | SkillParam / Skill01 / 0 |
| C 运行时上下文 | 查询当前实体属性等，写入命名槽 | [E29](#e29) | SetDynamicValueByProperty读取Caster.Defence，写CasterDefence |
| D 可变局部值 | DefineDynamicValue声明；SetDynamicValue及ByCopying等更新 | [E06](#e06) | _LifeCount自读改写；缺省作用域未知 |
| E Modifier局部值 | AddModifier参数与Modifier声明／回调读取；专用更新任务 | [E30](#e30) | MDF_HealPercentage参数进入盾Modifier后读取2054951994 |
| F 模板／子能力继承 | IncludeTaskListTemplate或TriggerAbility传递动态参数 | [E31](#e31) | TriggerAbility显式传Stance_One等；拷贝／延迟读取未知 |
| G 内建输入／可调用对象 | 数值或函数身份部分可辨识，但具体注册／注入未闭合 | [E32](#e32) | Stance_One数值注入未闭合；min等函数候选另见4.4 |


### 6.2 ReadInfo已观察到的参数桥梁

| Type | 声明项数 | 代表ReadInfo | 证据 |
|---|---|---|---|
| SkillParam | 12182 | {"Type":"SkillParam","TriggerKey":"Skill01","Index":0} | [E28](#e28) |
| SkillEquip | 436 | {"Type":"SkillEquip","TriggerKey":"","Index":0} | [E22](#e22) |
| SkillRelic | 150 | {"Type":"SkillRelic","TriggerKey":"123_4","Index":0} | [E33](#e33) |
| SkillTreeParam | 1375 | {"Type":"SkillTreeParam","TriggerKey":"PointB3","Index":0} | [E34](#e34) |
| SkillRank | 1883 | {"Type":"SkillRank","TriggerKey":"Rank02","Index":0} | [E08](#e08) |
| BattleEvent | 394 | {"Type":"BattleEvent","TriggerKey":"#BattleEvent","Index":0} | [E35](#e35) |
| StageBattleEvent | 13 | {"Type":"StageBattleEvent","TriggerKey":"#StageBattleEvent","Index":0} | [E36](#e36) |
| Activity | 134 | {"Type":"Activity","TriggerKey":"FR","Index":0} | [E37](#e37) |
| None | 28937 | {"Type":"None","Index":0} | [E38](#e38) |

这些数量统计声明项，不是参数数量或被执行次数。其他类型为`ClientOnly`122、`FloorCustomData`24、数字`12`1项；257项为空对象、没有`ReadInfo`。总计45,908项。`Type=None`占28,937项，许多对应后续命名写入；不能把它们自动设为0。旧光锥里`None`还对应当前的`SkillEquip`，因此跨代际解释尤其需要谨慎。

非普攻的`SkillEquip / SkillRelic / BattleEvent / StageBattleEvent / Activity`在本阶段核查真实声明与参数域，未声称各域的配置选择、等级、继承和更新契约已经完全闭合。数字Type=12的语义保留未知。

### 6.3 写入机制核查

| 任务 | 节点数 | 代表字段 | 证据 |
|---|---|---|---|
| DefineDynamicValue | 6626 | {"DynamicKey":{"Value":"_Arlan_00_PassiveSkill03_InsertController"},"ContextScope":"TargetEntity"} | [E39](#e39) |
| SetDynamicValue | 17570 | {"DynamicKey":{"Value":"_LifeCount"}} | [E06](#e06) |
| SetDynamicValueByProperty | 2431 | {"DynamicKey":"CasterDefence"} | [E29](#e29) |
| SetDynamicValueByCopying | 988 | {"FromDynamicKey":{"Value":"#SkillCaptain01_P2_HuntCostLayer"},"ToDynamicKey":{"Value":"JingYuan_Captain_HuntCostLayer"}} | [E40](#e40) |
| SetDynamicValueByModifierValue | 1603 | {"ValueType":"Layer","DynamicKey":"MDF_Layer"} | [E41](#e41) |
| SetModifierDynamicValue | 571 | {"ModifierName":{"Value":"Rt_Monster_W4_Theoroi_00_Passive02_Modifier"},"DynamicKey":{"Value":"Flag"}} | [E42](#e42) |

`DefineDynamicValue`没有初值字段时，不推断创建为零。`SetDynamicValueByModifierValue`把层数等Modifier状态写入命名槽，`SetModifierDynamicValue`更新指定Modifier槽；`ByCopying`可指定来源Modifier与目标上下文。字典键、槽作用域与实体选择都是输入契约的一部分。

### 6.4 作用域边界

本次仅对上述动态声明／写入任务族统计其**直接字段**`ContextScope`：省略25,649、TargetEntity7,338、ContextCaster692、ContextModifier531、ContextAbility305、ContextOwner144、ContextTaskTemplate116、AITag55、SummonerEntity4、CallbackTemporary2，共34,836节点。此口径不同于上一报告所有类型节点的Scope统计，不用来覆盖`TargetContextScope`等其他字段。

省略不等于`ContextCaster`；字段名不证明完整查找顺序。真实实例确认实体、Ability、Modifier、模板和回调临时存储有区分：


| Scope | 实际位置 | 槽名 |
|---|---|---|
| TargetEntity | [E39](#e39) | {"Value":"_Arlan_00_PassiveSkill03_InsertController"} |
| ContextCaster | [E43](#e43) | {"Value":"Mar7th_00_Passive_CounterView"} |
| ContextAbility | [E44](#e44) | "_CurrentSummonNum" |
| ContextModifier | [E45](#e45) | "DamageUpLayer" |
| ContextOwner | [E46](#e46) | {"Value":"CurEnhance"} |
| ContextTaskTemplate | [E47](#e47) | {"Value":"TDF_NoPhysical"} |
| CallbackTemporary | [E48](#e48) | {"Value":"_ElationPoint"} |
| SummonerEntity | [E49](#e49) | {"Value":"BattleEventCount"} |

少量较新角色／特殊模式实例仅用于补齐模板、回调临时或召唤者作用域证据，不调查其战斗机制。尚未确定同哈希在嵌套容器中的遮蔽、父环境回退、不同实体之间的访问权限、缺失槽行为和临时槽销毁时机。

## 7. 动态哈希解析与技能参数桥梁

### 7.1 三角色倍率的闭合链

“同一个哈希”并不意味着共用一个全局数值。三个角色通过自己的角色配置与技能记录得到值，本例恰好都是0.5。


| 角色 | 角色记录 | 证据 | Skill01入口 | 动态声明 | 来源记录 |
|---|---|---|---|---|---|
| 丹恒 | AvatarID=1002；SkillList含100201 | [E50](#e50) | [E51](#e51) | [E28](#e28) | SkillID=100201, Level=1；/ParamList/0/Value=0.5 [E52](#e52) |
| 三月七 | AvatarID=1001；SkillList含100101 | [E53](#e53) | [E54](#e54) | [E55](#e55) | SkillID=100101, Level=1；/ParamList/0/Value=0.5 [E56](#e56) |
| 阿兰 | AvatarID=1008；SkillList含100801 | [E57](#e57) | [E58](#e58) | [E59](#e59) | SkillID=100801, Level=1；/ParamList/0/Value=0.5 [E60](#e60) |

**事实：**三个角色入口都引用自己的`Skill01_Phase01`；Phase01调用Phase02，倍率消费者位于Phase02。声明明确指定`SkillParam / TriggerKey=Skill01 / Index=0`，技能记录明确给`SkillTriggerKey=Skill01`与第0个参数。读取当前所选技能等级属于宿主绑定职责；本调查固定Level=1，不把技能上限或显示文本代入。

**推断，强支持：**对于给定角色与已选技能记录，读取器可把该参数提供给`-1126825319`。这条链不依赖名称反向恢复，因此即使字符串算法未知，倍率绑定仍成立。

丹恒额外的`2003839773`来自`SkillTreeParam / PointB3 / Index=0`，PointID=1002103、Level=1的ParamList[0]=0.4。它只在PointB3激活、目标含`STAT_SpeedDown`的`OnBeforeHit`回调中消费。未激活场景不需要该槽；不能把条件增伤混入基础倍率0.5。

### 7.2 名称哈希：先验证对应关系，再采集候选

| 写入名称 | 有符号32位 | 无符号32位 | 写入证据 | 读取证据 |
|---|---|---|---|---|
| _Tree02_LifeTimeAdd | 119443108 | 119443108 | [E61](#e61) | [E04](#e04) |
| _Rank06_HealPercentage | -889193254 | 3405774042 | [E62](#e62) | [E63](#e63) |
| _Rank06_HealValue | -1361024633 | 2933942663 | [E64](#e64) | [E65](#e65) |
| CasterDefence | -866033058 | 3428934238 | [E66](#e66) | [E05](#e05) |

这四对先由同一配置中的写入与消费关系定位，再检验算法。单路Java31、BKDR131、DJB2、DJB2-XOR、FNV-1a、CRC32（按32位统一比较）均不能复现这组对应关系。双累加器候选四对全部匹配；随后在活动计数、Modifier命名参数及其他字段中独立验证，不把遍历字符串匹配数量当作全量语义证明。

**事实：**下述候选与公开Mono源码的`LegacyStringGetHashCode`核心算法一致；这只给出算法对照来源，**不证明HSR正在调用Mono函数**，更不证明任意现代`.NET String.GetHashCode()`稳定。[Mono String.cs源码](https://raw.githubusercontent.com/mono/mono/main/mcs/class/corlib/ReferenceSources/String.cs)；[Microsoft历史String实现](https://raw.githubusercontent.com/microsoft/referencesource/main/mscorlib/system/string.cs)。两份源码均于调查日通过7890代理取得；Microsoft文件含平台分支，不能把所有分支统称为同一算法。

算法候选（本地已验证名称都是无NUL的ASCII；非ASCII／NUL边界没有独立HSR对应样本）：

```text
a = b = 5381
按UTF-16代码单元交替处理字符串：
  偶数位置：a = ((a * 33) XOR c) mod 2^32
  奇数位置：b = ((b * 33) XOR c) mod 2^32
u = (a + b * 1566083941) mod 2^32
若u >= 2^31，则序列化有符号值为u - 2^32
```

在验证后，仅采集上述4,210个相关JSON中的已有键名和字符串值（非空、长度≤200），共检验6,284,709个字符串**出现位置**，不是不同字符串数；其中7,673个消费哈希存在至少一个名称候选。匹配集合中没有发现不同候选字符串对应同一消费哈希。范围未覆盖所有无动态字段的文件或所有可能字符串，不声明算法无碰撞，也不进行盲目枚举。

独立名称例：`_LifeCount → 11763320`与自读改写一致；`MDF_HealPercentage → 2054951994`与AddModifier参数及HealHP读取一致；`#Skill01_P1_DamagePercentage → -1126825319`出现在显式`FromDynamicKey`中，并与三个Skill01参数声明吻合。名称只作辅助，槽来源仍以配置链为准。

### 7.3 TextMap与动态哈希分开

本地README只声明新的TextMap哈希采用xxHash，没有说明DynamicKey算法。[E67](#e67) 动态槽在本次观察中是32位有符号数字；SkillDesc等TextMap引用常为64位数。上述动态名称候选无需TextMap哈希算法，也没有把xxHash结论迁移到DynamicKey。

例如`-1126825319`对应无符号`3168141977`，二者表示同一32位模式，不能当作不同槽。Python无限精度整数需显式取32位模后再转有符号；不能依赖宿主语言默认哈希。不同版本、Unicode、名称大小写和碰撞处理仍应作为未验证边界。

## 8. 哈希1659254037：名称已恢复，数值绑定未闭合

### 8.1 本次新增证据

**事实：**候选算法计算`Stance_One`得到`1659254037`。更强的独立配置关系是：彦卿GridFight子能力调用参数字典中，键`Stance_One`的值正是`AQAR`读取`1659254037`；子能力随后把同一哈希用作`AttackProperty.StanceValue`。这是显式“调用参数名称 ↔ 数字输入”的关系，而非只靠含有Stance的名称猜测。[E68](#e68) [E69](#e69)

```json
"Stance_One": {
  "IsDynamic": true,
  "PostfixExpr": {"OpCodes":"AQAR","FixedValues":[],"DynamicHashes":[1659254037]}
}
```

**事实：**阿格莱雅Ability还包含带`{Stance_One} / {Stance_Spread}`的调试消息。它只佐证运行时名称的使用，不证明日志插值值或注入来源。[E70](#e70) [E71](#e71)

### 8.2 搜索结果与停止位置

完整数字搜索在Config中得到850个表达式引用位置、191个文件，其中ConfigAbility807、Activity43。所有命中均为`DynamicHashes`数组值，没有发现以字符串`"1659254037"`为键的声明；ExcelOutput未命中。三个角色自身的Floats均无此键；全局`GlobalAliasLookup.Floats`是空字典。[E72](#e72)

另有`SetDynamicValueBySkillStanceValue`任务，指定`SkillName`、`KeyOfStanceOne / All / Spread`与读取目标，说明配置具备“从技能读取不同削韧分量并写入命名槽”的机制描述。然而这些实例不是三个早期普攻的调用路径，也没有编码“从哪一个Excel字段取值”的实现。仅用于定位缺口，不把它移植为普攻已经存在的注入任务。[E73](#e73)

### 8.3 尚缺的注入契约

三个一级技能都给`ShowStanceList=[30,0,0]`、`StanceDamageDisplay=10`，并给元素`StanceDamageType`。这些数字与命名角色相容，但仍没有显式引用或可排除其他解释的实测；本报告**不选择30或10作为实际槽值**。

所缺内容已定位为：

| 契约项 | 已知 | 未知 |
|---|---|---|
| 键身份 | `Stance_One / 1659254037`，强支持 | 名称是否有跨版本规范／同名冲突处理 |
| 提供者 | 消费者在普攻Phase02；其他调用能显式传同名参数 | 早期角色技能入口或宿主哪个步骤提供这个键 |
| 源记录 | 所选角色、Skill01、技能记录可识别 | `ShowStanceList[0]`、显示值、内部技能属性或其他来源的确切桥梁 |
| 数值单位 | 普攻把结果作为StanceValue输入 | 内部韧性单位、显示单位转换、是否经技能修正 |
| 所属环境 | 必须对当前技能调用解析；不能设为全角色常量 | 角色／Skill／Ability容器中的存放与遮蔽规则 |
| 传播与更新 | 显式TriggerAbility传递同名参数有实例 | 普攻Phase01到Phase02的隐式继承、注入时机和快照边界 |

**结论属于任务允许的C：仍未完全绑定，但已定位。**本次把“匿名韧性哈希”推进为“名为Stance_One的技能输入”，还没有达到A的确切数值绑定，也没有足够行为实验支持B的可靠数值推断。

## 9. 求值时机：支持消费时环境，保留局部快照

### 9.1 修改后消费的三个约束

1. **条件赋值后参数消费。**三月七战技对`_Tree02_LifeTimeAdd`分支赋技能树参数或0，后续`LifeTime`表达式读取该槽，再与基础寿命组合；Rank06局部值也是先分支赋值，再以参数传给Modifier。若全Ability表达式在创建时只求值一次，分支赋值不能影响这些后续输入。[E74](#e74) [E04](#e04)
2. **循环中的自读改写。**活动三月七配置的`ConditionLoopExecuteTaskList`检查`Skill11_HitCount`与上限，每次任务再用`D0 F0 02`写回同一槽（哈希510980642）。若每轮读取固定初始值，计数不能达到配置给出的终止阈值。该活动用例只用于求值时机约束。[E75](#e75)
3. **回调中的变动状态。**`_LifeCount`增加时选择不同1～4分支；消失回调读取该槽并执行减1候选。多个回调共享命名计数，需要消费时可观察到更新。[E06](#e06) [E07](#e07)

上述都是静态配置对执行模型的约束，未实测任务数组顺序、循环默认行为或事件同步。**推断，强支持：**至少可变槽的求值不能统一冻结在Ability创建时。

### 9.2 模板与Modifier的边界

同一活动模板先把`SwordIndex`设0，再在`Retarget`任务中自增并按1、2等选择不同效果；这是模板／目标重入中的当前环境需求。[E76](#e76) [E77](#e77)

三月七`AddModifier.DynamicValues.MDF_HealPercentage`读取Ability局部值，Modifier回调再读取`2054951994`。配置证明有传值边界，不能证明它是调用时求值后拷贝、保存表达式再求值，还是继承环境读取。SkillParam也可能在技能等级选择时绑定一次，而属性查询槽在相应写入任务时刷新。

因此，应把“表达式何时执行”和“某个槽何时刷新”分开。未来研究原型需要消费位置的当前环境及参数绑定边界；不能把所有槽都持续自动重算，也不能把所有表达式都全局快照。三月七普攻在`OnProjectileHit`内消费数值，丹恒／阿兰在伤害任务处消费；投射物发射时或命中时创建输入快照尚未确定。

## 10. 三个普攻的数值输入契约

**假设：**角色基础普攻，Level=1，无额外装备或外部Modifier影响；丹恒未激活PointB3。该假设只用于隔离输入研究，不代表合法配装或完整角色伤害。丹恒条件参数另列。Phase01的相机子能力在三个对应Camera文件中均未发现PostfixExpr，数值消费者主要在Phase02；未把整个被动、星魂或外部Modifier事件图纳入基础链。

表中的`S`专指尚未绑定的`Stance_One`输入，不能赋成显示数字。`.15 / .35`是受支持算术模型下的表达式结果候选，未声称已计算最终伤害。元素、任务默认公式和实体状态是伤害任务的其他环境要求，本阶段不重建它们。


### 10.1 丹恒



| 语义输入 | 哈希／字段 | 声明 | 数值来源 | 结果／输入候选 | 消费者证据 | 置信度 |
|---|---|---|---|---|---|---|
| Attacker_AllDamageTypeAddedRatio（条件） | 2003839773 | {"Type":"SkillTreeParam","TriggerKey":"PointB3","Index":0} | ExcelOutput/AvatarSkillTreeConfig.json: /89/ParamList/0/Value = 0.4 | 0.4 | [E78](#e78) | 事实：PointB3参数；强支持：加载解释 |
| DamagePercentage | -1126825319 | {"Type":"SkillParam","TriggerKey":"Skill01","Index":0} | ExcelOutput/AvatarSkillConfig.json: /2/ParamList/0/Value = 0.5 | 0.5 | [E01](#e01) | 事实：绑定与源值；强支持：加载解释 |
| StanceValue | 1659254037 | 本地无数值声明；Stance_One名称强支持 | 宿主技能上下文，桥梁未证实 | S | [E32](#e32) | 强支持：名称和输入角色；未知：来源数值 |
| DamagePercentage | -1126825319 | {"Type":"SkillParam","TriggerKey":"Skill01","Index":0} | ExcelOutput/AvatarSkillConfig.json: /2/ParamList/0/Value = 0.5 | 0.5 | [E79](#e79) | 事实：绑定与源值；强支持：加载解释 |
| StanceValue | 1659254037 | 本地无数值声明；Stance_One名称强支持 | 宿主技能上下文，桥梁未证实 | S | [E80](#e80) | 强支持：名称和输入角色；未知：来源数值 |
| HitSplitRatio | 直接字段 | 字面值 | /AbilityList/1/OnStart/2/AttackProperty/HitSplitRatio/FixedValue/Value | 0.45 | [E81](#e81) | 事实 |
| SPHitRatio | 直接字段 | 字面值 | /AbilityList/1/OnStart/2/AttackProperty/SPHitRatio/FixedValue/Value | 1 | [E82](#e82) | 事实 |
| HitSplitRatio | 直接字段 | 字面值 | /AbilityList/1/OnStart/4/AttackProperty/HitSplitRatio/FixedValue/Value | 0.55 | [E83](#e83) | 事实 |
| SPHitRatio | 直接字段 | 字面值 | /AbilityList/1/OnStart/4/AttackProperty/SPHitRatio/FixedValue/Value | 1 | [E84](#e84) | 事实 |


丹恒两段均读取倍率0.5与S，直接HitSplitRatio分别0.45、0.55，SPHitRatio均为1。只在PointB3激活且目标带STAT_SpeedDown时消费0.4参数。不能把倍率0.5重复相加当作总倍率1.0；HitSplitRatio如何作用于伤害、削韧与其他结算仍是运行时语义。

### 10.2 三月七



| 语义输入 | 哈希／字段 | 声明 | 数值来源 | 结果／输入候选 | 消费者证据 | 置信度 |
|---|---|---|---|---|---|---|
| DamagePercentage | -1126825319 | {"Type":"SkillParam","TriggerKey":"Skill01","Index":0} | ExcelOutput/AvatarSkillConfig.json: /3983/ParamList/0/Value = 0.5 | 0.5 | [E85](#e85) | 事实：绑定与源值；强支持：加载解释 |
| StanceValue | 1659254037 | 本地无数值声明；Stance_One名称强支持 | 宿主技能上下文，桥梁未证实 | S | [E86](#e86) | 强支持：名称和输入角色；未知：来源数值 |
| HitSplitRatio | 省略字段 | 无 | /AbilityList/1/OnStart/4/OnProjectileHit/0/AttackProperty | 未知默认 | [E87](#e87) | 未知：省略字段默认 |
| SPHitRatio | 直接字段 | 字面值 | /AbilityList/1/OnStart/4/OnProjectileHit/0/AttackProperty/SPHitRatio/FixedValue/Value | 1 | [E88](#e88) | 事实 |


三月七投射物命中回调读取倍率0.5与S，SPHitRatio=1；HitSplitRatio字段缺席。当前仅一个伤害节点，没有足够证据把缺席字段的运行时默认值定为1。

### 10.3 阿兰



| 语义输入 | 哈希／字段 | 声明 | 数值来源 | 结果／输入候选 | 消费者证据 | 置信度 |
|---|---|---|---|---|---|---|
| DamagePercentage | -1126825319 | {"Type":"SkillParam","TriggerKey":"Skill01","Index":0} | ExcelOutput/AvatarSkillConfig.json: /150/ParamList/0/Value = 0.5 | 0.15 | [E03](#e03) | 事实：绑定与源值；强支持：加载解释及乘法 |
| StanceValue | 1659254037 | 本地无数值声明；Stance_One名称强支持 | 宿主技能上下文，桥梁未证实 | S × 0.3 | [E89](#e89) | 强支持：名称和输入角色；未知：来源数值 |
| DamagePercentage | -1126825319 | {"Type":"SkillParam","TriggerKey":"Skill01","Index":0} | ExcelOutput/AvatarSkillConfig.json: /150/ParamList/0/Value = 0.5 | 0.35 | [E90](#e90) | 事实：绑定与源值；强支持：加载解释及乘法 |
| StanceValue | 1659254037 | 本地无数值声明；Stance_One名称强支持 | 宿主技能上下文，桥梁未证实 | S × 0.7 | [E91](#e91) | 强支持：名称和输入角色；未知：来源数值 |
| HitSplitRatio | 省略字段 | 无 | /AbilityList/1/OnStart/3/AttackProperty | 未知默认 | [E92](#e92) | 未知：省略字段默认 |
| SPHitRatio | 直接字段 | 字面值 | /AbilityList/1/OnStart/3/AttackProperty/SPHitRatio/FixedValue/Value | 0.3 | [E93](#e93) | 事实 |
| HitSplitRatio | 省略字段 | 无 | /AbilityList/1/OnStart/5/AttackProperty | 未知默认 | [E94](#e94) | 未知：省略字段默认 |
| SPHitRatio | 直接字段 | 字面值 | /AbilityList/1/OnStart/5/AttackProperty/SPHitRatio/FixedValue/Value | 0.7 | [E95](#e95) | 事实 |


阿兰两段表达式分别给0.5×0.3=0.15与0.5×0.7=0.35，StanceValue相应为S×0.3与S×0.7，SPHitRatio直接为0.3、0.7；两段HitSplitRatio字段均缺席。不要再套丹恒的分段字段模型，否则可能重复分摊。

三条基础链共11个PostfixExpr消费者：丹恒5个（含条件Modifier回调）、三月七2个、阿兰4个；每个本例表达式只消费一个DynamicHash，均在动态CSV中逐项追踪。直接字段7项，省略字段3项，另有4个名称哈希独立核查条目，CSV共25行。

一个最小研究环境至少要提供：当前角色及已选Skill01的参数记录、倍率槽、Stance_One提供者、直接字段及省略字段策略、消费位置的环境身份。丹恒条件分支另需PointB3激活状态、技能树参数与目标状态。这是输入清单，不是新的公共API设计，也不是完整DamageByAttackProperty执行规范。

## 11. 剩余未知：三类分别登记

| 类别 | 缺口 | 已恢复部分 | 对最小普攻的影响 |
|---|---|---|---|
| 编码未知 | 结果字节精确语义、空栈、类型／精度、比较映射、聚合结构算法 | 两种加载、代际末字节、算术候选和栈结构 | 单加载可研究；不能泛化为全VM |
| 编码／绑定未知 | 调用对象类型、注册表和函数具体行为 | 参数数加可调用对象的结构获强支持；8种名称候选与调用位置吻合 | 不阻塞三个基础普攻的表达式子集，但泛用环境不能只存数值 |
| 绑定未知 | Stance_One对应哪个技能字段与内部单位 | 名称、消费字段、显式调用参数与可能提供机制 | 阻断真实普攻削韧输入 |
| 绑定未知 | 作用域遮蔽、缺失槽行为、等级修正、旧式参数选择 | ReadInfo桥梁和显式Scope实例 | 原型需明确夹具；不能默认零 |
| 运行时语义未知 | 任务消费、投射物、模板绑定和Modifier传值的具体时点 | 可变槽需要消费时可见当前状态 | 不能声称精确快照兼容 |
| 运行时语义未知 | HitSplitRatio缺席默认及其与表达式分段的组合 | 三角色的直接字段差异 | 阿兰与三月七默认行为未闭合 |
| 运行时语义未知 | 配置活跃性及旧／新格式选择 | 快照中两代文件与成对结构变化 | 旧式不能自动作为活跃4.6规范 |

这些缺口不统一归成“缺少运行时”。例如Stance_One是绑定问题，不能靠恢复更多比较操作码解决；空栈返回是编码／执行问题，不能靠给技能字段配数字解决。

## 12. 对未来表达式研究原型的意义与十一问回答

本次未创建解释器或选择技术栈。研究原型可以限定为明确代际、非空、索引合法的单加载与受支持乘法样本，由夹具提供已知SkillParam数值；未知输入应明确失败或保持符号输入，不应静默补0、补显示值或调用宿主默认字符串哈希。扩展到调用结构时，环境需要区分数值与可调用对象；不能仅因声明容器叫Floats就让所有哈希读取都返回浮点数。

| 任务要求的问题 | 独立回答 |
|---|---|
| 1. 能否证明是后缀／栈格式？ | 操作数先加载、独立组合输入和71,520个非空样本的单结果约束共同强支持；没有引擎运行验证，不把统计吻合称为完整规范证明 |
| 2. 当前00与01是什么意思？ | 强支持两字节加载，后字节为索引：00读取FixedValues[index].Value，01读取DynamicHashes[index]对应环境值 |
| 3. AQAR中的11最可能是什么，置信度？ | 强支持结束／产生结果；AQAR单加载子集可给最小规范。精确return实现、空栈和错误行为未知 |
| 4. 旧数据为什么用AQAK／0A？ | 旧编码代际的结果位置使用0A，成对配置还显示其他编号变化；具体历史原因和切换版本未知，枚举扩展／重排仅是假设 |
| 5. 新旧schema共存吗？ | 文件层面明确共存：611旧式、70,913当前式节点，Values与Floats声明结构也共存；运行时同时活跃未知 |
| 6. 技能参数怎样成为DynamicHash值？ | 当前角色的Floats[-1126825319].ReadInfo指定SkillParam、Skill01、0，经角色SkillList与技能触发键关联到当前等级记录ParamList[0]，三个一级样本为0.5 |
| 7. 有哪些动态来源？ | 静态字面量／调用参数、技能装备等参数、属性和运行时查询、可变局部槽、Modifier局部槽、模板／子能力传参、内建数值及可调用对象；来源与作用域是两条轴 |
| 8. 1659254037解析了吗？ | 名称Stance_One有算法与显式参数传递的强支持；早期普攻的确切数值绑定没有解析，结论为C“未闭合但已定位” |
| 9. 究竟缺哪个注入契约？ | 已选技能记录／内部技能属性如何生成Stance_One，单位／修正是什么，在哪个Skill或Ability环境注入，并如何传到Phase02；未选择显示30或10 |
| 10. 表达式何时求值？ | 变更后读取与循环支持消费时使用可观察当前值，反对全Ability创建时一次求值；参数绑定、子能力和Modifier的局部快照边界仍未知 |
| 11. 能否开始最小表达式运行时原型？ | 可以用明确夹具验证加载及受支持乘法子集，并提供已知倍率0.5；不能宣称真实普攻数值输入已全部齐备，Stance_One、默认分段和精确时点仍需外部契约 |

没有用部分恢复结果重新宣称全战斗系统信息完备；上述结论只覆盖选定表达式输入。

## 13. 唯一推荐的下一调查

**只调查「早期Skill01入口的Stance_One注入边界」**：围绕三个已固定普攻，寻找宿主技能属性读取／绑定资料，或设计能区分候选技能字段和单位的最小机制实验，证明哪个源值进入1659254037、何时注入及如何传入Phase02。优先核查已有`SetDynamicValueBySkillStanceValue`所访问的技能属性与早期入口隐式绑定之间的关系。

完成标准是一条可复核的“具体源字段／内部属性 → 单位与修正 → Stance_One槽 → Phase02消费者”链，至少两角色一致，并保留不能解释的反例。只恢复名称、观察显示数字或假定30不算完成。这个缺口直接阻断最小普攻的削韧数值，也是目前定位最明确、最值得定向补证的下一项；不扩展为完整伤害或行动调度研究。

## 附录 A：外部资料与访问限制

所有外部HTTP／HTTPS请求都显式使用`http://127.0.0.1:7890`代理，没有尝试直连绕过。调查日期为2026-10-06。

| 线索／来源 | 本次访问情况 | 可以用于什么 |
|---|---|---|
| Transparent的2024年Luogu“颓废记录” | `.com.cn`地址重定向循环；`.com`用户页403、旧博客候选路径返回503内容；文章搜索与用户搜索可访问，用户搜索确认Transparent账号，但未取得目标文章正文与确定文章ID | 标题、年份和旧opcode说法只作为任务提供的历史假设；没有独立确认发布日期、精确游戏版本、作者原文或历史完整操作表 |
| Luogu站内搜索 | 对标题、PostfixExpr与崩坏关键词尝试检索；未定位目标原文。搜索引擎还返回无关结果／验证页面 | 仅说明检索限制，不引用搜索结果作字节语义证据 |
| Mono `String.cs` | 成功获取，找到LegacyStringGetHashCode | 算法候选的具体源码对照；HSR匹配由本地配置独立检验 |
| Microsoft历史 `String.cs` | 成功获取，找到对应双累加器分支及平台分支 | 提醒该算法不是所有.NET平台默认GetHashCode的统一规范 |

因此，本报告没有把未读到的“颓废记录”当作已查阅来源。`AQAK`和旧式变化的结论全部可以由本地4.6快照中的旧文件复现；2024的因果解释仍未知。外部算法资料不证明战斗运行时实现。

## 附录 B：本地证据位置

以下文件相对固定提交的数据仓库；JSON Pointer按本快照核查，Excel数组下标同时由正文主键与等级限定。所有表项在生成时实际解析验证。

| 编号 | 文件 | JSON Pointer | 对象／说明 |
|---|---|---|---|
| <a id="e01"></a>E01 | [Config/ConfigAbility/Avatar/Avatar_DanHeng_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_DanHeng_00_Ability.json) | /AbilityList/1/OnStart/2/AttackProperty/DamagePercentage/PostfixExpr | 丹恒一级普攻倍率消费者 |
| <a id="e02"></a>E02 | [Config/ConfigAbility/BattleEventAbility.json](../../../../../TurnBasedGameData/Config/ConfigAbility/BattleEventAbility.json) | /AbilityList/0/Modifiers/Modifier_BattleEventAbility_Challenge_Xianzhou_01/_CallbackList/0/CallbackConfig/0/SuccessTaskList/1/TaskList/0/SummonMonsterDataList/0/MonsterID/PostfixExpr | 单固定值样本：2022010 |
| <a id="e03"></a>E03 | [Config/ConfigAbility/Avatar/Avatar_Arlan_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Arlan_00_Ability.json) | /AbilityList/1/OnStart/3/AttackProperty/DamagePercentage/PostfixExpr | 动态倍率与0.3组合 |
| <a id="e04"></a>E04 | [Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json) | /AbilityList/3/OnStart/7/SuccessTaskList/0/LifeTime/PostfixExpr | 基础持续参数与局部增量组合 |
| <a id="e05"></a>E05 | [Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json) | /AbilityList/10/Modifiers/MAvatar_March7th_00_Rank02_Shield_pre/_CallbackList/0/CallbackConfig/0/SuccessTaskList/1/TaskList/0/DynamicValues/MDF_ShieldValue/PostfixExpr | 独立乘加输入结构 |
| <a id="e06"></a>E06 | [Config/ConfigAbility/Activity/ActivitySummon/ActivitySummon_Junk_BattleEvent_01_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Activity/ActivitySummon/ActivitySummon_Junk_BattleEvent_01_Ability.json) | /AbilityList/5/OnStart/4 | _LifeCount读改写及随后1～4阈值分支 |
| <a id="e07"></a>E07 | [Config/ConfigAbility/Activity/ActivitySummon/ActivitySummon_Junk_BattleEvent_01_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Activity/ActivitySummon/ActivitySummon_Junk_BattleEvent_01_Ability.json) | /GlobalModifiers/Junk_BattleEvent_01_AddLife_01/_CallbackList/1/CallbackConfig/0 | _LifeCount回调减量候选 |
| <a id="e08"></a>E08 | [Config/ConfigCharacter/Avatar/Avatar_Mar_7th_00_Config.json](../../../../../TurnBasedGameData/Config/ConfigCharacter/Avatar/Avatar_Mar_7th_00_Config.json) | /DynamicValues/Floats/-943382035 |  |
| <a id="e09"></a>E09 | [Config/ConfigCharacter/Avatar/Avatar_Mar_7th_00_Config.json](../../../../../TurnBasedGameData/Config/ConfigCharacter/Avatar/Avatar_Mar_7th_00_Config.json) | /DynamicValues/Floats/258166872 |  |
| <a id="e10"></a>E10 | [ExcelOutput/AvatarRankConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarRankConfig.json) | /1 | RankID=100102；仅用于约束操作码候选 |
| <a id="e11"></a>E11 | [Config/Activity/RtBattle/Ability/SkillTree/RtBattleSkillTree_Advance.json](../../../../../TurnBasedGameData/Config/Activity/RtBattle/Ability/SkillTree/RtBattleSkillTree_Advance.json) | /AbilityList/1/Modifiers/RTM_SkillTree_AdvancedTree_Point2/OnAbilityPropertyChange/0/OnChange | 先查询HP／MaxHP再组合 |
| <a id="e12"></a>E12 | [Config/ConfigAbility/Monster/Monster_W4_DawnsEye_01_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_W4_DawnsEye_01_Ability.json) | /GlobalModifiers/Modifier_Monster_W4_DawnsEye_01_WheaterRognarokTotalDamage/_CallbackList/0/CallbackConfig/4/Config/ShowWarning/PostfixExpr |  |
| <a id="e13"></a>E13 | [Config/Activity/RtBattle/Ability/Avatar/RtBattleAvatar_Background_Acheron_00_Ability.json](../../../../../TurnBasedGameData/Config/Activity/RtBattle/Ability/Avatar/RtBattleAvatar_Background_Acheron_00_Ability.json) | /AbilityList/0/OnStart/13/SuccessTaskList/1/TaskList/1/Value/PostfixExpr |  |
| <a id="e14"></a>E14 | [Config/Gameplays/LittleGame/FiveDim/Level/Version_410/Map_B101/B101_Area02_Xianzhou01.json](../../../../../TurnBasedGameData/Config/Gameplays/LittleGame/FiveDim/Level/Version_410/Map_B101/B101_Area02_Xianzhou01.json) | /Entities/63/Components/5/ReceiverItems/0/Actions/2/Value/PostfixExpr |  |
| <a id="e15"></a>E15 | [Config/ConfigAbility/BattleEvent/Chess_01_Definitions.json](../../../../../TurnBasedGameData/Config/ConfigAbility/BattleEvent/Chess_01_Definitions.json) | 根对象／文本文件 | 旧式表达式13个 |
| <a id="e16"></a>E16 | [Config/ConfigAbility/BattleEvent/Chess_02_Groups.json](../../../../../TurnBasedGameData/Config/ConfigAbility/BattleEvent/Chess_02_Groups.json) | 根对象／文本文件 | 旧式表达式10个 |
| <a id="e17"></a>E17 | [Config/ConfigAbility/BattleEvent/Chess_03_Paths.json](../../../../../TurnBasedGameData/Config/ConfigAbility/BattleEvent/Chess_03_Paths.json) | 根对象／文本文件 | 旧式表达式5个 |
| <a id="e18"></a>E18 | [Config/ConfigAbility/EquipmemtAbility.json](../../../../../TurnBasedGameData/Config/ConfigAbility/EquipmemtAbility.json) | 根对象／文本文件 | 旧式表达式422个 |
| <a id="e19"></a>E19 | [Config/ConfigAbility/RelicAbility.json](../../../../../TurnBasedGameData/Config/ConfigAbility/RelicAbility.json) | 根对象／文本文件 | 旧式表达式150个 |
| <a id="e20"></a>E20 | [Config/ConfigGlobalTaskListTemplate/GlobalTaskListTemplate_Chess.json](../../../../../TurnBasedGameData/Config/ConfigGlobalTaskListTemplate/GlobalTaskListTemplate_Chess.json) | 根对象／文本文件 | 旧式表达式11个 |
| <a id="e21"></a>E21 | [Config/ConfigAbility/EquipmemtAbility.json](../../../../../TurnBasedGameData/Config/ConfigAbility/EquipmemtAbility.json) | /AbilityList/1/DynamicValues/Values/-1330896030 |  |
| <a id="e22"></a>E22 | [Config/ConfigAbility/Equip/EquipmemtAbility.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Equip/EquipmemtAbility.json) | /AbilityList/1/DynamicValues/Floats/-1330896030 |  |
| <a id="e23"></a>E23 | [Config/ConfigAbility/EquipmemtAbility.json](../../../../../TurnBasedGameData/Config/ConfigAbility/EquipmemtAbility.json) | /AbilityList/16/Modifiers/MEquip_20015_Main/_CallbackList/0/CallbackConfig/0/SuccessTaskList/0/NormalizedValue/PostfixExpr |  |
| <a id="e24"></a>E24 | [Config/ConfigAbility/Equip/EquipmemtAbility.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Equip/EquipmemtAbility.json) | /AbilityList/16/Modifiers/MEquip_20015_Main/_CallbackList/0/CallbackConfig/0/SuccessTaskList/0/NormalizedValue/PostfixExpr |  |
| <a id="e25"></a>E25 | [Config/ConfigAbility/EquipmemtAbility.json](../../../../../TurnBasedGameData/Config/ConfigAbility/EquipmemtAbility.json) | /AbilityList/99/Modifiers/MEquip_21039_Main/OnAbilityPropertyChange/0/Ranges/0/OnChange/1/Value/PostfixExpr |  |
| <a id="e26"></a>E26 | [Config/ConfigAbility/Equip/EquipmemtAbility.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Equip/EquipmemtAbility.json) | /AbilityList/61/Modifiers/MEquip_21039_Main/OnAbilityPropertyChange/0/Ranges/0/OnChange/1/Value/PostfixExpr |  |
| <a id="e27"></a>E27 | [Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json) | /AbilityList/3/OnStart/7/FailedTaskList/0/DynamicValues/MDF_AggroUp |  |
| <a id="e28"></a>E28 | [Config/ConfigCharacter/Avatar/Avatar_DanHeng_00_Config.json](../../../../../TurnBasedGameData/Config/ConfigCharacter/Avatar/Avatar_DanHeng_00_Config.json) | /DynamicValues/Floats/-1126825319 |  |
| <a id="e29"></a>E29 | [Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json) | /AbilityList/3/OnStart/3 |  |
| <a id="e30"></a>E30 | [Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json) | /AbilityList/3/OnStart/7/SuccessTaskList/0/DynamicValues/MDF_HealPercentage |  |
| <a id="e31"></a>E31 | [Config/ConfigAbility/BattleEvent/GridFight/3.5/AvatarAbility/BattleEvent_GridFight_Yanqing_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/BattleEvent/GridFight/3.5/AvatarAbility/BattleEvent_GridFight_Yanqing_00_Ability.json) | /AbilityList/2/OnStart/5 |  |
| <a id="e32"></a>E32 | [Config/ConfigAbility/Avatar/Avatar_DanHeng_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_DanHeng_00_Ability.json) | /AbilityList/1/OnStart/2/AttackProperty/StanceValue/PostfixExpr |  |
| <a id="e33"></a>E33 | [Config/ConfigAbility/Equip/Equip30.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Equip/Equip30.json) | /AbilityList/0/DynamicValues/Floats/1969897590 |  |
| <a id="e34"></a>E34 | [Config/ConfigCharacter/Avatar/Avatar_DanHeng_00_Config.json](../../../../../TurnBasedGameData/Config/ConfigCharacter/Avatar/Avatar_DanHeng_00_Config.json) | /DynamicValues/Floats/2003839773 |  |
| <a id="e35"></a>E35 | [Config/ConfigAbility/BattleEventAbility.json](../../../../../TurnBasedGameData/Config/ConfigAbility/BattleEventAbility.json) | /AbilityList/0/DynamicValues/Floats/-142090201 |  |
| <a id="e36"></a>E36 | [Config/ConfigAbility/StageBattleEventAbility.json](../../../../../TurnBasedGameData/Config/ConfigAbility/StageBattleEventAbility.json) | /GlobalModifiers/TurnEventMDF_AddDamage/DynamicValues/Floats/284336111 |  |
| <a id="e37"></a>E37 | [Config/ConfigAbility/Activity/Activity_FateRin_Card_Ability_Archer.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Activity/Activity_FateRin_Card_Ability_Archer.json) | /AbilityList/1/DynamicValues/Floats/-278894630 |  |
| <a id="e38"></a>E38 | [Config/ConfigCharacter/Avatar/Avatar_Mar_7th_00_Config.json](../../../../../TurnBasedGameData/Config/ConfigCharacter/Avatar/Avatar_Mar_7th_00_Config.json) | /DynamicValues/Floats/-866033058 |  |
| <a id="e39"></a>E39 | [Config/ConfigAbility/Avatar/Avatar_Arlan_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Arlan_00_Ability.json) | /AbilityList/7/Modifiers/MAvatar_Arlan_00_PassiveSkill_UnDead/_CallbackList/0/CallbackConfig/0 |  |
| <a id="e40"></a>E40 | [Config/Activity/RtBattle/Ability/Avatar/RtBattleAvatar_Aventurine_00_Ability.json](../../../../../TurnBasedGameData/Config/Activity/RtBattle/Ability/Avatar/RtBattleAvatar_Aventurine_00_Ability.json) | /AbilityList/1/Modifiers/RTMAvatar_Aventurine_Skill02_BounceCoin/_CallbackList/0/CallbackConfig/0/ELGMGKGMCCM/1/SuccessTaskList/0/TaskList/0 |  |
| <a id="e41"></a>E41 | [Config/ConfigAbility/Monster/Monster_W1_Bronya_00_Ability_IF_02.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_W1_Bronya_00_Ability_IF_02.json) | /GlobalModifiers/MMonster_W1_Bronya_00_IF_02_EnhancePerTurn/_CallbackList/1/CallbackConfig/0 |  |
| <a id="e42"></a>E42 | [Config/Activity/RtBattle/Ability/Monster/RtBattleMonster_W4_Theoroi_00_Ability.json](../../../../../TurnBasedGameData/Config/Activity/RtBattle/Ability/Monster/RtBattleMonster_W4_Theoroi_00_Ability.json) | /AbilityList/6/OnStart/26 |  |
| <a id="e43"></a>E43 | [Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json) | /AbilityList/7/Modifiers/MAvatar_March7th_00_Passive/_CallbackList/0/CallbackConfig/1/SuccessTaskList/1 |  |
| <a id="e44"></a>E44 | [Config/Activity/RtBattle/Ability/Monster/RtBattleMonster_W2_Abomi04_00_Ability.json](../../../../../TurnBasedGameData/Config/Activity/RtBattle/Ability/Monster/RtBattleMonster_W2_Abomi04_00_Ability.json) | /AbilityList/2/OnAbort/0 |  |
| <a id="e45"></a>E45 | [Config/ConfigAbility/Monster/Monster_W1_CocoliaP2_00_IF_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_W1_CocoliaP2_00_IF_Ability.json) | /GlobalModifiers/Monster_W1_CocoliaP2_00_IF_IcePower/_CallbackList/0/CallbackConfig/0/SuccessTaskList/0 |  |
| <a id="e46"></a>E46 | [Config/ConfigAbility/Avatar/Avatar_Boothill_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Boothill_00_Ability.json) | /GlobalModifiers/MAvatar_Boothill_00_SelfModification/_CallbackList/0/CallbackConfig/0 |  |
| <a id="e47"></a>E47 | [Config/ConfigAbility/Avatar/Avatar_Anaxa_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Anaxa_00_Ability.json) | /GlobalTemplates/0/TaskList/0/SuccessTaskList/0/SuccessTaskList/0 |  |
| <a id="e48"></a>E48 | [Config/ConfigAbility/Avatar/Avatar_Evanescia_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Evanescia_00_Ability.json) | /AbilityList/12/Modifiers/MAvatar_Evanescia_00_Passive/_CallbackList/6/CallbackConfig/0/SuccessTaskList/0 |  |
| <a id="e49"></a>E49 | [Config/ConfigAbility/GridFight/3.5/Avatar_GridFight_AglaeaServant_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/GridFight/3.5/Avatar_GridFight_AglaeaServant_00_Ability.json) | /AbilityList/0/Modifiers/MServant_AglaeaServant_Passive/_CallbackList/0/CallbackConfig/0 |  |
| <a id="e50"></a>E50 | [ExcelOutput/AvatarConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarConfig.json) | /1 |  |
| <a id="e51"></a>E51 | [Config/ConfigCharacter/Avatar/Avatar_DanHeng_00_Config.json](../../../../../TurnBasedGameData/Config/ConfigCharacter/Avatar/Avatar_DanHeng_00_Config.json) | /SkillList/0 |  |
| <a id="e52"></a>E52 | [ExcelOutput/AvatarSkillConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarSkillConfig.json) | /2/ParamList/0/Value |  |
| <a id="e53"></a>E53 | [ExcelOutput/AvatarConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarConfig.json) | /0 |  |
| <a id="e54"></a>E54 | [Config/ConfigCharacter/Avatar/Avatar_Mar_7th_00_Config.json](../../../../../TurnBasedGameData/Config/ConfigCharacter/Avatar/Avatar_Mar_7th_00_Config.json) | /SkillList/0 |  |
| <a id="e55"></a>E55 | [Config/ConfigCharacter/Avatar/Avatar_Mar_7th_00_Config.json](../../../../../TurnBasedGameData/Config/ConfigCharacter/Avatar/Avatar_Mar_7th_00_Config.json) | /DynamicValues/Floats/-1126825319 |  |
| <a id="e56"></a>E56 | [ExcelOutput/AvatarSkillConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarSkillConfig.json) | /3983/ParamList/0/Value |  |
| <a id="e57"></a>E57 | [ExcelOutput/AvatarConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarConfig.json) | /6 |  |
| <a id="e58"></a>E58 | [Config/ConfigCharacter/Avatar/Avatar_Arlan_00_Config.json](../../../../../TurnBasedGameData/Config/ConfigCharacter/Avatar/Avatar_Arlan_00_Config.json) | /SkillList/0 |  |
| <a id="e59"></a>E59 | [Config/ConfigCharacter/Avatar/Avatar_Arlan_00_Config.json](../../../../../TurnBasedGameData/Config/ConfigCharacter/Avatar/Avatar_Arlan_00_Config.json) | /DynamicValues/Floats/-1126825319 |  |
| <a id="e60"></a>E60 | [ExcelOutput/AvatarSkillConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarSkillConfig.json) | /150/ParamList/0/Value |  |
| <a id="e61"></a>E61 | [Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json) | /AbilityList/3/OnStart/4/FailedTaskList/0/DynamicKey/Value |  |
| <a id="e62"></a>E62 | [Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json) | /AbilityList/3/OnStart/5/FailedTaskList/0/DynamicKey/Value |  |
| <a id="e63"></a>E63 | [Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json) | /AbilityList/3/OnStart/7/SuccessTaskList/0/DynamicValues/MDF_HealPercentage/PostfixExpr |  |
| <a id="e64"></a>E64 | [Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json) | /AbilityList/3/OnStart/5/FailedTaskList/1/DynamicKey/Value |  |
| <a id="e65"></a>E65 | [Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json) | /AbilityList/3/OnStart/7/SuccessTaskList/0/DynamicValues/MDF_HealValue/PostfixExpr |  |
| <a id="e66"></a>E66 | [Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json) | /AbilityList/3/OnStart/3/DynamicKey |  |
| <a id="e67"></a>E67 | [README.md](../../../../../TurnBasedGameData/README.md) | 根对象／文本文件 | TextMap Hashing段；不是动态哈希规范 |
| <a id="e68"></a>E68 | [Config/ConfigAbility/BattleEvent/GridFight/3.5/AvatarAbility/BattleEvent_GridFight_Yanqing_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/BattleEvent/GridFight/3.5/AvatarAbility/BattleEvent_GridFight_Yanqing_00_Ability.json) | /AbilityList/2/OnStart/5/DynamicValues/Stance_One |  |
| <a id="e69"></a>E69 | [Config/ConfigAbility/BattleEvent/GridFight/3.5/AvatarAbility/BattleEvent_GridFight_Yanqing_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/BattleEvent/GridFight/3.5/AvatarAbility/BattleEvent_GridFight_Yanqing_00_Ability.json) | /AbilityList/3/OnStart/4/AttackProperty/StanceValue/PostfixExpr |  |
| <a id="e70"></a>E70 | [Config/ConfigAbility/Avatar/Avatar_Aglaea_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Aglaea_00_Ability.json) | /AbilityList/7/OnStart/5 | Stance_One调试消息 |
| <a id="e71"></a>E71 | [Config/ConfigAbility/Avatar/Avatar_Aglaea_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Aglaea_00_Ability.json) | /AbilityList/7/OnStart/6 | Stance_Spread调试消息 |
| <a id="e72"></a>E72 | [Config/GlobalConfig/GameCoreConstValue.json](../../../../../TurnBasedGameData/Config/GlobalConfig/GameCoreConstValue.json) | /GlobalAliasLookup/Floats |  |
| <a id="e73"></a>E73 | [Config/ConfigAbility/Avatar/Avatar_HimekoNova_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_HimekoNova_00_Ability.json) | /GlobalTemplates/10/TaskList/4 |  |
| <a id="e74"></a>E74 | [Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json) | /AbilityList/3/OnStart/4 |  |
| <a id="e75"></a>E75 | [Config/ConfigAbility/Activity/Avatar/Avatar_SwordTraining_Mar_7th_10_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Activity/Avatar/Avatar_SwordTraining_Mar_7th_10_Ability.json) | /AbilityList/2/OnStart/1 |  |
| <a id="e76"></a>E76 | [Config/ConfigAbility/Activity/Avatar/Avatar_SwordTraining_Mar_7th_10_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Activity/Avatar/Avatar_SwordTraining_Mar_7th_10_Ability.json) | /AbilityList/10/TaskListTemplate/3/TaskList/0 |  |
| <a id="e77"></a>E77 | [Config/ConfigAbility/Activity/Avatar/Avatar_SwordTraining_Mar_7th_10_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Activity/Avatar/Avatar_SwordTraining_Mar_7th_10_Ability.json) | /AbilityList/10/TaskListTemplate/3/TaskList/1/TaskList/0 |  |
| <a id="e78"></a>E78 | [Config/ConfigAbility/Avatar/Avatar_DanHeng_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_DanHeng_00_Ability.json) | /AbilityList/1/Modifiers/MAvatar_DanHeng_00_Tree03_DamageAddedRatio/_CallbackList/0/CallbackConfig/0/SuccessTaskList/0/Attacker_AllDamageTypeAddedRatio/PostfixExpr |  |
| <a id="e79"></a>E79 | [Config/ConfigAbility/Avatar/Avatar_DanHeng_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_DanHeng_00_Ability.json) | /AbilityList/1/OnStart/4/AttackProperty/DamagePercentage/PostfixExpr |  |
| <a id="e80"></a>E80 | [Config/ConfigAbility/Avatar/Avatar_DanHeng_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_DanHeng_00_Ability.json) | /AbilityList/1/OnStart/4/AttackProperty/StanceValue/PostfixExpr |  |
| <a id="e81"></a>E81 | [Config/ConfigAbility/Avatar/Avatar_DanHeng_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_DanHeng_00_Ability.json) | /AbilityList/1/OnStart/2/AttackProperty/HitSplitRatio/FixedValue/Value |  |
| <a id="e82"></a>E82 | [Config/ConfigAbility/Avatar/Avatar_DanHeng_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_DanHeng_00_Ability.json) | /AbilityList/1/OnStart/2/AttackProperty/SPHitRatio/FixedValue/Value |  |
| <a id="e83"></a>E83 | [Config/ConfigAbility/Avatar/Avatar_DanHeng_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_DanHeng_00_Ability.json) | /AbilityList/1/OnStart/4/AttackProperty/HitSplitRatio/FixedValue/Value |  |
| <a id="e84"></a>E84 | [Config/ConfigAbility/Avatar/Avatar_DanHeng_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_DanHeng_00_Ability.json) | /AbilityList/1/OnStart/4/AttackProperty/SPHitRatio/FixedValue/Value |  |
| <a id="e85"></a>E85 | [Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json) | /AbilityList/1/OnStart/4/OnProjectileHit/0/AttackProperty/DamagePercentage/PostfixExpr |  |
| <a id="e86"></a>E86 | [Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json) | /AbilityList/1/OnStart/4/OnProjectileHit/0/AttackProperty/StanceValue/PostfixExpr |  |
| <a id="e87"></a>E87 | [Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json) | /AbilityList/1/OnStart/4/OnProjectileHit/0/AttackProperty |  |
| <a id="e88"></a>E88 | [Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Mar_7th_00_Ability.json) | /AbilityList/1/OnStart/4/OnProjectileHit/0/AttackProperty/SPHitRatio/FixedValue/Value |  |
| <a id="e89"></a>E89 | [Config/ConfigAbility/Avatar/Avatar_Arlan_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Arlan_00_Ability.json) | /AbilityList/1/OnStart/3/AttackProperty/StanceValue/PostfixExpr |  |
| <a id="e90"></a>E90 | [Config/ConfigAbility/Avatar/Avatar_Arlan_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Arlan_00_Ability.json) | /AbilityList/1/OnStart/5/AttackProperty/DamagePercentage/PostfixExpr |  |
| <a id="e91"></a>E91 | [Config/ConfigAbility/Avatar/Avatar_Arlan_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Arlan_00_Ability.json) | /AbilityList/1/OnStart/5/AttackProperty/StanceValue/PostfixExpr |  |
| <a id="e92"></a>E92 | [Config/ConfigAbility/Avatar/Avatar_Arlan_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Arlan_00_Ability.json) | /AbilityList/1/OnStart/3/AttackProperty |  |
| <a id="e93"></a>E93 | [Config/ConfigAbility/Avatar/Avatar_Arlan_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Arlan_00_Ability.json) | /AbilityList/1/OnStart/3/AttackProperty/SPHitRatio/FixedValue/Value |  |
| <a id="e94"></a>E94 | [Config/ConfigAbility/Avatar/Avatar_Arlan_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Arlan_00_Ability.json) | /AbilityList/1/OnStart/5/AttackProperty |  |
| <a id="e95"></a>E95 | [Config/ConfigAbility/Avatar/Avatar_Arlan_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Arlan_00_Ability.json) | /AbilityList/1/OnStart/5/AttackProperty/SPHitRatio/FixedValue/Value |  |


## 附录 C：复算方法与已保留的失败

由`HSR-Battle-Simulator`根目录执行下列标准库核查，可独立复算全部表达式频次、CSV代表位置和基本结构约束；它只做数据检验，不计算战斗或实现生产VM。数字元数是假设，检验通过不代表算法语义已证实。

```python
import base64, collections, csv, json, pathlib, subprocess
root = pathlib.Path('../TurnBasedGameData')
folder = pathlib.Path('docs/investigations/phase-0-combat-runtime')
paths = subprocess.check_output(
    ['rg', '-l', '--glob', '*.json', '--glob', '!*.layout.json',
     '"PostfixExpr"', 'Config', 'ExcelOutput'],
    cwd=root, text=True, encoding='utf-8').splitlines()
def walk(x, p=''):
    if isinstance(x, dict):
        if p.endswith('/PostfixExpr'): yield p, x
        for k, v in x.items():
            yield from walk(v, p+'/'+k.replace('~', '~0').replace('/', '~1'))
    elif isinstance(x, list):
        for i, v in enumerate(x): yield from walk(v, p+'/'+str(i))
def value_at(f, p):
    x = json.loads((root/f).read_text(encoding='utf-8-sig'))
    for k in p.strip('/').split('/') if p else []:
        k = k.replace('~1', '/').replace('~0', '~')
        x = x[int(k)] if isinstance(x, list) else x[k]
    return x
freq, files, ability_freq = collections.Counter(), {}, collections.Counter()
ends = collections.Counter(); failed = []; nodes = 0
for f in paths:
    f = pathlib.PureWindowsPath(f).as_posix()
    obj = json.loads((root/f).read_text(encoding='utf-8-sig'))
    for pointer, e in walk(obj):
        code = e['OpCodes']; bs = base64.b64decode(code, validate=True)
        assert set(e) == {'OpCodes', 'FixedValues', 'DynamicHashes'}
        nodes += 1; freq[code] += 1; files.setdefault(code, set()).add(f)
        if f.startswith('Config/ConfigAbility/'): ability_freq[code] += 1
        ends[bs[-1]] += 1
        old = bs[-1] == 10; end = 10 if old else 17
        call = 9 if old else 16; i = 0; depth = 0; ok = True
        while i < len(bs):
            op = bs[i]; i += 1
            if op in (0, 1):
                index = bs[i]; i += 1
                vals = e['FixedValues'] if op == 0 else e['DynamicHashes']
                assert index < len(vals)
                depth += 1; continue
            if op == end and i == len(bs):
                ok = ok and depth == 1; break
            if op == call:
                arity = bs[i] + 1; i += 1
            else:
                arity = 1 if op == (7 if old else 14) else 3 if op == (8 if old else 13) else 2
            if depth < arity: ok = False; break
            depth = depth - arity + 1
        if not ok: failed.append((f, pointer))
rows = list(csv.DictReader((folder/'postfix-opcode-samples.csv').open(
    encoding='utf-8-sig', newline='')))
assert nodes == 71524 and len(paths) == 2389 and len(rows) == len(freq) == 649
assert ends == {17: 70913, 10: 611} and len(failed) == 4
assert sum(ability_freq.values()) == 60301 and len(ability_freq) == 583
for r in rows:
    code = r['OpCodes']; e = value_at(r['代表文件'], r['JSON_Pointer'])
    assert freq[code] == int(r['出现次数'])
    assert len(files[code]) == int(r['涉及文件数'])
    assert ability_freq[code] == int(r['ConfigAbility出现次数'])
    assert e['OpCodes'] == code
    assert e['FixedValues'] == json.loads(r['FixedValues'])
    assert e['DynamicHashes'] == json.loads(r['DynamicHashes'])
dyn = list(csv.DictReader((folder/'dynamic-hash-resolution.csv').open(
    encoding='utf-8-sig', newline='')))
assert len(dyn) == 25
for r in dyn:
    x = value_at(r['消费者文件'], r['JSON_Pointer'])
    if r['记录类别'] == '普攻表达式输入':
        assert int(r['DynamicHash']) in x['DynamicHashes']
        assert x['OpCodes'] == r['OpCodes']
    if r['来源文件'] and r['来源数值'] != '':
        assert str(value_at(r['来源文件'], r['来源JSON_Pointer'])) == r['来源数值']
print('计数、样本定位与输入来源核查通过；候选栈失败位置：', failed)
```

失败不是静默丢弃项：

- `Config/Level/GroupGraph/F20311001/Group_F20311001_G203.json`：`/OnStartSequece/1/TaskList/1/FailedTaskList/1/OnEvent/1/SDFTextID/PostfixExpr`，同路径的Sequece下标2、3另各一项。
- `Config/Level/GroupGraph/F40451004/Group_F40451004_G24.json`：`/OnStartSequece/3/TaskList/0/StartSentenceID/PostfixExpr`。

四项均为`EQ==`，保留为编码／空栈行为未知。操作码CSV中的代表行覆盖这个模式；本附录列出全部失败位置。两份CSV的数值推断和未知保持分列，省略字段不补默认值。最终核查还包括所有本地文件链接、报告证据Pointer和CSV全部代表位置，原报告与原清单内容哈希保持不变，数据仓库无改动。没有运行时行为测试，不能把静态核查称为游戏兼容测试。
