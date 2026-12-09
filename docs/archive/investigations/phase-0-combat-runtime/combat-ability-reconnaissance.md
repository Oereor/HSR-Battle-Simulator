# HSR 战斗 Ability 与运行时可行性调查

> 历史研究材料。现行项目规范见[单次常规伤害计算](../../../design/damage-calculation.md)。

调查日期：2026-10-06。数据基线：`TurnBasedGameData` 提交 `724b139d8c9c32d12552eb95745a4fee72bfe48b`，提交说明 `OSPRODWin4.6.0_D16707949_A16704710_L16700845`（2026-09-30）。模拟器仓库调查前基线：`48447941f874c7e7be5a67e7a64cfd30756fd826`。

## 1. 执行摘要

**结论：通用 Ability 解释器假设「获得支持，但存在重大缺口」（supported with major gaps）。本地资料足以开展解释器语义研究和架构调查，尚不足以单凭配置交付忠实的完整战斗运行时。**

**事实：**递归解析 `Config/ConfigAbility`，排除布局文件后，共有 **1,519 个 JSON 文件、497,696 个带 `$type` 的对象、1,052 种不同类型**，解析失败为零。它们不是 1,052 种独立战斗操作：其中包括目标表达式、谓词、参数对象和表现任务。

本次保守初筛为 **278 种表现候选、514 种战斗相关类型、84 种混合用途类型、176 种未知／歧义类型**。分类数量是本次清单的精确计数，分类语义本身仍有不确定性。514 种战斗类型包含 163 种谓词、51 种目标选择器、4 种数据容器和296 种任务候选；不能把它们全部视为独立状态变更算法。见第 4 节及[完整清单](combat-primitive-inventory.csv)。

**事实：**条件、目标、动态值、Modifier、属性贡献与伤害操作在角色、怪物、光锥、遗器、战斗事件和忆灵配置中广泛复用。战斗任务候选的前 20 种类型占该类节点出现次数的 **87.0%**，支持「常见逻辑高度组合化」的判断；这不等于支持了 87% 的角色或能力。

**事实：**本地还能解释部分通常被视为引擎规则的行为，例如击破状态添加 `0.25` 归一化行动延迟、击破状态销毁时恢复韧性，以及插入能力和若干 Modifier 事件的优先级参数。不能把这些一概列为完全缺失。

**未知：**字段省略时的默认值、任务调度、完整事件顺序、动态表达式指令语义、内置动态变量注入、伤害和资源结算、数值舍入仍未闭合。还存在混淆类型名与不同序列化结构的同名 Ability，影响全量解释和配置加载。

**普攻验证结果：**丹恒对银鬃近卫的普攻可以沿数据追到选择配置、两段伤害任务、倍率参数、削韧动态引用、资源参数和完成通知；**不能仅凭这些文件确定最终伤害、实际削韧、能量增量和结算顺序**。最早的执行边界缺口是技能目标如何进入能力上下文；进入伤害参数后最明确的缺口是 `PostfixExpr` 语义与削韧哈希 `1659254037` 的绑定。

## 2. 范围与方法

### 2.1 证据等级

- **事实：**已解析的文件内容、统计或可核查引用。
- **推断：**多个配置的结构共同支持，但没有运行时实现或实验验证。
- **假设：**后续研究使用的候选执行模型，不是现成规范。
- **未知：**缺少证据，或存在多种可解释方式。

文中短类型名均指 `RPG.GameCore.<短名>`，混淆名除外。来源登记在附录 A；JSON Pointer 按 RFC 6901 记法定位对象，数组下标从零开始。附录及 CSV 中的数据路径均相对于固定提交的 `TurnBasedGameData` 根目录。CSV 的“最近Name”是最近一层带 `Name` 的对象，可能是模板调用，并不保证是所属 Ability。

### 2.2 统计口径

统计范围是 `Config/ConfigAbility/**/*.json`，排除所有 `*.layout.json`，递归遍历字典和数组；按**完整 `$type` 字符串**去重，保留大小写与混淆类型名。每个带 `$type` 的对象算一次出现；同一类型在同一文件出现多次，其文件数只计一次。未按 Ability 名称去重，也未判断配置是否在当前正式玩法中可达。

“域”首先按目录确定。根目录 `EquipmemtAbility.json` 合并到 Equip，根目录 `RelicAbility.json` 单列 Relic；根目录 `BattleEventAbility*.json` 和 `StageBattleEventAbility.json` 合并到 BattleEvent，其余根目录文件合并到 Common。**目录不是严格的业务标签**：Equip 中也有遗器定义，Avatar 中也有 BattleEvent 能力。此表衡量文件域复用，不代表精确的光锥／遗器业务划分。

额外跟踪 `ConfigCharacter`、`ConfigGlobalModifier`、`ConfigGlobalTaskListTemplate`、`GlobalConfig`、关联的 `ExcelOutput` 和中文 TextMap。额外文件不混入 1,052 种类型及各域主统计；补充层引入的类型另在第 3 节说明。

分析使用已有 Python 标准库，临时索引和分析脚本位于系统临时目录，未加入任一仓库。未实现公式、解释器、AI 或应用脚手架；未安装依赖。分类按名称和观测字段结构初筛，再针对关键原语、边界操作和代表配置核查；没有对每个稀有类型做完整语义证明。

### 2.3 外部资料

所有外部 HTTP 请求显式使用 `http://127.0.0.1:7890` 代理。通过代理访问了 [KQM HSR Speed Guide](https://hsr.keqingmains.com/misc/speed-guide/)，其传统行动条模型使用 10,000 的初始 Action Gauge，讨论 Advance／Delay 对行动条的影响。**这是社区研究，作为缺口可通过机制研究补证的例子，不是本地指令语义证明。**页面正文未明确给出可确认的适用游戏版本，因此不能认定已验证 4.6.0 的全部规则。

本地 `GameCoreConstValue.SpeedToDelayDistance.Value=1000` 与社区模型的 10,000 数值不同；尚未证明二者的单位或换算关系，不能直接把社区公式套在 `ModifyActionDelay` 上。访问日期为本报告调查日。另一次对 Fandom Damage 页面的请求返回 HTTP 403；未引用其机制内容。报告不补写未经核查的外部伤害公式。

## 3. 数据集结构与加载边界

| 文件域 | 文件数 | 不同类型 | 节点数 | 战斗 | 表现 | 混合 | 未知 |
|---|---|---|---|---|---|---|---|
| Activity | 50 | 383 | 24,060 | 224 | 79 | 30 | 50 |
| Avatar | 270 | 534 | 77,959 | 277 | 150 | 44 | 63 |
| BattleEvent | 302 | 581 | 98,823 | 336 | 153 | 45 | 47 |
| Common | 2 | 51 | 343 | 36 | 10 | 4 | 1 |
| ElationBattle | 9 | 165 | 3,252 | 94 | 53 | 17 | 1 |
| Equip | 18 | 104 | 6,589 | 93 | 4 | 3 | 4 |
| GridFight | 72 | 315 | 14,450 | 180 | 93 | 27 | 15 |
| Level | 114 | 372 | 79,010 | 261 | 64 | 24 | 23 |
| Monster | 655 | 557 | 184,625 | 272 | 176 | 57 | 52 |
| Relic | 1 | 44 | 714 | 44 | 0 | 0 | 0 |
| Servant | 16 | 227 | 5,753 | 132 | 60 | 20 | 15 |
| SpecialAvatar | 2 | 58 | 550 | 39 | 15 | 4 | 0 |
| Story | 8 | 119 | 1,568 | 78 | 28 | 10 | 3 |

各域的类型数不能相加作为全局去重数。Avatar／Monster 包含 Camera、Assistant、Advanced、活动变体等子目录；全量扫描保留它们，分类时再分离表现与战斗。

**事实：**1,519 个布局文件被排除。配置中共有 **15,455 个 AbilityList 条目、15,294 个不同 Ability 名称**，其中 **161 个名称出现于多个条目**。这个数字描述定义重复，不判断哪个定义实际生效。例子见第 10 节光锥和遗器链。

主要形状包括：

```text
AbilityList[]
  Name / TargetInfo
  OnAdd[] / OnStart[] / OnRemove[] / OnInsertAbort[]
  Modifiers{名称: 定义}
  DynamicValues / TaskListTemplate

文件级：GlobalModifiers / GlobalTemplates / GlobalTargetAlias
全局补充：ModifierMap / TaskListTemplate / AliasDict / OperationDict
```

这些键不是每个文件都具备。Ability 条目中 `OnAdd` 出现 5,261 次、`OnStart` 10,401 次、`OnRemove` 12 次、`OnInsertAbort` 82 次；不能把所有 Ability 生命周期压缩为一个 `OnStart`。文件级 `GlobalTemplates` 共 450 条；这不是包括局部与全局补充文件在内的模板总数。

[配置清单入口](#e18)将 `TurnBasedAbilityConfig` 指向 `Config/ConfigAbility`，将 `GlobalModifierConfig` 和 `GlobalTaskTemplate` 指向相应补充目录。它给出了搜索根，但**没有证明重复定义的覆盖顺序或当前玩法的可达集合**。`GameCoreConfigPathInfo` 还列出当前快照并不存在的 `Config/ExcelOutputGameCore/`，因此清单中的路径不能直接视为完整、可用的文件集合。

额外扫描全局补充层的结果：

| 补充目录 | 非布局文件 | 域内类型 | 相对 ConfigAbility 新增类型 |
|---|---:|---:|---:|
| ConfigGlobalModifier | 15 | 141 | 7 |
| ConfigGlobalTaskListTemplate | 9 | 124 | 22 |
| GlobalConfig | 14 | 128 | 77 |

三组补充与 ConfigAbility 的类型并集为 **1,158**；新增 106 种，不能将表中新增数无条件相加。这里还有冒险、AI、表现相关类型，1,158 也不是战斗核心规模。`TargetFetchModifierOwner`、`TargetMapEnemyTeamEntity` 等解释别名所需的底层类型可能只在补充层出现，**仅实现 CSV 所列类型仍不够**。

## 4. 战斗原语清单

### 4.1 保守分类结果

| 战斗相关性 | 类型数 | 节点次数 | 解释 |
|---|---:|---:|---|
| 表现候选 | 278 | 54,105 | 镜头、显示、特效、动画、音频、资产和诊断等；可忽略候选 |
| 战斗相关 | 514 | 411,886 | 包括任务、谓词、选择器与战斗参数对象 |
| 混合用途 | 84 | 29,100 | 等待、弹道回调、交互、成员／阵型边界、客户端上下文等 |
| 未知／歧义 | 176 | 2,605 | 143 种混淆名、33 种未充分核查的具名类型 |
| 合计 | **1,052** | **497,696** | 类别互斥；分类表会随语义调查修订 |

**推断：**当前可辨识的战斗相关面约为 **500 种具名类型**；保留混合用途后约 **600 种**。排除表现候选后的筛查集合为 **774 种**，其中包含未知项，不能称为774 种确定的战斗指令，也不能拿514 作为完整实现上限。

战斗相关类型的内部类别如下：

| 语义类别 | 类型数 |
|---|---|
| 谓词/条件 | 163 |
| 动态值/上下文 | 76 |
| 目标解析 | 54 |
| 实体生命周期/状态 | 34 |
| 战斗事件/模式状态 | 29 |
| 伤害/治疗/生命/护盾 | 25 |
| 行动顺序 | 22 |
| 控制流 | 19 |
| 属性/技能参数 | 19 |
| 削韧/击破/弱点 | 17 |
| 能力调用/执行边界 | 16 |
| Modifier 生命周期 | 14 |
| 资源变更 | 13 |
| AI/操作驱动（本阶段不实现） | 9 |
| 战斗参数 | 4 |

结构角色分开计数：514 种中，任务候选296、谓词163、目标选择器51、数据容器4。混合用途84 种中，任务候选74、谓词5、数据容器5。角色判断也是本次结构筛查，不是恢复出的 C# 类型继承关系。

CSV 共 **1,052 行数据、39 列**，包含全部类型、语义类别、相关性、结构角色、分类置信度、依据、字段并集、总频次／文件数、13 个域各自的频次／文件数及真实引用位置。置信度为高56、中820、低176；“高”仅表示类别和职责已核查，**不是该类型的默认值和完整运行语义都已知**。大量“中”分类仍是名称与结构推断，精确的分类计数不意味着语义精确。

### 4.2 表现过滤的反例

纯镜头 `VCameraConfigChange` 和音效 `TriggerSound` 通常不直接改变战斗数值；但需保留并遍历其中可能存在的任务结构，不能以整份文件为删除单元。

**事实：**`FireProjectile` 出现581 次，其中366 次有 `OnProjectileHit` 字段。一个[实际实例](#p-fireprojectile)在这个列表里执行 `DamageByAttackProperty`。删除整个弹道任务会丢失伤害。需要在未来确认后将弹道的表现实现与命中回调语义分开。

**事实：**丹恒伤害任务与 `WaitAnimState` 交错；`DamagePerformFinish` 有 `SkipDeathSettlement`，`SkillPerformFinish` 有 `SkipAttackSettlement`。所以“名字含 Perform／Anim 的任务都能删除”不成立。等待任务、执行边界、阵型／成员关系和选择交互被保守列入混合用途或战斗相关；它们是否可压缩成逻辑事件须另证。

**未知：**`DKHNKLPFEJN` 等混淆类型也出现在角色被动回调中，不仅是活动或表现数据。例如 `Avatar_Evanescia_00_Ability.json` 的 `/AbilityList/12/Modifiers/MAvatar_Evanescia_00_Passive/_CallbackList/6/CallbackConfig/0/SuccessTaskList/2/SuccessTaskList/0`。CSV 保留该名称，不将其擅自改名为推测的操作。

## 5. 跨域原语复用与“小原语集”假设

下表每格是 **节点次数／涉及文件数**；零只表示本次文件域未出现，不证明该玩法不能通过其他操作实现同类行为。

| 原语 | 全域 | Avatar | Monster | Equip | Relic | BattleEvent | Servant |
|---|---|---|---|---|---|---|---|
| TargetAlias | 181,165/1427 | 26860/265 | 72276/606 | 2343/18 | 261/1 | 34464/275 | 1968/14 |
| PredicateTaskList | 34,729/934 | 4808/138 | 8962/330 | 764/18 | 95/1 | 7939/212 | 382/7 |
| AddModifier | 29,621/981 | 3277/137 | 8512/356 | 939/18 | 103/1 | 5965/231 | 190/7 |
| RemoveModifier | 8,059/718 | 1266/128 | 4130/279 | 118/13 | 17/1 | 1126/137 | 89/7 |
| RemoveSelfModifier | 1,832/473 | 309/100 | 654/174 | 39/11 | 2/1 | 249/70 | 28/5 |
| StackProperty | 4,569/655 | 634/126 | 480/174 | 304/18 | 34/1 | 1049/164 | 45/7 |
| DamageByAttackProperty | 5,843/726 | 1207/134 | 2472/298 | 11/3 | 0/0 | 996/140 | 47/7 |
| ModifyDamageData | 1,456/320 | 199/89 | 57/32 | 166/14 | 26/1 | 402/84 | 7/3 |
| HealHP | 518/216 | 98/37 | 82/47 | 27/4 | 1/1 | 106/52 | 8/2 |
| SetDynamicValue | 16,228/726 | 2688/117 | 3308/229 | 282/17 | 7/1 | 3828/171 | 199/7 |
| DefineDynamicValue | 3,809/383 | 91/20 | 1705/206 | 20/2 | 0/0 | 1110/73 | 10/2 |
| SetDynamicValueByModifierValue | 1,570/372 | 178/70 | 342/111 | 54/11 | 8/1 | 356/76 | 7/3 |
| ModifySPNew | 1,168/394 | 333/116 | 116/46 | 43/11 | 2/1 | 356/123 | 10/6 |
| ModifyTeamBoostPoint | 251/153 | 46/30 | 36/19 | 13/7 | 1/1 | 76/47 | 3/2 |
| ModifyActionDelay | 575/269 | 56/39 | 191/92 | 10/5 | 2/1 | 160/57 | 6/5 |
| TriggerAbility | 5,538/733 | 1309/137 | 2927/343 | 0/0 | 0/0 | 668/152 | 53/7 |
| IncludeTaskListTemplate | 4,055/391 | 794/71 | 839/116 | 24/6 | 0/0 | 1432/95 | 101/6 |
| LoopExecuteTaskList | 582/224 | 74/35 | 165/76 | 4/2 | 0/0 | 163/59 | 5/2 |
| TurnInsertAbility | 1,780/469 | 178/64 | 706/198 | 0/0 | 0/0 | 519/118 | 9/2 |

**事实：**`AddModifier`、`StackProperty`、条件分支和动态值在六域均复用；装备与遗器尤其依赖 Modifier 回调与属性／伤害修正。`TriggerAbility` 在 Avatar／Monster／BattleEvent／Servant 复用，但不出现在当前 Equip 和根 Relic 域；这说明共享的是语义子集，不能预设各域需要完全相同的指令。

去除目标选择器、谓词、参数容器和纯表现后，本次战斗任务候选共 **296 种、154,275 个节点**。其中前20 种有 **134,283 个节点（87.0%）**。它们是 `PredicateTaskList`、`AddModifier`、`SetDynamicValue`、`RemoveModifier`、`Retarget`、`DamageByAttackProperty`、`TriggerAbility`、`StackProperty`、`IncludeTaskListTemplate`、`DefineDynamicValue`、`SetDynamicValueByProperty`、`SkillPerformFinish`、`RemoveSelfModifier`、`TurnInsertAbility`、`DamagePerformFinish`、`SetDynamicValueByModifierValue`、`ModifyDamageData`、`ModifySPNew`、`SummonMonster` 和 `SetDynamicValueByCopying`。

这个指标避免了181,165 次 `TargetAlias` 对比例的支配，但仍受到循环展开前的静态节点数量、模板重复、活动配置和旧版定义的影响。**一个缺失的稀有指令或某个高频原语的错误默认值，仍能让整个能力不正确**，不能从这个比例推导全量兼容率。

**推断：**“复杂能力由可复用概念组合”获得较强支持；“全游戏只有几十个独立语义、实现这些即可忠实覆盖全部角色”没有获得证明。更可信的分层是少量执行／上下文概念，加上数十种状态变更族、较多目标／查询适配器和特殊模式扩展。第13 节给出带限定的规模判断。

## 6. 目标解析与谓词

### 6.1 别名不是终点

[全局 AliasDict](#e11)有194 个条目，示例：

```text
Caster              → TargetFetchCaster
AbilityTargetEntity → TargetFetchAbilityTarget
ModifierOwnerEntity → TargetFetchModifierOwner
ParamEntity         → TargetFetchParamEntity
SkillTargetEntityList→ TargetSequence(Caster, TargetMapSkillTarget)
AllEnemy            → TargetSequence(Caster, TargetMapEnemyTeamEntity,
                                     TargetMapAllTeamMember)
```

**事实：**部分目标语义已由配置展开，并非所有别名都必须硬编码。`TargetOperationConfig.OperationDict` 还定义 `GetAllEnemy`、`RemoveUnselectable` 等操作；Alias 字符串中实际存在 `AllLightTeam - CastoriceServant`、`ParamEntityList | ParamEntityList.GetBattleEvent` 这样的组合写法。需要的目标层不只是一个简单字符串字典，也涉及集合操作和点式映射。

**未知：**别名表达式的解析优先级、去重、稳定顺序、空列表和无效实体处理未在已查数据中形成完整规范。底层 fetch／map 类型仍依赖能力、Modifier、技能、召唤和事件上下文的运行时对象。角色 `TargetInfo.TargetType="EnemySelect"` 不在上述194 条 AliasDict 中；它属于选技／选敌接口边界，不能直接当作普通 `TargetAlias` 名称处理。

### 6.2 组合选择与条件

- **事实：**`TargetSequence.Sequence` 按数组组织多步映射；藿藿示例先选 `AllTeammate`，再用 `TargetFilter` 检查 `MaxSP`。[样例见 CSV 的该类型跨域证据。](combat-primitive-inventory.csv)
- **事实：**`TargetSelector` 包含 `Predicate`、`SuccTarget`、`FailTarget`；黄泉的 `GlobalTargetAlias.AcheronPassiveSkillTarget` 使用嵌套选择、筛选和打乱。该类型只有9 个节点，不能用它的稀少推断目标解析整体简单。
- **事实：**`Retarget` 含 `TargetType`、`Predicate`、`MaxNumber`、`ByRandom`、`IncludeLimbo`、`TaskList` 和 `FailedTaskList`；任务内使用 `ParamEntity`，支持按选择结果执行子任务的推断。
- **事实：**`PredicateTaskList` 明确包含成功／失败列表。`ByAnd`、`ByAny` 有 `PredicateList` 和可选 `Inverse`，`ByNot` 包一层 `Predicate`。`ByCompareDynamicValue` 有比较类型、值、目标和可选作用域；`ByIsContainModifier` 还可带 `CasterFilter`、`AddedOrAlive` 和死亡前记录相关选项。

**未知：**布尔条件是否短路、每个目标是否重新求值、选择是快照还是实时、随机源及抽样顺序、同值排序和 Limbo 状态在各选择器中的默认处理。`ByAnd` 这一名称支持逻辑合取的职责判断，不证明其执行成本或短路规则。

## 7. 动态值、表达式与控制流

### 7.1 数据直接给出的内容

常量常用 `{"IsDynamic":false,"FixedValue":{"Value":...}}`；动态值常用 `IsDynamic=true` 加 `PostfixExpr`，其中包含 `OpCodes`、`FixedValues`、`DynamicHashes`。字段省略和旧序列化形式也存在。

**事实：**ConfigAbility 内共观察到60,301 个含 `OpCodes` 的对象、583 种不同编码字符串；其中 `AQAR` 出现44,946 次。这是**编码字符串**数，不是583 个操作码：同一算式结构可以编码不同操作数组索引，反之也可能有不同表达式形状。

Base64 解码得到的部分字节序列：

| 编码 | 字节 | 能由本次数据确认什么 |
|---|---|---|
| AQAR | 1, 0, 17 | 在丹恒普攻中对应单个 DynamicHash 的表达式 |
| AAAR | 0, 0, 17 | 样本存在；未证明操作码0／17 的语义 |
| AQABAQQR | 1, 0, 1, 1, 4, 17 | 多个动态输入；不是已验证的乘法规范 |
| AAABAAMR | 0, 0, 1, 0, 3, 17 | 例如减防属性贡献含常量0与动态值；不能直接宣布3 是减法 |

**推断：**这些字节与“常量／动态输入 + 运算 + 结束”式栈表达式相容，`AQAR` 很可能读取一个动态值。**未知：**操作码表、操作数宽度、类型、错误处理及数值精度。未发现配套 `.cs`／`.dll`／脚本源码，也未在已查 GlobalConfig 枚举中找到表达式指令定义。报告不将观察到的字节模式升级为可执行规范。

### 7.2 作用域与参数来源

**事实：**已观察到 `ContextScope` 的值包括 `TargetEntity`（5,036 次）、`ContextCaster`（898）、`ContextModifier`（780）、`ContextOwner`（403）、`ContextAbility`（326）、`ContextTaskTemplate`（128）、`AITag`（60）、`SummonerEntity`（4）、`CallbackTemporary`（2）。没有观察到直接名为 Battle 的作用域，并不证明不存在战斗级共享状态。

`DefineDynamicValue` 明确给出目标、键、作用域和可选重置值；`SetDynamicValue` 写值；`SetDynamicValueByProperty` 从指定实体属性读值；`SetDynamicValueByCopying` 可从另一个目标、Modifier 或上下文复制值。`SetModifierDynamicValue` 用名称和键写入特定 Modifier 的局部值。这些是多种上下文的实际证据，不是单一全局变量表。

动态值声明有 `Floats`，也有旧版 `Values`；`ReadInfo.Type` 实例包括 `SkillParam`、`SkillEquip`、`SkillRelic`、`SkillTreeParam`、`SkillRank`、`BattleEvent`、`StageBattleEvent`、`Activity` 和 `None`。丹恒角色配置用 `SkillParam + TriggerKey + Index` 绑定技能参数；装备样例用 `SkillEquip + Index`，见第10、11 节。

**未知：**无 `ContextScope` 时默认写在哪里；“ContextCaster”和实体级存储的关系；子能力／模板调用如何继承、遮蔽和回收值；`ReadInfo.Type="None"` 是输入、临时量还是运行时注入槽；`DynamicKey.Value` 与声明哈希之间的算法。README 所述 TextMap 哈希不能直接用作战斗动态值哈希规则。

### 7.3 执行模型的证据与边界

| 问题 | 本次结论 |
|---|---|
| 是否存在有序任务列表？ | **事实：**JSON 数组保存顺序；**推断：**任务依次推进；不能证明所有列表同步执行完毕 |
| 是否可以分支／循环？ | **事实：**成功／失败列表、SwitchCase、MaxLoopCount 和 TaskList 明确存在 |
| 能否调用其他能力？ | **事实：**TriggerAbility 按名称调用，并有目标、动态参数及继承目标字段；递归／重入限制未知 |
| 模板是否可复用？ | **事实：**IncludeTaskListTemplate 传 Name、DynamicValues、ParamTarget；GlobalTemplates／局部模板有相应定义；像函数或宏是推断 |
| 是否只有串行执行？ | **否：**显式存在 TriggerParallelAbility、TriggerParallelTaskListTemplate 和并行时间戳等待 |
| 前一任务能否改变后文输入？ | **推断获支持：**黑天鹅模板先设置 Result_Stack_Layer，循环再写该键，后文用动态引用添加层数；具体可见时刻未知 |
| 表达式惰性还是急切？ | **未知：**调用前求值、进入模板时求值或逐任务求值均需验证；快照字段不等于通用求值策略 |

[黑天鹅样例](#e23)的 `/GlobalTemplates/0` 定义 `TAvatar_Advanced_BlackSwan_AddDOT`，被其被动 Modifier 回调引用。它组合 `Retarget`、动态赋值、循环、随机判定和添加 Modifier，支持配置 DSL 假设。

`IncludeGlobalTaskListTemplate` 还在寒鸦能力中引用 `PositionConfigByFormationIndex`，实际定义位于 [GlobalTaskListTemplate_Camera](#e24) 的 `/TaskListTemplate/1`。**这个具体模板主要是阵型／表现逻辑**，因此不能把每个模板调用都当作新增战斗变更。另一个 [Monster_ChangePhase](#e19) 全局模板却包含 `SetHP`、`ResetStance`、自定义 Modifier 事件等实际状态操作。

丹恒 Phase01 先 `TriggerAbility(Phase02)`，之后才触发 `Skill01` 动画；Phase02 开始等待该动画。这不适合未经证明的“同步递归执行子能力直到结束”模型。**推断：**需要可挂起／调度的任务执行概念，或等价的战斗逻辑事件映射；具体调度和压缩规则尚未知。

## 8. Modifier 是一等系统

### 8.1 定义、身份和实例

**事实：**ConfigAbility 中统计到19,980 个定义位置：Ability 内 `Modifiers` 13,759 个、文件级 `GlobalModifiers` 6,221 个。它们是定义位置数，未按名称去重，不是运行时实例数。全局补充目录另有 `ModifierMap`，例如[引用减防定义](#e17)。

`AddModifier.ModifierName` 可为 `{"Value":"名称"}` 或旧式字符串。实例身份显然不能只由名称决定：定义中的 `Stacking` 包含 `ReplaceByCaster`、`ReplaceByCasterAbility`、`Multiple`、`EntityUnique` 等，移除／查询还会指定施加者条件。**推断：**实例至少需要名称、所有者、施加者和相关 Ability／上下文关系；确切唯一键及局部／全局查找优先级未知。

定义可以复用另一个 Modifier：黑天鹅减防的 `AddModifier` 使用 `ReferenceModifierName="MReference_DefenceRatioDown"`，本地引用定义包含 `OnStack → StackProperty(DefenceAddedRatio)` 和动态槽 `2128130574`。调用传入 `MDF_PropertyValue`。**事实：**存在共享定义；**未知：**引用继承／覆盖合并规则及字符串键与槽哈希的规范映射。

### 8.2 层数、寿命与刷新

| 数据事实 | 不应擅自补写的语义 |
|---|---|
| 定义有 MaxLayer、LayerAddWhenStack、Count；AddModifier 也能传这些参数 | Count 是否等同 Layer、默认层数、覆盖优先级、越界钳制 |
| SetModifierValue 支持 ValueType=Layer 或 LifeTime、ModifyFunction=Add 等 | ValueType 省略时到底修改哪一种值，Value 省略是否默认为1 |
| 定义有 LifeTime；AddModifier 可传动态 LifeTime | 单位是否总为回合、在哪个实体的哪个阶段扣减 |
| 262 个定义显式有 LifeStepMoment，值包括 ModifierPhase1End、RoundEnd、ActionPhaseEnd、TurnEnd、Unknow | 其余定义省略时的默认扣减时点；各阶段与完整回合生命周期的关系 |
| Stacking 有 ReplaceByCaster、Replace、Multiple、Refresh、Merge、Prolong、ReplaceButKeepLifeTime 等 | 名称提示刷新模式，但不证明替换时回调顺序、属性贡献回收和寿命合并算法 |
| AddModifier 中170 个节点有 LifeStepImmediately | “立即”相对哪次寿命推进、是否补扣本回合以及排队添加的时机 |

本次没有观察到 Modifier 定义中名为 `LifeStepOwner` 或 `DurationType` 的字段。寿命归属的线索来自 `ModifierOwnerEntity`、监听事件和某些 BehaviorFlag，而不是一个已证明的统一显式 owner 字段。丹恒冷却 Modifier 有 `LifeTime=2` 和 `OnListenTurnEnd` 的寿命读取，但不能由此推断所有寿命都按施加者或被施加者回合递减。

**事实：**`BehaviorFlagList` 实际使用 `RemoveWhenCasterDead`、`RemoveWhenCasterUnstage` 和 `SilenceStackWhenMaxLayer`；全局枚举还列出 `LifeStepImmediately`。这些给出生命周期和叠层约束的线索，但“施加者死亡时移除”不等于“持续时间按施加者回合扣减”。未恢复的仍是寿命推进与这些约束的完整执行规则。

### 8.3 事件、局部变量与嵌套效果

**事实：**17,679 个定义有 `_CallbackList`，共30,477 个回调条目、203 种不同 `Event` 值。最常见为 `OnStack`（7,266），还包括 `OnCreate`（2,058）、`OnDestroy`（1,523）、`OnEnterBattle`（1,383）、`OnPhase1`（872）、`OnBeforeHitAll`（812）、`OnAfterAttack`（749）和 `OnAfterSkillUse`（661）。

回调使用**实际名称** `OnCreate`／`OnDestroy`；不要把它们误写成 Modifier 的 `OnAdd`／`OnRemove`。后两者是 Ability 层已观察到的生命周期键。还有 `OnDynamicValueChange`、`OnAbilityPropertyChange` 等定义键，以及 `OnModifierAdd`、`OnListenModifierRemove`、`OnCustomEvent` 等回调。

丹恒提供一个完整的静态嵌套例子，见[角色 Ability](#e03)：

```text
MAvatar_DanHeng_00_Passive_SelfBeingTargetEnhance
  OnBeforeHitAll → 判定技能类型 → ModifyDamageData(Attacker_WindPenetrate)
  OnAfterSkillUse → 判定技能/星魂 → AddModifier(冷却) → RemoveModifier(自身增强)

MAvatar_DanHeng_00_Passive_BeginTargetEnhanceCD
  LifeTime=2
  OnListenTurnEnd → SetDynamicValueByModifierValue(LifeTime) → 显示冷却
  OnDestroy → AddModifier(可再次触发的标记)
```

**事实：**Modifier 不是被动数值标签，而是带局部动态槽、生命周期和事件订阅的可执行对象。`UseSnapshotEntity`、`SnapshotPropertyEntity` 及全局快照继承黑名单说明还需区分实时属性和快照来源。**未知：**实际快照创建时点、属性例外的合成算法，以及嵌套添加／移除如何防止重复触发。

嵌套关系也有声明式结构，而不只是回调中手动添加：683 个定义有 `AdditionConfig`，其中550 个包含 `SubModifierList`、62 个有 `DependencyOnRemove`、37 个有 `DependencyOnAdd`、56 个有 `ValueBindList`、20 个有 `FilterMask`，这些字段可重叠。`BattleEventAbility_2.json` 的 `/AbilityList/28/Modifiers/Modifier_BattleEventAbility_Challenge_Month_31/AdditionConfig` 声明两个子 Modifier，各带目标、动态值和 `IsHaloStatus=true`。[原文件](../../../../../TurnBasedGameData/Config/ConfigAbility/BattleEventAbility_2.json)

另一个[黑天鹅定义](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_BlackSwan_00_Ability.json)在 `/AbilityList/7/Modifiers/M_BlackSwan_P01_ListenAddPoison_SubOnEnemy_ListenPhase1Mark/AdditionConfig` 同时指定 `DependencyOnAdd` 和 `DependencyOnRemove`，两者的 `DependentModifier` 都是 `M_BlackSwan_P01_ListenAddPoison_SubOnEnemy`。**事实：**显式存在依赖和子对象／光环信息；**未知：**依赖方向、成员加入后何时刷新、父对象移除时如何处理子对象、值绑定是实时还是快照。解释器不能只读取 `_CallbackList` 而忽略 `AdditionConfig`。

[PriorityConfig](#e12)定义 `OnPhase1` 的若干优先级键，例如 `BlackSwanPassive=90`、`AvatarBuffLifeStepMoment=200`，回调中也实际出现 `Priority`（1,222 条）。全局常量给出 `ModifierCustomEvents` 的 BehaviorFlags／EventType／SortBy，以及 `ForbidRecallModifierEventList`。因此**事件排序与重入约束有部分数据支持**，但阶段发出顺序、排序方向、同优先级决胜和订阅增删时机仍未知。

## 9. 必须由战斗引擎承担的状态操作

下面描述字段责任和边界，不给出未经验证的公式。每个原语的多个真实位置见附录 B；完整字段并集在 CSV 中。

| 原语／族 | 目标与重要字段；参数形式 | 配置明确的内容 | 仍需运行时语义 |
|---|---|---|---|
| DamageByAttackProperty | TargetType、AttackProperty；可覆盖攻击者／属性来源；常量、动态表达式和上下文目标 | 元素、攻击类别、倍率／数值、分段比例、削韧引用、命中后列表 | 默认公式、属性合成、暴击／抗性、防御、护盾与HP变更、事件和死亡结算 |
| ModifyDamageData | 没有通用 TargetType；字段如 Attacker_CriticalDamage、Defender_DefenceAddedRatio | 修改当前伤害上下文的输入槽；出现在伤害回调 | 修改如何合并、影响范围、后续段可见性；不能当永久属性加成 |
| HealHP / InitShield | 实体目标；FormulaType、HealPercentage／ShieldPercentage、ModifyValue／ShieldValue | 多种计算基准的选择和输入参数 | 公式默认、治疗／护盾加成、上限、覆盖／叠加与事件 |
| AddModifier | ModifierName、ReferenceModifierName、Chance、LifeTime、MaxLayer、LayerAddWhenStack、DynamicValues、成功／失败列表 | 施加目标、名称、输入、可选概率和生命周期参数 | 命中／抵抗、默认值、实例标识、引用合并、排队添加和回调 |
| RemoveModifier / RemoveSelfModifier | 名称＋目标；OnlyRemoveCasterAdded、RemoveAllInstance 等；后者无显式目标 | 按条件移除或移除当前 Modifier | 默认匹配、待添加实例、移除期间的事件、贡献回收 |
| StackProperty | TargetType、Property、PropertyValue、IsRefresh | 指定实体属性的数值贡献，常在 OnStack 中 | 是否按 Modifier 绑定贡献、重复回调重算、销毁回收、属性叠加顺序 |
| SetModifierValue / SetModifierDynamicValue | Modifier 名称、ValueType／DynamicKey、Value／NewValue、ModifyFunction | 修改层／寿命或局部动态值 | 默认目标、实例选择、缺失键和溢出处理；两种操作不能混为一谈 |
| SetDynamicValueByModifierValue | ReadTargetType、ModifierName、ValueType、Multiplier、DynamicKey | 将 Modifier 状态读回表达式上下文 | 省略时的默认 Modifier／值类型，多实例选取 |
| ModifySPNew | 实体目标；AddValue、FixedAddValue、比例、SetValue、Tag、IgnoreBlock | 多种资源增减与赋值参数 | Fixed 与普通增量的倍率差异、来源标签、阻断、上下限和结算时点 |
| ModifySpecialSP | 实体目标；FixedAddValue、SetValue、IgnoreBlock 等 | 单独的特殊资源变更，实际见黄泉等配置 | 特殊资源定义、钳制与与普通SP的关系 |
| ModifyTeamBoostPoint | 无 TargetType；ModifyFunction、ModifyValue | 队伍级资源变更，而非某个实体的能量 | 所属队伍选择、上限、浮点累积、资源回调 |
| ModifyActionDelay / SetActionDelay | 目标；归一化增量、AddValue、InitModify 等 | 行动条变更参数 | 单位／归一化基准、速度改变后的换算、钳制、同值队列顺序 |
| DamageStance / ResetStance / TriggerBreak | 攻防目标、StanceDamageType、StanceValue、ForceStanceDamage 等 | 独立削韧、恢复及触发击破指令存在 | 弱点检查、分段分摊、阈值事件、击破状态创建时机 |
| TurnInsertAbility | AbilityName、TargetType、AbilityTarget、优先级、PreCheck、ActivePredicate、DynamicValues | 插入某能力，指定拥有者／目标及条件 | 不等于立即 TriggerAbility；排队、中断、取消、存活约束和同优先级顺序 |
| SummonMonster | SummonMonsterDataList 中的 MonsterID／位置；DelayRatio、继承选项、OnMonsterCreate | 召唤对象、位置和初始参数；创建后可继续任务 | 槽位分配、召唤者关系、加入行动条和战斗结束处理 |
| CreateServant / CreateBattleEvent | ServantID／EventID、DynamicValues、创建回调；BattleEvent 可指定队伍／属性来源 | 忆灵／战斗事件是独立实体入口，非仅UI元素 | 属性继承、默认 Ability 初始化、所有者与消亡规则 |
| ForceKill | 目标、MuteHpChange、MuteAllTriggerDeath、CanOverkill、AllowRevive 等 | 直接死亡路径的多个约束 | 与伤害致死、Limbo、复活、亡语和队列清理的次序 |
| SetDieImmediately | 目标可省略；MakeDyingEntityDeadImmediately、Enable | 出现控制立即死亡相关处理的任务 | **不能证明它单独等于“把HP置零并杀死”**；默认目标和死前状态转换未知 |
| DamagePerformFinish / SkillPerformFinish | 可有 SkipDeathSettlement／SkipAttackSettlement | 明确的伤害／技能结束边界 | 触发哪些资源、死亡、追加攻击和技能事件；不能只作表现空操作 |

伤害参数容器 `AttackData` 中有799 个节点显式给出 `FormulaType`，5,114 个省略。显式值包括 `ByMaxHP`、`ByBreakDamage`、`ByElationDamage`、`ByDefence` 等；`FinalFormulaType` 有 `ByBaseDamage` 和 `ByPureDamage`。**数据表明支持多套计算路径，但不定义路径算法，也不保证省略项等于“攻击力公式”。**`DamageByAttackProperty` 的名字同样不能单独作公式证明。

`ModifyDamageData` 广泛用于当前伤害准备／前置回调；`StackProperty` 常用于持久 Modifier 的 `OnStack`。前者影响瞬时计算上下文，后者与属性贡献生命周期的关系需要核查，不能将两者简化为同一个全局属性写操作。

## 10. ConfigAbility 与 ExcelOutput 的协作

### 10.1 丹恒链

```text
AvatarConfig(AvatarID=1002)
  SkillList 包含100201；JsonPath 指向角色配置
AvatarSkillConfig(SkillID=100201, Level=1)
  SkillTriggerKey=Skill01；ParamList[0]=0.5；资源与显示参数
ConfigCharacter/Avatar_DanHeng_00_Config
  SkillList[Name=Skill01].EntryAbility=Avatar_DanHeng_00_Skill01_Phase01
ConfigAbility/Avatar_DanHeng_00_Ability
  Phase01 → Phase02 → DamageByAttackProperty
```

角色配置的 `DynamicValues.Floats[-1126825319].ReadInfo` 指定 `SkillParam / Skill01 / Index=0`，形成倍率来源的实际桥梁。并不是通过猜测技能ID的尾数寻找 Ability。`AvatarSkillTreeConfig` 的 `PointID=1002103`、`PointTriggerKey=PointB3`、`ParamList[0]=0.4` 也与普攻中的行迹条件和属性修正引用关联。[E01–E04、E20](#e01)

### 10.2 银鬃近卫链

`MonsterConfig.MonsterID=1002040` 指向 `MonsterTemplateID=1002040`；模板的 `JsonConfig` 指向角色配置，而不是怪物表直接有 Avatar 风格的 `JsonPath`。怪物实例表给出风／量子弱点、倍率修正和 `SkillList=[100204001]`，模板给出基础属性与路径。[E05–E08](#e05)

`MonsterSkillConfig.SkillID=100204001` 的 `SkillTriggerKey="Skill01"`，角色配置的对应入口为 `Monster_W1_CWSoldier_01_Skill01_Phase01`，实际在 `Monster_W1_Soldier01_00_Ability.json` 中定义。**能力名称不需要与文件名一致。**后续动作由伤害任务和减防 Modifier 组合；`ParamList=[3,0.5,2]` 被角色动态槽按索引读取，原语／默认算法仍是运行时职责。[E09](#e09)

### 10.3 光锥与遗器链：重复定义不能忽略

光锥 `EquipmentConfig.EquipmentID=20000` 给出 `SkillID=20000`；`EquipmentSkillConfig` 的一级记录指定 `AbilityName="Ability20000"`、`ParamList=[0.12,3]`。[E21](#e21)

这个 Ability 同时出现在根 `EquipmemtAbility.json` 与 `Equip/EquipmemtAbility.json`。嵌套版本用 `DynamicValues.Floats` 和 `ReadInfo.Type="SkillEquip"`，两个动态槽分别按索引读参数；根版本使用 `Values`、`AQAK` 和不同 ReadInfo 结构。两者都组合 `AddModifier → OnStack → StackProperty(CriticalChanceBase)`。**推断：**行为概念高度复用；**未知：**当前加载器如何选取定义、旧版本是否活跃。统计保留两个文件，分析参数桥梁时明确采用有显式 SkillEquip 绑定的版本，不宣称这是已确认的加载优先级。

遗器 `RelicSetSkillConfig.SetID=101, RequireNum=4` 指向 `Ability51011`，其 `OnEnterBattle(Priority=-80)` 在首波判定后执行 `ModifyTeamBoostPoint(+1)`。定义也同时出现在根 `RelicAbility.json` 和 `Equip/RelicAbility.json`。同一套装的两件效果则通过 `PropertyList` 给出静态属性，`AbilityName` 为空。[E22](#e22)

### 10.4 战斗事件与忆灵

`BattleEventConfig.BattleEventID=11203` 列出 `BattleEventAbility_JingYuan_Passive` 与 `_Insert`，定义位于 **Avatar** 的景元文件。该文件 `/AbilityList/7/OnStart/4` 通过 `CreateBattleEvent(EventID=11203)` 创建实体，并从施法者继承属性、传入速度动态值。`BattleEventData` 对该ID的 Config／Prefab 为指定的空字符串，并没有提供第二个可随意拼接的配置路径。[E25](#e25)

Servant 文件域含独立 Ability，`CreateServant` 实际传入 `ServantID=11402` 和动态参数；本地相关表名称是 `AvatarServantConfig`、`AvatarServantSkillConfig`、`AvatarServantSkillLink`，不是假定的 `ServantConfig`。本阶段不扩展为完整忆灵继承机制研究，复用证据已经纳入清单。

**判断：**“ExcelOutput 描述实体、ID、数值参数；ConfigAbility 描述可执行行为”是有用的近似，但不完整。ExcelOutput 也给出 `BPNeed/BPAdd/SPBase/DelayRatio` 等执行参数、静态属性效果及 Override；ConfigCharacter 连接技能入口并绑定动态值；GlobalConfig／全局 Modifier／模板定义部分引擎策略。加载与执行至少需要这几层协作，而非仅两层。

## 11. 丹恒普攻的最小真实链

### 11.1 场景限定

使用丹恒 `AvatarID=1002` 的一级「云骑枪术•朔风」`SkillID=100201`，选择银鬃近卫 `MonsterID=1002040`，后者有风弱点。中文名称由 `TextMapCHS` 核查。为观察基础路径，假设未激活 `PointB3`、无光锥／遗器／其他 Modifier 额外效果，非致死命中；这些是隔离场景的假设，不是默认完整配装。

不指定并计算最终等级属性，也不运行伤害模拟；该链的目的为引用和语义完整性检查。敌人模板给出 `HPBase=120.9`、`DefenceBase=210`、`SpeedBase=83`、`StanceBase=60`，但这些不是已按具体等级、场景和属性贡献生成的最终状态。

### 11.2 分步追踪

| 步骤 | 来源和对象 | 明确编码／下一个引用 | 外部运行时职责或缺口 |
|---|---|---|---|
| 1. 玩家选择普攻 | E01 AvatarID=1002 → E02 SkillID=100201, Level=1 | SkillTriggerKey=Skill01；ParamList[0]=0.5 | 操作合法性、回合所有者和上下文创建 |
| 2. 选择敌人 | E04 `/SkillList/0` | UseType=SelectEntity；TargetInfo.TargetType=EnemySelect；EntryAbility 指向 Phase01 | EnemySelect 的目标合法性、选择结果传入技能列表的契约 |
| 3. 构造敌人状态 | E05 ID1002040 → E06 同模板ID → E07 JsonConfig | Wind/Quantum 弱点；模板基础韧性60；怪物公共被动名称 | 等级／场景修正和初始化公共被动的执行时点 |
| 4. 入口能力 | E03 `/AbilityList/0` | TargetInfo=SkillTargetEntityList；OnStart[1] TriggerAbility 指向 Phase02 | 子能力调度、目标继承和等待语义 |
| 5. 目标解析 | E11 AliasDict 的 SkillTargetEntityList／AbilityTargetEntity | Caster → TargetMapSkillTarget；伤害目标为 TargetFetchAbilityTarget | 引擎必须提供已选择目标和当前 Ability 对象；无法由配置单独产生玩家选择 |
| 6. 命中前准备 | E03 `/AbilityList/1/OnStart/0..1` | 等待 Skill01 的归一化时间0.203；按 PointB3 添加临时增伤 Modifier | 未激活则跳过；条件默认值和实际动画／逻辑事件映射未知 |
| 7. 第一段 | E03 `/AbilityList/1/OnStart/2` | DamageType=Wind；倍率哈希-1126825319；削韧哈希1659254037；HitSplitRatio=0.45；SPHitRatio=1 | 表达式、默认公式、分段分摊、削韧与能量结算 |
| 8. 第二段 | E03 `/AbilityList/1/OnStart/3..4` | 等待0.441；同两种哈希；HitSplitRatio=0.55；SPHitRatio=1；CanTriggerLastKill=true | 不得当作两次完整倍率／完整能量；具体分摊规则未证明 |
| 9. 伤害结束 | E03 `/AbilityList/1/OnStart/5` | DamagePerformFinish | 死亡、命中统计、击破和追加事件结算 |
| 10. 清理与技能结束 | E03 `/AbilityList/1/OnStart/6..7` | 条件移除临时 Modifier；SkillPerformFinish | 资源结算、回合推进、Ability 生命周期与中断处理 |

倍率绑定的关键片段：

```json
{
  "-1126825319": {
    "ReadInfo": {"Type": "SkillParam", "TriggerKey": "Skill01", "Index": 0}
  }
}
```

该槽位在 E04 的 `/DynamicValues/Floats/-1126825319`。其输入链能连接到 E02 的 `ParamList[0].Value=0.5`。两段伤害的0.45＋0.55＝1 是数据事实；“总倍率按0.5 分摊”是很强的推断，但 `HitSplitRatio` 对伤害、韧性和能量是否完全相同仍未证明。

削韧任务中的片段：

```json
{
  "StanceValue": {
    "IsDynamic": true,
    "PostfixExpr": {
      "OpCodes": "AQAR", "FixedValues": [], "DynamicHashes": [1659254037]
    }
  }
}
```

**事实：**这个哈希没有出现在丹恒角色的动态值声明中；对整个 `Config` 查找以它为键的定义也无结果。已查全局 `GlobalAliasLookup.Floats` 是空对象。它可能由运行时技能上下文注入，但**当前没有证据将其确定绑定到哪个字段**。

E02 同时给出 `ShowStanceList[0].Value=30` 和 `StanceDamageDisplay=10`。这些字段存在且数值不同；报告不把任一显示参数自动代入1659254037，不声称实际削韧已经闭合。

### 11.3 资源与击破后续

一级技能明确有 `SPBase=20`、`SPMultipleRatio=0.5`、`BPNeed=-1`、`BPAdd=1`、`DelayRatio=1`。本次普攻 Phase01／Phase02 中**没有** `ModifySPNew` 或 `ModifyTeamBoostPoint` 任务，因此能量20 和战技点＋1 的实际结算位置不能由任务列表直接证明；尤其两段均有 `SPHitRatio=1`，不能擅自累计成40 能量。

角色引用的 `Avatar_Common_PassiveSkill` 添加 `Local_SPAdd`，其 `OnTriggerDeath` 用 `ModifySPNew` 增加输入10，并排除一个特定MonsterID。这是**击杀资源路径**，不等于普通非致死命中的 SPBase 结算。[E10](#e10)

如果实际削韧达到击破阈值，敌人公共被动在 `OnBeingBreak` 添加 `StanceBreakState`、移除 `MonsterAllDamageReduce`。[E14](#e14) 后者全局定义通过 `OnStack` 提供 `AllDamageReduce=0.1`；恢复时再添加它。[E16](#e16) 阈值检测、事件实际发出及伤害与削韧结算相对顺序仍需运行时。

[StanceBreakState](#e16) 的 `OnCreate` 明确添加表现子 Modifier、对所有者施加 `ModifyActionDelay(AddNormalizedValue=0.25)`，并调用 `TriggerBreak`。`OnDestroy` 明确移除表现子对象、`ResetStance`、`SetStanceCount` 和重新添加减伤 Modifier。**部分击破处理已可沿本地数据追踪；元素击破伤害、元素状态与完整生命周期尚未在本阶段闭合。**

### 11.4 首个黑盒与最终回答

严格按“玩家选择 → 实际执行”排序，**首个外部契约是 `EnemySelect` 选择结果如何构成技能／Ability 的目标上下文**：配置给出目标类别和读取器，却不定义该上下文的创建。后续 `TriggerAbility`／等待任务的调度也是早期执行黑盒。

若只问“第一个无法获得确切数值语义的环节”，则是 `PostfixExpr` 操作码规范；即便假定 `AQAR` 是读取一个动态槽，削韧槽1659254037 的来源仍未定义。再往后才是伤害公式、资源结算与完成通知。

因此答案是：**普通普攻的静态引用和任务组成可以解释，普通普攻的完整战斗状态转移不能只靠当前资料证明。**这与“没有数据支持普攻”不同；缺口主要落在共享执行契约，而不是缺少丹恒独有的动作描述。

## 12. 引擎语义缺口登记

类别：**A**＝很可能通过其他本地数据继续补齐；**B**＝很可能通过机制实验／社区原始研究补齐；**C**＝很可能依赖原游戏运行时实现；**D**＝当前无法判断。类别是研究方向的推断，不是已证实的可恢复性，也不意味着类别C 永远不能通过实验观察。

| 缺口 | 已有证据／已恢复部分 | 仍缺什么 | 分类 |
|---|---|---|---|
| 配置加载与重名解析 | Manifest搜索根；161 个重复 Ability 名称；新旧动态结构 | 可达集合、覆盖顺序、schema选择 | A／D |
| 选技与目标上下文 | EnemySelect、SkillTargetEntityList、TargetFetchAbilityTarget | 选择合法性、目标绑定和子调用继承 | C |
| 目标集合与随机 | AliasDict、OperationDict、TargetShuffle／Retarget | 表达式解析、稳定顺序、随机源和空集规则 | A／B／C，算法部分未定 |
| PostfixExpr | 编码字符串、常量数组、哈希输入，部分可解码字节 | 操作码规范、类型、精度与求值时机 | C／D |
| 内置动态变量 | ReadInfo 参数桥梁；1659254037 没有已找到的键定义 | 技能上下文槽注入、默认来源和名称哈希 | A／C |
| 任务调度与完成 | TriggerAbility、显式并行、Wait*、完成任务 | 可挂起状态、执行顺序、逻辑／表现分离 | C |
| Modifier实例与寿命 | Stacking、MaxLayer、LifeStepMoment、施加者过滤 | 默认值、实例唯一性、持续归属、刷新／移除次序 | A／B／C |
| 属性贡献与快照 | StackProperty、UseSnapshotEntity、继承黑名单 | 贡献撤销、重算、快照创建时点和数值合成 | B／C |
| 完整事件顺序 | 203 种回调；PriorityConfig 与重入名单 | 事件发出图、排序方向、同优先级与订阅修改 | C |
| 伤害／治疗公式 | FormulaType、输入槽、DefenceAdd=200、DefenceMultipe=10等常量 | 公式默认、乘区组合、暴击／抵抗、钳制／取整 | B／C |
| 能量／战技点 | SPBase、BPAdd、SPHitRatio；全局初始／最大BP值 | 分段分摊、倍率和资源结算时点 | B／C |
| 行动条／速度 | SpeedToDelayDistance=1000、AddNormalizedValue、DelayRatio | 单位换算、重算、行动条钳制与同值排序 | B／C |
| 削韧／击破 | 伤害StanceValue、公共监听、StanceBreakState回调、0.25延迟 | 动态槽来源、分段分摊、阈值、元素处理和顺序 | A／B／C |
| 死亡／复活／亡语 | ForceKill约束；Limbo、OnBeforeDying、OnDeathrattle等事件 | 状态机、死亡结算边界、取消队列与复活例外 | C |
| 插入行动／终结技中断 | TurnInsertAbility条件；InsertAbilityPriority和InsertActionPriority | 何时可抢占、同优先级、已排队目标失效、终结技打断窗口 | B／C |
| 召唤／忆灵／战斗事件 | ID、创建任务、参数与属性继承选项 | 槽位与行动条加入、订阅、消亡、归属和属性继承完整规则 | A／C |
| 混淆／特殊模式操作 | 完整CSV保留143 个混淆类型和33 个具名未知项 | 类型语义、版本映射、是否影响目标覆盖范围 | D |
| 数值精度与舍入 | Value参数、FixPointConst查表数据 | 运算表示、逐阶段还是最终舍入、溢出与边界 | B／C |

此登记避免以“字段未在当前文件定义”推导“整个数据仓库没有”。例如事件优先级、别名展开和击破恢复已从补充层找到；剩余缺口描述的是没有闭合的部分。没有原游戏运行时源码的事实，也不足以证明每项缺口一定只能从源码获得。

## 13. 解释器可行性评估与十问回答

**评级：supported with major gaps（获得支持，但存在重大缺口）。**判断依据是跨域结构复用、真实模板、动态参数桥梁、独立 Modifier 系统和可追踪的普攻任务链，而不是类型数量或角色文件体积。

规模应分层理解：

- **数十个核心概念／操作族：获得支持。**目标、谓词、上下文、表达式、Modifier、属性贡献、伤害／治疗、资源、行动、事件和实体生命周期构成主要共享概念；简单普攻使用的是其中很小一部分。
- **约100 个核心适配器：可作为受限常规战斗子集的研究假设，不能作为全量工期承诺。**大量谓词和 `SetDynamicValueBy*` 可能归入参数化查询族，但需要语义证明后才能合并。未给出未经验证的精确最小注册表。
- **完整快照的具体类型适配很可能达到数百，且另有混淆／特殊模式项。**这不等于数百个角色专属硬编码特例；现有数据确实复用了共同执行与状态机制。完整目标不能用“仅几十条指令”来描述。

| 任务的十个问题 | 回答 |
|---|---|
| 1. 实际战斗指令面多大？ | 初筛514 种战斗类型＋84 种混合类型；另176 未知。去除非任务后296 种战斗任务候选，仍非独立算法数量；补充层还引入底层类型 |
| 2. 大多数复杂性是组合吗？ | 常见任务节点高度集中且六域复用；支持组合化。没有证明所有稀有与混淆逻辑都可由已知核心表达 |
| 3. 基础原语有哪些？ | 目标／谓词、动态读写、Modifier生命周期、StackProperty、Damage／Heal、资源／行动、模板／能力调用、实体创建和完成边界 |
| 4. 哪些语义显式？ | 参数桥梁、条件列表、目标组合、部分状态操作、回调声明、部分优先级、部分击破状态逻辑 |
| 5. 哪些藏在运行时？ | 默认算法与值、调度／事件图、内置上下文、实例生命周期细则、数值结算；并不是所有机制规则都完全缺失 |
| 6. Modifier有多重要？ | 中央系统：19,980 个定义位置、203 种事件、属性与伤害修正及嵌套触发；不能后补成附属Buff表 |
| 7. 两数据层如何连接？ | Excel实体／技能／参数，经ConfigCharacter入口和动态槽进入Ability；全局配置、Modifier与模板亦不可缺少 |
| 8. 普攻能否端到端追踪？ | 静态链可以；完整状态转移不能。选择上下文、表达式／削韧槽、伤害和资源结算未闭合 |
| 9. 通用解释器现实吗？ | 是，作为主要行为描述的解释基础有证据支持；必须配套共享运行时语义，无法单靠遍历JSON忠实复现 |
| 10. 最小合理下一步？ | 只调查最小普攻的动态值／表达式输入契约，见第14 节 |

**边界：**本次未运行游戏实验、未证明配置活跃性、未枚举完整事件偏序，也未得到兼容覆盖率。结论允许后续证据使评级下降或上升，不能用于宣称“全量模拟器已经信息完备”。

## 14. 唯一推荐的下一步

**只做「最小普攻动态值输入与表达式契约调查」**，不开始解释器实现。

以丹恒一级普攻为主样本，选择另两个早期角色普通普攻作对照，限定调查：`AQAR` 的字节含义、动态槽的声明与读取、`SkillParam / TriggerKey / Index` 的参数绑定，以及削韧哈希1659254037 的来源。优先搜索本地共享技能、全局配置与可获取的序列化／运行时类型资料；需要实验时明确区分配置事实与实验结果，不以显示参数替代执行输入。

完成标准：形成一张**每个普攻输入 → 声明位置 → 数值来源 → 求值语义 → 证据等级**的契约表；对 `AQAR` 能给出证据支持的最小规范，对1659254037 能证明绑定或精确确认仍缺什么。未获得证明的条目保留未知。这个窄调查直接决定最小动作能否从“可读任务”走向“明确状态输入”，其成果也复用于伤害、Modifier和资源参数，不需要同时设计完整战斗引擎。

## 附录 A：关键来源登记

下列链接按本项目与数据仓库的同级布局解析，使用固定提交时才能复现本报告。对象位置同时写在正文与来源表中；Excel 数组记录按主键和等级查找，避免依赖数组排序。

| 编号 | 来源文件 | 主键／JSON位置 |
|---|---|---|
| <a id="e01"></a>E01 | [ExcelOutput/AvatarConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarConfig.json) | AvatarID=1002；SkillList／JsonPath |
| <a id="e02"></a>E02 | [ExcelOutput/AvatarSkillConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarSkillConfig.json) | SkillID=100201, Level=1；ParamList／SPBase／BPAdd／显示削韧 |
| <a id="e03"></a>E03 | [Config/ConfigAbility/Avatar/Avatar_DanHeng_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_DanHeng_00_Ability.json) | /AbilityList/0..1；/GlobalModifiers 下的丹恒被动／冷却 |
| <a id="e04"></a>E04 | [Config/ConfigCharacter/Avatar/Avatar_DanHeng_00_Config.json](../../../../../TurnBasedGameData/Config/ConfigCharacter/Avatar/Avatar_DanHeng_00_Config.json) | /SkillList/0；/SkillAbilityList/0；/DynamicValues/Floats/-1126825319 |
| <a id="e05"></a>E05 | [ExcelOutput/MonsterConfig.json](../../../../../TurnBasedGameData/ExcelOutput/MonsterConfig.json) | MonsterID=1002040；MonsterTemplateID／StanceWeakList |
| <a id="e06"></a>E06 | [ExcelOutput/MonsterTemplateConfig.json](../../../../../TurnBasedGameData/ExcelOutput/MonsterTemplateConfig.json) | MonsterTemplateID=1002040；JsonConfig／基础属性 |
| <a id="e07"></a>E07 | [Config/ConfigCharacter/Monster/Monster_W1_Soldier01_00_Config.json](../../../../../TurnBasedGameData/Config/ConfigCharacter/Monster/Monster_W1_Soldier01_00_Config.json) | /SkillList/0；/AbilityList；/DynamicValues |
| <a id="e08"></a>E08 | [ExcelOutput/MonsterSkillConfig.json](../../../../../TurnBasedGameData/ExcelOutput/MonsterSkillConfig.json) | SkillID=100204001；SkillTriggerKey／ParamList |
| <a id="e09"></a>E09 | [Config/ConfigAbility/Monster/Monster_W1_Soldier01_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_W1_Soldier01_00_Ability.json) | /AbilityList/0..1；/GlobalModifiers/Monster_W1_Soldier01_00_DefenceRatioDown |
| <a id="e10"></a>E10 | [Config/ConfigAbility/Avatar/Avatar_Common_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Common_Ability.json) | /AbilityList/0；/GlobalModifiers/Local_SPAdd |
| <a id="e11"></a>E11 | [Config/GlobalConfig/TargetAliasConfig.json](../../../../../TurnBasedGameData/Config/GlobalConfig/TargetAliasConfig.json)<br>[Config/GlobalConfig/TargetOperationConfig.json](../../../../../TurnBasedGameData/Config/GlobalConfig/TargetOperationConfig.json) | /AliasDict；/OperationDict |
| <a id="e12"></a>E12 | [Config/GlobalConfig/PriorityConfig.json](../../../../../TurnBasedGameData/Config/GlobalConfig/PriorityConfig.json) | /ConfigList/InsertAbilityPriority；/TurnBasedModifierEventConfigList |
| <a id="e13"></a>E13 | [Config/GlobalConfig/GameCoreConstValue.json](../../../../../TurnBasedGameData/Config/GlobalConfig/GameCoreConstValue.json)<br>[Config/GlobalConfig/JsonEnumDefineConfig.json](../../../../../TurnBasedGameData/Config/GlobalConfig/JsonEnumDefineConfig.json) | /SpeedToDelayDistance；/ModifierCustomEvents；/ForbidRecallModifierEventList；动态枚举 |
| <a id="e14"></a>E14 | [Config/ConfigAbility/Monster/Monster_Common_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_Common_Ability.json) | /AbilityList/0/Modifiers/Local_ListenStanceBreak；对应OnStart初始化 |
| <a id="e15"></a>E15 | [Config/ConfigGlobalModifier/GlobalModifier_Avatar.json](../../../../../TurnBasedGameData/Config/ConfigGlobalModifier/GlobalModifier_Avatar.json)<br>[Config/GlobalConfig/FixPointConst.json](../../../../../TurnBasedGameData/Config/GlobalConfig/FixPointConst.json) | /ModifierMap/M_Ultra_ExtraSP；/SinLut、/TanLut只是数据，未恢复数值运算规范 |
| <a id="e16"></a>E16 | [Config/ConfigGlobalModifier/GlobalModifier_Common_Specific.json](../../../../../TurnBasedGameData/Config/ConfigGlobalModifier/GlobalModifier_Common_Specific.json) | /ModifierMap/StanceBreakState；/ModifierMap/MonsterAllDamageReduce |
| <a id="e17"></a>E17 | [Config/ConfigGlobalModifier/GlobalModifier_Reference.json](../../../../../TurnBasedGameData/Config/ConfigGlobalModifier/GlobalModifier_Reference.json) | /ModifierMap/MReference_DefenceRatioDown |
| <a id="e18"></a>E18 | [Config/GlobalConfig/ConfigManifestPath.json](../../../../../TurnBasedGameData/Config/GlobalConfig/ConfigManifestPath.json)<br>[Config/GlobalConfig/GameCoreConfigPathInfo.json](../../../../../TurnBasedGameData/Config/GlobalConfig/GameCoreConfigPathInfo.json) | /TurnBasedAbilityConfig；/GlobalModifierConfig；/GlobalTaskTemplate；/DirectoryPaths |
| <a id="e19"></a>E19 | [Config/ConfigGlobalTaskListTemplate/GlobalTaskListTemplate.json](../../../../../TurnBasedGameData/Config/ConfigGlobalTaskListTemplate/GlobalTaskListTemplate.json) | /TaskListTemplate/0，Name=Monster_ChangePhase |
| <a id="e20"></a>E20 | [ExcelOutput/AvatarSkillTreeConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarSkillTreeConfig.json) | PointID=1002103, Level=1；PointTriggerKey=PointB3 |
| <a id="e21"></a>E21 | [ExcelOutput/EquipmentConfig.json](../../../../../TurnBasedGameData/ExcelOutput/EquipmentConfig.json)<br>[ExcelOutput/EquipmentSkillConfig.json](../../../../../TurnBasedGameData/ExcelOutput/EquipmentSkillConfig.json)<br>[Config/ConfigAbility/EquipmemtAbility.json](../../../../../TurnBasedGameData/Config/ConfigAbility/EquipmemtAbility.json)<br>[Config/ConfigAbility/Equip/EquipmemtAbility.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Equip/EquipmemtAbility.json) | EquipmentID／SkillID=20000；Ability20000（两个文件均/AbilityList/1） |
| <a id="e22"></a>E22 | [ExcelOutput/RelicSetSkillConfig.json](../../../../../TurnBasedGameData/ExcelOutput/RelicSetSkillConfig.json)<br>[Config/ConfigAbility/RelicAbility.json](../../../../../TurnBasedGameData/Config/ConfigAbility/RelicAbility.json)<br>[Config/ConfigAbility/Equip/RelicAbility.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Equip/RelicAbility.json) | SetID=101, RequireNum=4；Ability51011（两个文件均/AbilityList/1） |
| <a id="e23"></a>E23 | [Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_BlackSwan_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_BlackSwan_00_Ability.json) | /GlobalTemplates/0；/AbilityList/6/Modifiers/M_Advanced_BlackSwan_P01_ListenAddPoison |
| <a id="e24"></a>E24 | [Config/ConfigGlobalTaskListTemplate/GlobalTaskListTemplate_Camera.json](../../../../../TurnBasedGameData/Config/ConfigGlobalTaskListTemplate/GlobalTaskListTemplate_Camera.json)<br>[Config/ConfigAbility/Avatar/Avatar_Hanya_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Hanya_00_Ability.json) | /TaskListTemplate/1，PositionConfigByFormationIndex；寒鸦/AbilityList/4/OnStart/3 |
| <a id="e25"></a>E25 | [ExcelOutput/BattleEventConfig.json](../../../../../TurnBasedGameData/ExcelOutput/BattleEventConfig.json)<br>[ExcelOutput/BattleEventData.json](../../../../../TurnBasedGameData/ExcelOutput/BattleEventData.json)<br>[Config/ConfigAbility/Avatar/Avatar_JingYuan_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_JingYuan_00_Ability.json) | BattleEventID=11203；景元/AbilityList/7/OnStart/4、/AbilityList/9、/AbilityList/12 |
| <a id="e26"></a>E26 | [ExcelOutput/AvatarServantConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarServantConfig.json)<br>[ExcelOutput/AvatarServantSkillConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarServantSkillConfig.json)<br>[ExcelOutput/AvatarServantSkillLink.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarServantSkillLink.json)<br>[Config/ConfigAbility/Avatar/Avatar_Aglaea_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Aglaea_00_Ability.json) | 忆灵数据表；/AbilityList/3/OnStart/1/SuccessTaskList/0 的CreateServant |
| <a id="e27"></a>E27 | [TextMap/TextMapCHS.json](../../../../../TurnBasedGameData/TextMap/TextMapCHS.json) | Hash=10239807114774791393、1724717086252705141、3261446617138354250、3518896888100293040 |

## 附录 B：重要原语的多实例证据

每条位置由实际JSON解析获得。字段是该实例的关键输入摘录，`…`仅表示为阅读省略了其他字段，不表示原文具有省略号。优先选不同文件域，域不足时选其他域或同域不同位置；每类最多展示三个，CSV保留完整字段并集及额外跨域位置。样例含活动变体，因此只是复用证据，不是活跃性证明。

<a id="p-damagebyattackproperty"></a>

### DamageByAttackProperty


| 文件域 | 文件 | JSON Pointer | 实例关键字段 |
|---|---|---|---|
| Avatar | [Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_BlackSwan_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_BlackSwan_00_Ability.json) | `/AbilityList/1/OnStart/1` | TargetType=Alias=AbilityTargetEntity；AttackProperty: DamageType,DamagePercentage,StanceValue,SPHitRatio,AttackType |
| Monster | [Config/ConfigAbility/Monster/Monster_AetherDivide_AML_Elite01_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_AetherDivide_AML_Elite01_00_Ability.json) | `/AbilityList/1/OnStart/7` | TargetType=Alias=AbilityTargetEntity；AttackProperty: DamageType,DamagePercentage,SPHitRatio,AttackType |
| Equip | [Config/ConfigAbility/Equip/Equip33.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Equip/Equip33.json) | `/AbilityList/0/Modifiers/MEquip_23042_Sub/_CallbackList/0/CallbackConfig/1/SuccessTaskList/0` | TargetType=Alias=AttackTargetList；AttackProperty: DamageType,DamageValue,AttackType |

<a id="p-modifydamagedata"></a>

### ModifyDamageData


| 文件域 | 文件 | JSON Pointer | 实例关键字段 |
|---|---|---|---|
| Avatar | [Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_BlackSwan_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_BlackSwan_00_Ability.json) | `/AbilityList/12/Modifiers/MAvatar_Advanced_BlackSwan_00_Rank01_SubOnEnemy/_CallbackList/1/CallbackConfig/0/SuccessTaskList/0/SuccessTaskList/0` | 本实例没有附加字段；默认行为仍未知 |
| Monster | [Config/ConfigAbility/Monster/Monster_AetherDivide_W1_Mecha03_02_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_AetherDivide_W1_Mecha03_02_Ability.json) | `/GlobalModifiers/Monster_AetherDivide_Company_Coin_Elite/_CallbackList/2/CallbackConfig/1` | 本实例没有附加字段；默认行为仍未知 |
| Equip | [Config/ConfigAbility/Equip/Equip30.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Equip/Equip30.json) | `/AbilityList/0/Modifiers/MRelic_123_Sub2/_CallbackList/0/CallbackConfig/0/FailedTaskList/0` | 本实例没有附加字段；默认行为仍未知 |

<a id="p-healhp"></a>

### HealHP


| 文件域 | 文件 | JSON Pointer | 实例关键字段 |
|---|---|---|---|
| Avatar | [Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Huohuo_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Huohuo_00_Ability.json) | `/AbilityList/3/OnStart/3` | TargetType=Alias=AbilityTargetEntity；FormulaType=HealByHealerMaxHP；HealPercentage=动态表达式(AQAR)；ModifyValue=动态表达式(AQAR) |
| Monster | [Config/ConfigAbility/Monster/Monster_AetherDivide_Add_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_AetherDivide_Add_Ability.json) | `/AbilityList/1/Modifiers/MMonster_AetherDivide_Add_Challenge_02_Natasha_Heal_Check/_CallbackList/0/CallbackConfig/0` | TargetType=Alias=ModifierOwnerEntity；FormulaType=HealByTargetMaxHP；HealPercentage=动态表达式(AQAR) |
| Equip | [Config/ConfigAbility/Equip/Equip36.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Equip/Equip36.json) | `/AbilityList/1/Modifiers/MEquip_23051_Main/_CallbackList/0/CallbackConfig/0/SuccessTaskList/1` | TargetType=Alias=AllTeamMember；HealPercentage=动态表达式(AQAR) |

<a id="p-initshield"></a>

### InitShield


| 文件域 | 文件 | JSON Pointer | 实例关键字段 |
|---|---|---|---|
| Avatar | [Config/ConfigAbility/Avatar/Avatar_AetherDivide_Perk_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_AetherDivide_Perk_Ability.json) | `/AbilityList/15/Modifiers/MAvatar_AetherDivide_Add_Perk_0014_Shield/_CallbackList/2/CallbackConfig/0` | TargetType=Alias=ModifierOwnerEntity；FormulaType=ShieldByTargetMaxHP |
| Monster | [Config/ConfigAbility/Monster/Monster_AetherDivide_Add_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_AetherDivide_Add_Ability.json) | `/AbilityList/0/Modifiers/MMonster_AetherDivide_Add_Challenge_01_Gepard_Shield_Shield/_CallbackList/2/CallbackConfig/0` | TargetType=Alias=ModifierOwnerEntity；FormulaType=ShieldByTargetMaxHP |
| Equip | [Config/ConfigAbility/Equip/EquipmemtAbility.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Equip/EquipmemtAbility.json) | `/AbilityList/113/Modifiers/MEquip_24002_Shield/_CallbackList/1/CallbackConfig/1` | TargetType=Alias=ModifierOwnerEntity |

<a id="p-addmodifier"></a>

### AddModifier


| 文件域 | 文件 | JSON Pointer | 实例关键字段 |
|---|---|---|---|
| Avatar | [Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_BlackSwan_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_BlackSwan_00_Ability.json) | `/AbilityList/3/OnStart/4` | TargetType=Alias=AbilityTargetAndAdjoinEntity；ModifierName=MAvatar_Advanced_BlackSwan_00_DefenceDown；ReferenceModifierName=MReference_DefenceRatioDown；LifeTime=动态表达式(AQAR)；DynamicValues（存在） |
| Monster | [Config/ConfigAbility/Monster/Monster_AetherDivide_Add_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_AetherDivide_Add_Ability.json) | `/AbilityList/0/Modifiers/MMonster_AetherDivide_Add_Challenge_01_Gepard_Shield_Caster_Add/_CallbackList/0/CallbackConfig/0` | TargetType=Alias=Caster；ModifierName=MMonster_AetherDivide_Add_Challenge_01_Gepard_Shield_Caster |
| Equip | [Config/ConfigAbility/Equip/Equip30.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Equip/Equip30.json) | `/AbilityList/0/Modifiers/MRelic_123_Main/_CallbackList/1/CallbackConfig/0/SuccessTaskList/0` | TargetType=Alias=Caster；ModifierName=MRelic_123_Sub1 |

<a id="p-removemodifier"></a>

### RemoveModifier


| 文件域 | 文件 | JSON Pointer | 实例关键字段 |
|---|---|---|---|
| Avatar | [Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_BlackSwan_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_BlackSwan_00_Ability.json) | `/AbilityList/8/OnStart/13` | TargetType=Alias=AllEnemy；ModifierName=M_Advanced_BlackSwan_00_Maze_StopAddDot |
| Monster | [Config/ConfigAbility/Monster/Monster_AetherDivide_AML_Elite01_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_AetherDivide_AML_Elite01_00_Ability.json) | `/AbilityList/9/OnStart/7` | TargetType=Alias=Caster；ModifierName=MMonster_AML_Elite01_00_ShootEff_Arrow |
| Equip | [Config/ConfigAbility/Equip/Equip30.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Equip/Equip30.json) | `/AbilityList/0/Modifiers/MRelic_123_Main/_CallbackList/0/CallbackConfig/0/SuccessTaskList/0` | TargetType=Alias=Caster；ModifierName=MRelic_123_Sub1 |

<a id="p-removeselfmodifier"></a>

### RemoveSelfModifier


| 文件域 | 文件 | JSON Pointer | 实例关键字段 |
|---|---|---|---|
| Avatar | [Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_BlackSwan_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_BlackSwan_00_Ability.json) | `/AbilityList/10/Modifiers/M_Advanced_BlackSwan_00_SkillTree02/_CallbackList/0/CallbackConfig/3` | 本实例没有附加字段；默认行为仍未知 |
| Monster | [Config/ConfigAbility/Monster/Monster_AetherDivide_AML_Elite01_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_AetherDivide_AML_Elite01_00_Ability.json) | `/AbilityList/10/Modifiers/MMonster_AML_Elite01_00_ListenDeath_Action_Show/_CallbackList/0/CallbackConfig/2` | 本实例没有附加字段；默认行为仍未知 |
| Equip | [Config/ConfigAbility/Equip/Equip33.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Equip/Equip33.json) | `/AbilityList/3/Modifiers/MRelic_126_Sub/_CallbackList/1/CallbackConfig/0/SuccessTaskList/1` | 本实例没有附加字段；默认行为仍未知 |

<a id="p-stackproperty"></a>

### StackProperty


| 文件域 | 文件 | JSON Pointer | 实例关键字段 |
|---|---|---|---|
| Avatar | [Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_BlackSwan_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_BlackSwan_00_Ability.json) | `/AbilityList/12/Modifiers/MAvatar_Advanced_BlackSwan_00_Rank01_WindResistanceDown/_CallbackList/0/CallbackConfig/1` | TargetType=Alias=ModifierOwnerEntity；Property=WindResistanceDelta；PropertyValue=动态表达式(AAABAAMR) |
| Monster | [Config/ConfigAbility/Monster/Monster_AetherDivide_Add_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_AetherDivide_Add_Ability.json) | `/GlobalModifiers/MMonster_AetherDivide_Add_Champion/_CallbackList/0/CallbackConfig/0` | TargetType=Alias=ModifierOwnerEntity；Property=HPAddedRatio；PropertyValue=动态表达式(AQAR) |
| Equip | [Config/ConfigAbility/Equip/Equip30.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Equip/Equip30.json) | `/AbilityList/0/Modifiers/MRelic_123_Sub1/_CallbackList/0/CallbackConfig/0` | TargetType=Alias=ModifierOwnerEntity；Property=SpeedAddedRatio；PropertyValue=动态表达式(AQAR) |

<a id="p-setmodifiervalue"></a>

### SetModifierValue


| 文件域 | 文件 | JSON Pointer | 实例关键字段 |
|---|---|---|---|
| Avatar | [Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Huohuo_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Huohuo_00_Ability.json) | `/AbilityList/10/OnStart/0/TaskList/0/SuccessTaskList/1` | TargetType=Alias=ParamEntity；ModifierName=MAvatar_Advanced_Huohuo_Passive_HealMark；ValueType=LifeTime；ModifyFunction=Add |
| Monster | [Config/ConfigAbility/Monster/Monster_AetherDivide_W1_Mecha03_02_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_AetherDivide_W1_Mecha03_02_Ability.json) | `/AbilityList/8/OnStart/10/TaskList/5` | TargetType=Alias=ParamEntity；ModifierName=Monster_AetherDivide_Company_Coin_Elite；ModifyFunction=Add |
| BattleEvent | [Config/ConfigAbility/BattleEvent/Avatar_HeliobusActionAbilityDamageReflect_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/BattleEvent/Avatar_HeliobusActionAbilityDamageReflect_Ability.json) | `/AbilityList/2/Modifiers/Modifier_Avatar_HeliobusActionAbilityDamageReflect/_CallbackList/0/CallbackConfig/0/SuccessTaskList/8/SuccessTaskList/0/FailedTaskList/0` | ModifierName=Modifier_Avatar_HeliobusActionAbilityDamageReflect；ModifyFunction=Add |

<a id="p-setmodifierdynamicvalue"></a>

### SetModifierDynamicValue


| 文件域 | 文件 | JSON Pointer | 实例关键字段 |
|---|---|---|---|
| Avatar | [Config/ConfigAbility/Avatar/Avatar_Aglaea_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Aglaea_00_Ability.json) | `/GlobalTemplates/0/TaskList/0/SuccessTaskList/0` | ModifierName=MAvatar_Aglaea_Rank06_Effect；DynamicKey=MDF_PropertyValue2；NewValue=动态表达式(AQAR) |
| Monster | [Config/ConfigAbility/Monster/Monster_W2_Feixiao_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_W2_Feixiao_00_Ability.json) | `/GlobalModifiers/Monster_W2_Feixiao_00_AlreadyConnect/_CallbackList/1/CallbackConfig/2` | ModifierName=Monster_W2_Feixiao_00_SummonMinions；DynamicKey=MDF_LostConnect；NewValue=常量1 |
| Equip | [Config/ConfigAbility/Equip/Equip33.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Equip/Equip33.json) | `/AbilityList/0/Modifiers/MEquip_23042_Sub/_CallbackList/0/CallbackConfig/2` | TargetType=Alias=ModifierOwnerSummoner；ModifierName=MEquip_23042_Main；DynamicKey=_LoseHPTotal；NewValue=常量0 |

<a id="p-setdynamicvaluebymodifiervalue"></a>

### SetDynamicValueByModifierValue


| 文件域 | 文件 | JSON Pointer | 实例关键字段 |
|---|---|---|---|
| Avatar | [Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Huohuo_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Huohuo_00_Ability.json) | `/GlobalModifiers/MAvatar_Advanced_Huohuo_Passive_HealMark/_CallbackList/1/CallbackConfig/0` | ModifierName=MAvatar_Advanced_Huohuo_Passive_HealMark；ValueType=LifeTime；DynamicKey=Huohuo_Passive_HotCount；ReadTargetType=Alias=ModifierOwnerEntity |
| Monster | [Config/ConfigAbility/Monster/Monster_AetherDivide_W1_Mecha03_02_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_AetherDivide_W1_Mecha03_02_Ability.json) | `/GlobalModifiers/Monster_AetherDivide_Company_Coin_Elite/_CallbackList/2/CallbackConfig/0` | DynamicKey=ModifierLayers |
| Equip | [Config/ConfigAbility/Equip/Equip30.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Equip/Equip30.json) | `/AbilityList/2/Modifiers/MEquip_23036_Effect/_CallbackList/2/CallbackConfig/0` | ValueType=Layer；DynamicKey=_Layer |

<a id="p-modifyspnew"></a>

### ModifySPNew


| 文件域 | 文件 | JSON Pointer | 实例关键字段 |
|---|---|---|---|
| Avatar | [Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_BlackSwan_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_BlackSwan_00_Ability.json) | `/AbilityList/6/Modifiers/M_Advanced_BlackSwan_Rank04_Listener/_CallbackList/0/CallbackConfig/0/SuccessTaskList/0/SuccessTaskList/0` | TargetType=Alias=Caster；AddValue=动态表达式(AQAR) |
| Monster | [Config/ConfigAbility/Monster/Monster_AetherDivide_Common_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_AetherDivide_Common_Ability.json) | `/AbilityList/9/Modifiers/MMonster_AetherDivide_Common_Tutorial_01_ADDSP/_CallbackList/0/CallbackConfig/0/TaskList/0` | TargetType=Alias=ParamEntity；FixedAddValue=常量1 |
| Equip | [Config/ConfigAbility/Equip/Equip30.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Equip/Equip30.json) | `/AbilityList/4/Modifiers/MEquip_20021_Main/_CallbackList/0/CallbackConfig/0/SuccessTaskList/1` | TargetType=Alias=Caster；AddValue=动态表达式(AQAR) |

<a id="p-modifyspecialsp"></a>

### ModifySpecialSP


| 文件域 | 文件 | JSON Pointer | 实例关键字段 |
|---|---|---|---|
| Avatar | [Config/ConfigAbility/Avatar/Avatar_Acheron_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Acheron_00_Ability.json) | `/AbilityList/3/OnStart/1/SuccessTaskList/0` | TargetType=Alias=Caster；FixedAddValue=动态表达式(AQAR) |
| Monster | [Config/ConfigAbility/Monster/Monster_W2_Feixiao_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_W2_Feixiao_00_Ability.json) | `/GlobalModifiers/Monster_W2_Feixiao_00_Main4/_CallbackList/0/CallbackConfig/0/TaskList/5` | TargetType=Alias=ParamEntity；FixedAddValue=常量12 |
| BattleEvent | [Config/ConfigAbility/BattleEvent/Activity_LuckyScroll_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/BattleEvent/Activity_LuckyScroll_Ability.json) | `/AbilityList/10/OnStart/6/TaskList/0/SuccessTaskList/2` | TargetType=Alias=ParamEntity；FixedAddValue=动态表达式(AQABAQMR) |

<a id="p-modifyteamboostpoint"></a>

### ModifyTeamBoostPoint


| 文件域 | 文件 | JSON Pointer | 实例关键字段 |
|---|---|---|---|
| Avatar | [Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Sparkle_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Sparkle_00_Ability.json) | `/AbilityList/7/OnStart/5/SuccessTaskList/0` | ModifyValue=动态表达式(AQAAAAIR)；ModifyFunction=Add |
| Monster | [Config/ConfigAbility/Monster/Monster_SW_Boss_01_Ability_IF.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_SW_Boss_01_Ability_IF.json) | `/AbilityList/22/OnStart/6` | ModifyValue=动态表达式(AQAR)；ModifyFunction=Add |
| Equip | [Config/ConfigAbility/Equip/Equip30.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Equip/Equip30.json) | `/AbilityList/3/Modifiers/MEquip_23037_Main/_CallbackList/1/CallbackConfig/1/SuccessTaskList/0` | ModifyValue=常量1；ModifyFunction=Add |

<a id="p-modifyactiondelay"></a>

### ModifyActionDelay


| 文件域 | 文件 | JSON Pointer | 实例关键字段 |
|---|---|---|---|
| Avatar | [Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Sam_00_Ability.json) | `/AbilityList/10/OnStart/3` | TargetType=Alias=Caster；AddNormalizedValue=常量-1 |
| Monster | [Config/ConfigAbility/Monster/Monster_AetherDivide_W1_Soldier01_02_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_AetherDivide_W1_Soldier01_02_Ability.json) | `/AbilityList/2/OnStart/6` | TargetType=Alias=AbilityTargetEntity；AddNormalizedValue=动态表达式(AQAR) |
| Equip | [Config/ConfigAbility/Equip/Equip32.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Equip/Equip32.json) | `/AbilityList/1/Modifiers/MEquip_23040_Main/_CallbackList/1/CallbackConfig/0/SuccessTaskList/0` | TargetType=Alias=ModifierOwnerEntity；AddNormalizedValue=动态表达式(AQAOEQ==) |

<a id="p-damagestance"></a>

### DamageStance


| 文件域 | 文件 | JSON Pointer | 实例关键字段 |
|---|---|---|---|
| Avatar | [Config/ConfigAbility/Avatar/Avatar_Constance_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Constance_00_Ability.json) | `/AbilityList/10/Modifiers/MAvatar_Constance_00_Rank01_ReduceStance/_CallbackList/0/CallbackConfig/0/TaskList/2` | 本实例没有附加字段；默认行为仍未知 |
| Monster | [Config/ConfigAbility/Monster/Monster_AML_Boss_00_Ability_IF.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_AML_Boss_00_Ability_IF.json) | `/AbilityList/5/OnStart/7` | 本实例没有附加字段；默认行为仍未知 |
| BattleEvent | [Config/ConfigAbility/BattleEvent/Avatar_MissionBattleEvent60019_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/BattleEvent/Avatar_MissionBattleEvent60019_Ability.json) | `/AbilityList/1/OnStart/10` | 本实例没有附加字段；默认行为仍未知 |

<a id="p-turninsertability"></a>

### TurnInsertAbility


| 文件域 | 文件 | JSON Pointer | 实例关键字段 |
|---|---|---|---|
| Avatar | [Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_BlackSwan_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_BlackSwan_00_Ability.json) | `/AbilityList/7/Modifiers/StageAbility_Maze_BlackSwan_Modifier/_CallbackList/0/CallbackConfig/0/SuccessTaskList/0` | TargetType=Alias=Caster；AbilityName=Avatar_Advanced_BlackSwan_00_SkillMazeInLevel_Insert；InsertAbilityPriority=AvatarBuffSelf |
| Monster | [Config/ConfigAbility/Monster/Monster_AetherDivide_AML_Minion04_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_AetherDivide_AML_Minion04_00_Ability.json) | `/AbilityList/0/Modifiers/Monster_AetherDivide_AML_Minion04_00_OverHeat/_CallbackList/0/CallbackConfig/0/SuccessTaskList/0` | TargetType=Alias=Caster；AbilityName=Monster_AetherDivide_AML_Minion04_00_OverheatEffect；InsertAbilityPriority=MonsterBuffSelf |
| BattleEvent | [Config/ConfigAbility/BattleEvent/Activity_LuckyScroll_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/BattleEvent/Activity_LuckyScroll_Ability.json) | `/AbilityList/13/Modifiers/Modifier_LevelAbility_Activity_LuckyScroll_MindControl_EnterBattle/_CallbackList/0/CallbackConfig/0` | TargetType=Alias=LevelEntity；AbilityName=LevelAbility_Activity_LuckyScroll_Hunting_StartWarning；InsertAbilityPriority=LevelPerformMonster |

<a id="p-summonmonster"></a>

### SummonMonster


| 文件域 | 文件 | JSON Pointer | 实例关键字段 |
|---|---|---|---|
| Monster | [Config/ConfigAbility/Monster/Monster_AetherDivide_W1_Mecha03_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_AetherDivide_W1_Mecha03_00_Ability.json) | `/AbilityList/10/OnStart/3/SuccessTaskList/0` | SummonMonsterDataList（存在） |
| BattleEvent | [Config/ConfigAbility/BattleEvent/Avatar_HeliobusActionAbilityFormChange_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/BattleEvent/Avatar_HeliobusActionAbilityFormChange_Ability.json) | `/AbilityList/2/Modifiers/Modifier_Avatar_HeliobusActionAbilityFormChange/_CallbackList/0/CallbackConfig/3` | SummonMonsterDataList（存在） |
| Level | [Config/ConfigAbility/Level/Level_Activity_ActivitySummon_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Level/Level_Activity_ActivitySummon_Ability.json) | `/AbilityList/13/Modifiers/Modifier_ActivitySummon_AutoSummonMonster/_CallbackList/0/CallbackConfig/0/SuccessTaskList/1` | SummonMonsterDataList（存在） |

<a id="p-forcekill"></a>

### ForceKill


| 文件域 | 文件 | JSON Pointer | 实例关键字段 |
|---|---|---|---|
| Avatar | [Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Sam_00_Ability.json) | `/AbilityList/11/Modifiers/MAvatar_Advanced_Sam_00_PassiveSkill/_CallbackList/0/CallbackConfig/0` | TargetType=复合对象 |
| Monster | [Config/ConfigAbility/Monster/Monster_AetherDivide_W1_Mecha01_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_AetherDivide_W1_Mecha01_00_Ability.json) | `/AbilityList/0/Modifiers/MMonster_AetherDivide_W1_Mecha_01_00_Passive/_CallbackList/0/CallbackConfig/0` | TargetType=Alias=Caster |
| BattleEvent | [Config/ConfigAbility/BattleEvent/Activity_LuckyScroll_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/BattleEvent/Activity_LuckyScroll_Ability.json) | `/AbilityList/0/Modifiers/Modifier_BattleEventAbility_Activity_LuckyScroll_TimerFirstPart/_CallbackList/0/CallbackConfig/2/FailedTaskList/2/FailedTaskList/0/SuccessTaskList/5` | TargetType=Alias=AllDarkTeam |

<a id="p-setdieimmediately"></a>

### SetDieImmediately


| 文件域 | 文件 | JSON Pointer | 实例关键字段 |
|---|---|---|---|
| Avatar | [Config/ConfigAbility/Avatar/Avatar_AetherDivide_AML_Minion02_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_AetherDivide_AML_Minion02_00_Ability.json) | `/AbilityList/6/Modifiers/MAvatar_AML_Minion02_00_Skill03_Mark/_CallbackList/0/CallbackConfig/0` | 本实例没有附加字段；默认行为仍未知 |
| Monster | [Config/ConfigAbility/Monster/Monster_AetherDivide_W1_Mecha01_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_AetherDivide_W1_Mecha01_00_Ability.json) | `/AbilityList/5/OnStart/8` | 本实例没有附加字段；默认行为仍未知 |
| BattleEvent | [Config/ConfigAbility/BattleEvent/Activity_LuckyScroll_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/BattleEvent/Activity_LuckyScroll_Ability.json) | `/AbilityList/19/OnStart/8` | TargetType=Alias=Caster |

<a id="p-createservant"></a>

### CreateServant


| 文件域 | 文件 | JSON Pointer | 实例关键字段 |
|---|---|---|---|
| Avatar | [Config/ConfigAbility/Avatar/Avatar_Aglaea_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Aglaea_00_Ability.json) | `/AbilityList/3/OnStart/1/SuccessTaskList/0` | ServantID=常量11402；DynamicValues（存在） |
| Avatar | [Config/ConfigAbility/Avatar/Avatar_Aglaea_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Aglaea_00_Ability.json) | `/AbilityList/12/OnStart/1/SuccessTaskList/0` | ServantID=常量11402；DynamicValues（存在） |
| Avatar | [Config/ConfigAbility/Avatar/Avatar_Aglaea_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Aglaea_00_Ability.json) | `/AbilityList/15/OnStart/0/SuccessTaskList/0` | ServantID=常量11402；DynamicValues（存在） |

<a id="p-createbattleevent"></a>

### CreateBattleEvent


| 文件域 | 文件 | JSON Pointer | 实例关键字段 |
|---|---|---|---|
| Avatar | [Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Sam_00_Ability.json) | `/AbilityList/10/OnStart/1` | EventID=常量113101；DynamicValues（存在） |
| Monster | [Config/ConfigAbility/Monster/Monster_W1_CocoliaP1_00_Ability_RL.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_W1_CocoliaP1_00_Ability_RL.json) | `/AbilityList/0/Modifiers/Monster_W1_CocoliaP1_00_RL_LowHP/_CallbackList/1/CallbackConfig/0/SuccessTaskList/2` | EventID=常量20001；DynamicValues（存在） |
| BattleEvent | [Config/ConfigAbility/BattleEvent/Activity_LuckyScroll_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/BattleEvent/Activity_LuckyScroll_Ability.json) | `/AbilityList/13/OnAdd/1/FailedTaskList/0` | EventID=常量62006 |

<a id="p-fireprojectile"></a>

### FireProjectile


| 文件域 | 文件 | JSON Pointer | 实例关键字段 |
|---|---|---|---|
| Avatar | [Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Jingliu_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Jingliu_00_Ability.json) | `/AbilityList/3/OnStart/5` | OnProjectileHit（存在） |
| Monster | [Config/ConfigAbility/Monster/Monster_AetherDivide_AML_Elite01_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_AetherDivide_AML_Elite01_00_Ability.json) | `/AbilityList/1/OnStart/5` | 本实例没有附加字段；默认行为仍未知 |
| BattleEvent | [Config/ConfigAbility/BattleEvent/Activity_LuckyScroll_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/BattleEvent/Activity_LuckyScroll_Ability.json) | `/AbilityList/25/TaskListTemplate/1/TaskList/1` | TargetType=Alias=ParamEntity |

<a id="p-includetasklisttemplate"></a>

### IncludeTaskListTemplate


| 文件域 | 文件 | JSON Pointer | 实例关键字段 |
|---|---|---|---|
| Avatar | [Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_BlackSwan_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_BlackSwan_00_Ability.json) | `/AbilityList/6/Modifiers/M_Advanced_BlackSwan_P01_ListenAddPoison/_CallbackList/0/CallbackConfig/0/SuccessTaskList/0` | Name=TAvatar_Advanced_BlackSwan_AddDOT；DynamicValues（存在） |
| Monster | [Config/ConfigAbility/Monster/Monster_AetherDivide_W1_Soldier04_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_AetherDivide_W1_Soldier04_00_Ability.json) | `/AbilityList/4/Modifiers/Monster_AetherDivide_W1_Soldier04_00_SkillP01_ListenTeamMateDie/_CallbackList/0/CallbackConfig/0` | Name=TaskList_W1_Soldier04_00_SkillP01_OnDieOrEscape |
| Equip | [Config/ConfigAbility/Equip/Equip34.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Equip/Equip34.json) | `/AbilityList/13/Modifiers/MRelic_321_Main/_CallbackList/0/CallbackConfig/0` | Name=Ability53211_GlobalTemplates |

<a id="p-loopexecutetasklist"></a>

### LoopExecuteTaskList


| 文件域 | 文件 | JSON Pointer | 实例关键字段 |
|---|---|---|---|
| Avatar | [Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_BlackSwan_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_BlackSwan_00_Ability.json) | `/GlobalTemplates/0/TaskList/0/TaskList/1` | MaxLoopCount=动态表达式(AQAR)；TaskList（存在） |
| Monster | [Config/ConfigAbility/Monster/Monster_AetherDivide_W1_Mecha03_01_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Monster/Monster_AetherDivide_W1_Mecha03_01_Ability.json) | `/AbilityList/5/OnStart/12` | MaxLoopCount=常量5；TaskList（存在） |
| Equip | [Config/ConfigAbility/Equip/EquipmemtAbility.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Equip/EquipmemtAbility.json) | `/AbilityList/76/Modifiers/MEquip_23001_Main/_CallbackList/0/CallbackConfig/2/SuccessTaskList/1` | MaxLoopCount=动态表达式(AQAR)；TaskList（存在） |

## 附录 C：复算与核查

分类注释以 CSV 为交付基准，可人工修订；下列标准库代码可独立复算全量计数、13 域统计，并核对 CSV 中的代表JSON Pointer和类型，无须保留临时分析脚本。由 `HSR-Battle-Simulator` 根目录运行，读取兄弟数据仓库，不写入它。分类汇总从CSV读取，是本次语义标注的复算，不是自动语义证明。

```python
import csv, json
from collections import Counter, defaultdict
from pathlib import Path

root = Path('../TurnBasedGameData')
inventory = Path('docs/investigations/phase-0-combat-runtime/'
                 'combat-primitive-inventory.csv')
def domain(p):
    parts = p.relative_to(root / 'Config/ConfigAbility').parts
    if len(parts) > 1:
        return parts[0]
    if p.stem == 'EquipmemtAbility': return 'Equip'
    if p.stem == 'RelicAbility': return 'Relic'
    if p.stem.startswith('BattleEventAbility') or p.stem == 'StageBattleEventAbility':
        return 'BattleEvent'
    return 'Common'

def walk(x):
    if isinstance(x, dict):
        if '$type' in x: yield x['$type']
        for v in x.values(): yield from walk(v)
    elif isinstance(x, list):
        for v in x: yield from walk(v)

total, files = Counter(), Counter()
by_domain, domain_files = defaultdict(Counter), defaultdict(Counter)
paths = sorted(p for p in (root/'Config/ConfigAbility').rglob('*.json')
               if not p.name.endswith('.layout.json'))
for p in paths:
    counts = Counter(walk(json.loads(p.read_text(encoding='utf-8-sig'))))
    total.update(counts); files.update(counts.keys())
    by_domain[domain(p)].update(counts)
    domain_files[domain(p)].update(counts.keys())
rows = list(csv.DictReader(inventory.open(encoding='utf-8-sig', newline='')))
assert len(paths) == 1519 and len(total) == len(rows) == 1052
assert sum(total.values()) == 497696
assert len({r['类型'] for r in rows}) == len(rows)
for r in rows:
    t = r['类型']
    assert total[t] == int(r['出现次数']) and files[t] == int(r['涉及文件数'])
    for g in by_domain:
        assert by_domain[g][t] == int(r[g+'_出现次数'])
        assert domain_files[g][t] == int(r[g+'_涉及文件数'])
    obj = json.loads((root/r['代表文件']).read_text(encoding='utf-8-sig'))
    for key in r['JSON_Pointer'].lstrip('/').split('/'):
        key = key.replace('~1', '/').replace('~0', '~')
        obj = obj[int(key)] if isinstance(obj, list) else obj[key]
    assert obj['$type'] == t
print(Counter(r['战斗相关性'] for r in rows))
print('计数、域频次与代表引用核查通过')
```

最终核查：完整清单的总数与各域频次一致；代表位置、附录多实例位置和来源链接均实际解析核对；重复定义未静默丢弃；外部正文经配置代理取得。模拟器仓库只新增本报告和CSV；数据仓库仍保持干净。没有可运行模拟器，因此没有添加或声称通过战斗行为测试。
