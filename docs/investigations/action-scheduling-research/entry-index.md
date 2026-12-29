# 入口、字段与优先级索引

扫描快照为 `TurnBasedGameData` `dde48a7383175f4f12782d145f57c3054d3a5c93`。Git 树下 `Config` 的 **132,664 个 JSON blob** 全部解析，合计 1,161,840,439 字节，0 个解析失败，识别 4,623 种不同原始 `$type`。另外读取 14 张 `ExcelOutput` 实体和技能表作关联，统计表的主体只计 `Config`。正式服快照也携带测试、活动、旧变体、货币战争及实时/独立小游戏配置；次数是**静态节点出现次数**，包括各变体。它们各自的装载与可达性需由具体场景约束。

## 调度入口族

| 类型或接口 | 次数 | 作用域与相邻字段 |
| --- | ---: | --- |
| `TurnInsertAbility` | 2,129 | 572 个来源文件。主键 `InsertAbilityPriority`、条件覆盖、`PreCheck`、`ActivePredicate`、目标掩码、可见性、终局和禁动开关 |
| `TurnInsertAction` | 361 | 112 个来源文件。`InsertActionPriority`、技能类别/动态索引、可插 Ultra、准备 Ability、自动选目标、提前/取消演出、费用开关、连续标签、自定义标记 |
| `TurnInsertAssistantAbility` | 5 | 公共支援 Modifier，动态 `AssistantAbilityID` 选择，五次带 `AbortBehaviorFlags`，五次均无上述两种优先级字段 |
| `AutoUseUltraSkill` / `AITryInsertUltra` | 94 / 2 | 自动/AI 提出终结技的配置入口。玩家输入另有等待和准备观测点，无法按配置次数统计用户提交 |
| `UseSkill` / `UseSkillOneMore` | 3,608 / 39 | AI 或容器选择技能及配置子技能续演。后者有 `ChildSkillIndex`，31 条显式 `SkillType`；全局队列与自然计时身份未知 |
| `TriggerAbility` / 模板调用 | 6,491 / 5,815 普通 include / 64 全局 include / 151 并行 template | 局部调用或外层配置可达边，部分模板本身包含插入任务。触发 Ability 与独立 Ability 插入使用不同序列化入口 |
| 条件、队列查询与取消 | 751 `TurnInsertAbilityCondition`、1 `TurnInsertAbilityConditionBase`、27 `AbortInsertAbility` | 条件类型 `AbilityOwnerInsertCount` 104、`AbilityOwnerInsertUnusedCount` 647；各 `Count` 的固定或表达式值见原始节点。另有 `ByHasInsertAbilityPending` 5、`ByCompareNextUnusedInsertAction` 6、`ByCompareUnusedInsertAbilityCount` 6、`ByCompareUnusedUltraSkillCount` 5、`ByHaveInsertUltraWait` 6、`ByIsFirstInsertAbilityInQueue` 1。`ForceKill` 543 条中 15 条显式 `AbortUnusedInsertAbility=true` |
| 行动量与续行 | 772 `SetActionDelay`、684 `ModifyActionDelay`、50 `SetActionDelayNearTarget`、26 `SetupActionDelayLink`、9 `ForceSyncActionDelayLink`、13 `ResetActionDelay`、184 `ModifyCurrentSkillDelayCost` | 另有锁、解除、重定向、状态写入和当前行动实体设置；维护自然行动槽和相对顺位的配置与请求入口并存 |
| 实体与倒计时 | 642 `CreateBattleEvent`、12 `CreateServant`、6 `CreateBattleEventServant` | 实体创建、事件 ID、速度、行动量与事件 Ability。另有场景创建、后端创建、卸载、换所有者和支援按钮 |
| 生命周期与保护邻接 | 16 `PauseToTurnEnd`、10 `WaitForTurnEnd`、2,012 `DamagePerformFinish`、7 `PauseGameModeToState` | 同时索引回合、攻击、技能阶段、行动插入和 Ability 插入事件。显式 `Pause`、`GoNextImmediately` 在不同节点有不同存在性 |
| 表现与其他模式 | 186 `InsertBattlePerform`、33 `RtInsertSkill`、120 `DiceCombatTaskConfig_InsertAbility` | 归入独立观测族。`InsertBattlePerform` 的等待谓词与演出任务相连；`RtInsertSkill` 有独立枚举；骰子玩法有自身 `InsertAbilitys` 和任务类型 |

## 两套优先级表及实际使用

声明来自 `Config/GlobalConfig/PriorityConfig.json#/ConfigList`。下表只统计**对应任务直接字段**，0 表示未见该字段使用此键。省略是属性不存在，和显式 `PROG_Default` 分别计数。数值体现配置映射，比较方向、缺省字段取值、不同类别之间是否可比均待证。

### `TurnInsertAction.InsertActionPriority`

361 条中显式 162，省略 **199**。有一处实际键在该组声明中缺席。

| 键 | 声明值 | 次数 |
| --- | ---: | ---: |
| `PROG_Default` | 0 | 0 |
| `StartElationTime` | 50 | 2 |
| `RestartElationTime` | 51 | 1 |
| `Summon_Activity` | 100 | 4 |
| `Character_AssistSkill` | 101 | 5 |
| `Character_ChainSkill` | 102 | 136 |
| `ElationTime` | 150 | 0 |
| `Windfury` | 200 | 13 |
| `SkillInterception` | 300 | 0 |
| `LevelPerformAvatar` | 此表未声明 | 1 |

`LevelPerformAvatar` 定位 `Config/ConfigAbility/BattleEvent/GridFight/4.4/AvatarAbility/BattleEvent_GridFight_MortenaxBlade_00_Ability.json#/AbilityList/7/Modifiers/MBattleEvent_GridFight_MortenaxBlade_00_Passive/_CallbackList/1/CallbackConfig/0/SuccessTaskList/0`。它在 Ability 表有值 15。Action 端按何规则解释该字面、该样本实际是否装载，均保留未知。

### `TurnInsertAbility.InsertAbilityPriority`

2,129 条中显式 2,037，省略 **92**。以下是完整声明与命中对照。

| 键 | 声明值 | 次数 |
| --- | ---: | ---: |
| `Highest` | 0 | 14 |
| `LevelPerformAvatarInsert` | 14 | 20 |
| `LevelPerformAvatar` | 15 | 93 |
| `LevelPerformMonster` | 25 | 101 |
| `MonsterForceKill` | 34 | 79 |
| `MonsterChangePhase` | 35 | 272 |
| `UseElationSkill` | 44 | 12 |
| `AvatarReviveSelf` | 45 | 39 |
| `AvatarHealSelf` | 48 | 5 |
| `AvatarReviveOthers` | 55 | 20 |
| `AvatarHealOthers` | 58 | 13 |
| `MonsterBattleCry` | 60 | 85 |
| `MonsterChangeState` | 62 | 156 |
| `DuringElationTime_MonsterReviveSelf` | 71 | 0 |
| `DuringElationTime_MonsterHealSelf` | 72 | 0 |
| `DuringElationTime_MonsterReviveOthers` | 73 | 0 |
| `DuringElationTime_MonsterHealOthers` | 74 | 0 |
| `DuringElationTime_MonsterBuffSelf_Elation` | 75 | 0 |
| `DuringElationTime_MonsterBuffOthers_Elation` | 76 | 0 |
| `DuringElationTime_MonsterDeathRattleByLevel` | 77 | 0 |
| `DuringElationTime_MonsterDeathRattleTogether` | 78 | 0 |
| `DuringElationTime_MonsterDeathRattle` | 79 | 0 |
| `DuringElationTime_MonsterSummon` | 80 | 0 |
| `DuringElationTime_UseElationSkill` | 81 | 0 |
| `AvatarBuffSelf` | 85 | 118 |
| `AvatarInsertAttackSelf` | 95 | 489 |
| `AvatarInsertAttackSelfResolve` | 96 | 2 |
| `AvatarBuffOthers` | 125 | 22 |
| `AvatarInsertAttackOthers` | 135 | 47 |
| `AvatarInsertAttackOthersResolve` | 136 | 0 |
| `PROG_AvatarLowest` | 145 | 13 |
| `MonsterReviveSelf` | 165 | 10 |
| `MonsterHealSelf` | 168 | 0 |
| `MonsterReviveOthers` | 175 | 10 |
| `MonsterHealOthers` | 178 | 0 |
| `MonsterBuffSelf` | 185 | 22 |
| `MonsterBuffSelf_Elation` | 186 | 4 |
| `MonsterInsertAttackSelf` | 195 | 111 |
| `MonsterInsertAttackSelfResolve` | 196 | 0 |
| `MonsterBuffOthers` | 225 | 32 |
| `MonsterBuffOthers_Elation` | 226 | 7 |
| `MonsterInsertAttackOthers` | 235 | 15 |
| `MonsterInsertAttackOthersResolve` | 236 | 0 |
| `MonsterDeathRattleByLevel` | 243 | 6 |
| `MonsterDeathRattleTogether` | 244 | 2 |
| `MonsterDeathRattle` | 245 | 125 |
| `MonsterSummon` | 246 | 34 |
| `PROG_MonsterLowest` | 247 | 52 |
| `PROG_DynamicLowest` | 999999 | 0 |
| `PROG_Default` | 999999 | 7 |

### 附加的比较输入与优先级作用域

| 字段或声明 | 取值与显式/省略口径 |
| --- | --- |
| `InsertConditionPriority` | `TurnInsertAbility` 显式 67，省略 2,062。`OverridePriority=MonsterForceKill` 61，`LevelPerformMonster` 6。各完整谓词由 `fields.jsonl.gz` 和命中节点给出 |
| `GlobalModifyInsertAbilityPriority` | 两条任务。1 条 `PriorityKeyMapping` 有 11 个显式键值，另 1 条 `ResetToDefault:true`；另一字段在各自节点省略。映射为下列键逐一添加字面前缀 `DuringElationTime_`：`MonsterReviveSelf`、`MonsterHealSelf`、`MonsterReviveOthers`、`MonsterHealOthers`、`MonsterDeathRattleByLevel`、`MonsterDeathRattleTogether`、`MonsterDeathRattle`、`MonsterSummon`、`MonsterBuffSelf_Elation`、`MonsterBuffOthers_Elation`、`UseElationSkill` |
| `PendingInsertAbilityPriority` | 17 个显式，实际值均 `Highest`。其中 `TurnInsertAction` 11／省略 350；角色配置 `SkillType=Ultra` 条目 6／省略 519（昔涟及两个货币战争变体的 Skill03/31）。具体门限、比较方向和生效时点未知 |
| `SkipPendingInsertAbilityPreCheck` | Action 显式 `true` 8，省略 353，来源 Astra 2 和 Ellen 6；八条同时有 `PendingInsertAbilityPriority=Highest`。同字段名扩展了有条件检查的证据 |
| 回调 `Priority` | `CallbackConfig` 或 `_CallbackList` 槽共 36,086，显式 1,537，省略 34,549。`callbackPriorityByEvent` 保存逐事件、逐原始值和省略次数；`TurnBasedModifierEventConfigList` 保存该事件域的全部声明。例 `OnPhase1` 999 槽，67 显式；`OnListenAfterAttack` 253、`OnListenAfterSkillUse` 375 槽均省略；`OnLimboWaitHeal` 170 槽中 156 显式。省略的回调优先级不能用 `PROG_Default` 赋值 |
| Modifier 自定义事件 `SortBy` | `Config/GlobalConfig/GameCoreConstValue.json#/ModifierCustomEvents` 的 14 条中 6 条 `Phase1Priority`、8 条省略。所带的 `BehaviorFlags` 和事件值保留。局部排序声明无法决定通用插入顺位 |
| `AIUltraSkillPriority` | 全 Config 的实际字段 322。值 `AddHP` 8、`AddSP` 9、`AddTeamSP` 4、`ChargeAllOtherSP` 1、`DamageAfterHeal` 69、`DamageAndBuff` 125、`DamageBeforeHeal` 62、`InsertActionAndBuff` 2、`MakeTeammateUnableToUseUltraSkill` 1、`OnlyBuff` 41。`ConfigCharacter` 的 Ultra `SkillList` 分母 525，有 175 显式、350 省略；全局 322 还包括其他技能条目或宿主。此处不能推断手动终结技消费顺序 |
| `RtInsertSkill.Priority` | 33 条中显式 20、省略 13。原始 `{EnumIndex:10,Value:2}` 16、`{EnumIndex:13,Value:-200}` 4。`Config/GlobalConfig/JsonEnumDefineConfig.json` L546–554 的 `RtSkillInsertPriority` 声明 `MonsterChangePhase=-200`、`Ultra=-100`、`ExclusivePerform=-10`、`Default=0`、`_End=999`。保留 `EnumIndex` 区别，勿用数字碰巧相同替换普通回合制字段 |

其他作用域的优先级键也保留在 `summary.json` 的 `priorityDeclarations`，包括 Modifier UI、表现、AI 分组及场地切换。`priorityAndInterfaceValuesByOwner` 和 `fields.jsonl.gz` 记录所有匹配 `Priority`、`Priorty`、`SortBy` 与列出的接口键的实际值，按 `$type` 或无类型宿主分开看。没有可确认适用分母的裸字段只记出现次数。开关 `InsertAbilityAfterUltraSkillEndDontTickAbility`、`InsertUltraSkillWaitOrderApplyOpVerify`、`FixInsertHighPriortyUltraSkill`、`InsertAbilityEarlyLinkInstance` 等在 `GameCoreConstValue#/CustomSwitchMap` 均为真，具体效果及生效模式留空。

## 查询

从 `HSR-Battle-Simulator` 根目录运行，扫描器需要 Python 3.9+ 和本地 Git 对象。读取通过 `git ls-tree` 和 `git cat-file --batch`，无需切换 checkout。输出为 UTF-8 JSON 和可直接读取的 gzip JSON Lines。

```sh
topic=docs/investigations/action-scheduling-research
python3 "$topic/scan.py" --repo ../TurnBasedGameData --out /tmp/hsr-v48-schedule-recheck
diff -qr "$topic/index" /tmp/hsr-v48-schedule-recheck
```

| 索引 | 查询用途 |
| --- | --- |
| [summary.json](index/summary.json) | 树覆盖和 parseIssues，所有 `$type`，每个入口出现数、字段显式/省略、直接值计数、回调全表和命名空间声明 |
| [sites.jsonl.gz](index/sites.jsonl.gz) | 每个纳入类型的完整节点。`site` 是精确位置，`source` 是文件名便于按实体筛选，`scope` 是外层 Ability、Modifier、模板、回调或 hook，`guards` 指向条件或分支。原始 `node` 可核对具体目标、取消、复核和重试字段 |
| [fields.jsonl.gz](index/fields.jsonl.gz) · [callbacks.jsonl.gz](index/callbacks.jsonl.gz) | 字段的逐位置原值；回调自己的 `Event/Priority/priorityPresent` 与外层身份单独索引 |
| [symbols.jsonl.gz](index/symbols.jsonl.gz) · [references.jsonl.gz](index/references.jsonl.gz) | Ability、Modifier、模板、选技入口及 Excel 实体/技能 ID；字段引用、同文件候选、全表候选、歧义及找不到的字面值。可从入口找目标定义，也可从模板或监听状态反查调用/安装位置 |

以下命令需要 `jq`。第一条输出所有来源文件按请求类型分组的优先级和回调明细，覆盖未有 Simulator Profile 的角色、召唤及敌方变体。第二条可把某次记录的配置链反查到注册处和被请求的 Ability。

```sh
gzip -dc "$topic/index/sites.jsonl.gz" |
  jq -sc 'map(select(.type | test("^(TurnInsertAbility|TurnInsertAction|TurnInsertAssistantAbility|AutoUseUltraSkill|AITryInsertUltra|UseSkillOneMore)$")))
    | group_by(.site | split("#")[0])
    | map({file: (.[0].site | split("#")[0]), sites: map({site, type, scope, guards,
      priorityFields: (.node | with_entries(select(.key | contains("Priority"))))})})'

gzip -dc "$topic/index/references.jsonl.gz" |
  jq -c 'select(.value == "MAvatar_Tribbie_00_Passive_Listen" or .value == "Avatar_Tribbie_00_Insert")'
```

用 [trace.py](trace.py) 对任意命中执行上述连接。它从当前节点的外层 Ability、Modifier 和模板反查静态调用、安装及技能绑定，检查 `scope` 中继承的事件，正向列出节点及子任务的字面引用。下面的例子同时给出缇宝的监听状态安装、天赋入口和被请求 Ability 的候选定义。

```sh
python3 "$topic/trace.py" --depth 3 \
  'Config/ConfigAbility/Avatar/Avatar_Tribbie_00_Ability.json#/AbilityList/7/Modifiers/MAvatar_Tribbie_00_Passive_Listen/_CallbackList/1/CallbackConfig/0/SuccessTaskList/0/SuccessTaskList/2/SuccessTaskList/0'
```

从 `site.guards` 读取上游分支，在 `site.node` 检查 `PreCheck`、`ActivePredicate`、目标掩码和 `OnInsertAbort`。完整事件链还涉及运行时派发、动态表达式、目标选择与装载。`trace.py` 输出经过有限跳数的字面候选，并标明达到深度限制的位置；无反向匹配的节点仍可由游戏自身或动态分支进入。按文件查的 `source` 是配置宿主，真实请求者以 `TargetType` 等目标选择和加载场景为准。

一条配置指针可以无需第三方工具按提交精确回读：

```sh
git -C ../TurnBasedGameData show \
  dde48a7383175f4f12782d145f57c3054d3a5c93:Config/ConfigAbility/Avatar/Avatar_Pearl_00_Ability.json |
  jq '.AbilityList[10].OnStart[13].SuccessTaskList[0]'
```

`references` 是候选关系图。`unique` 表示所索引的定义中唯一匹配，`multiple` 表示多候选，`unresolved` 表示未匹配。即使同文件候选唯一，加载作用域、运行时目标和调用是否接受仍需独立验证。Ability 名称中，插入、显式取消与 `TriggerAbility` 的字面引用合并核对，8,648 唯一、2 多候选、25 未解析；动态值单独留在原节点，不进入这三个分母。模板还有 2,242 个字面未匹配项，Modifier 有 429 个。优先补与核心实验相关的定义；遗漏的符号规则、代码实现、动态参数和未导出的资产不能被计作已解析。原始路径、失败候选和覆盖均随索引保留。
