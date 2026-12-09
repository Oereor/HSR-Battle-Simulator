# HSR「转波次吞额外回合」：配置与调度机制调查

> 历史研究材料。现行项目规范见[单次常规伤害计算](../../../design/damage-calculation.md)。

调查日期：2026-10-07（UTC+8）。只使用本地 release dump；没有在线补证、游戏内复现、运行时日志或反编译。本文描述配置引用关系，不实现模拟器，也不修改游戏数据。

## 1. Executive Summary／执行摘要

**Confirmed：希儿再现通过 `RPG.GameCore.TurnInsertAction` 请求。击杀触发标记后，`OnAfterSkillUse` 中的 `ByHaveEnemyAlive` 只控制能量条及本地 modifier；插入请求是这个判断之后的同级任务。因此，只要外层门控成立且任务执行到该处，即使已经没有敌人，也会请求插入行动。配置不能证明请求已被引擎接受或成功创建 pending 条目。**（S03–S08）

**Confirmed：普通中间波不是“先 WaitForTurnEnd，再发 Stage_Wave1End”。通用配置先完成 `DarkTeamDestroyCheck(ForWaveEnd=true)`，在非最终波分支发结束通知，再由 `Wave_CommonPreProcess` 暂停、等待死亡处理及回合结束，然后创建新波敌人。最终波才在清场后的结算分支直接等待回合结束。**（W01–W13）

**Strongly suggested：无敌人／换波边界是某些插入请求可能 abort、并需要机制层重新请求的场景。**最有力的交叉证据是共享 `MCommon_Windfury`：其 `TurnInsertAction.OnInsertAbort` 在施法者存活、没有敌人时保存重试标记；`OnWaveMonster` 按该标记重新调用 `TurnInsertAction`。Elation 另有 abort 后添加重试 modifier、出生事件后重试的完整链。这比“发现了一个 abort 回调”强，但依然不是希儿换波时调用 abort 的直接证明。（F01–F04、E01–E03）

**最佳候选是 H2 的广义版本：插入请求在清场到换波的调度边界被拒绝／abort／失效，机制若要继续，需要自行恢复；H3 的局部行动上下文终止仍可兼容。**狭义 H2——“已经成功接受的希儿 pending 条目在 wave transition 时必定回调 `OnInsertAbort`”——仍是 **Plausible**，不是 Confirmed。没有找到通用换波配置显式清 pending-action queue 的任务；H1 作为隐藏引擎实现仍是 **Unknown**，不能排除，也不能宣布成立。

### 1.1 基线、方法与证据等级

| 项目 | 本次基线 |
|---|---|
| 数据仓库 | `TurnBasedGameData` |
| 提交 | `724b139d8c9c32d12552eb95745a4fee72bfe48b` |
| 提交时间 | `2026-09-30T14:01:52+02:00` |
| 提交说明／版本标识 | `OSPRODWin4.6.0_D16707949_A16704710_L16700845`，按该标识记录为4.6.0 |
| 来源限制 | release data dump，没有找到相关 C#/C++ primitive 实现 |
| 交付 | 本报告与 [evidence.csv](evidence.csv)，72条证据，24个源文件 |
| 基线状态 | 调查前两个仓库 `git status --short` 均为空 |

主搜索覆盖整个 `Config/`；运行时统计排除 `*.layout.json`，避免把编辑器布局重复计入。先用 `rg` 找候选，再以 Python 标准库解析完整 JSON、父级 predicate、成功／失败任务列表、事件及模板引用。518个候选文件全部解析成功；全部267个 `TurnInsertAction` 节点的字段已枚举，机制案例为适量抽样，不是全部节点的逐例语义审计。

完整 `Config/` 的 `$type` 文本统计：`TurnInsertAction` 267次（83文件）、`TurnInsertAbility` 1,791次、`WaitForTurnEnd` 10次（4文件）、`PauseToTurnEnd` 16次（5文件）、`AbortInsertAbility` 11次（4文件）、`ByHasInsertAbilityPending` 4次、`ByHasInsertAbilityExecutingDuringGameModePause` 2次。267个行动请求中81个显式带 `OnInsertAbort`、89个带 `CustomTags`、112个带 `InsertActionPriority`；这些数字是配置节点数，不是游戏中的触发次数或同时 pending 数量。

对 `Stages/`、`ExcelOutput/` 补搜 `TurnInsertAction|WaitForTurnEnd|PauseToTurnEnd|OnInsertAbort` 及两个 pending／pause predicate，未命中。没有据此推断它们不参与关卡选择或参数绑定。`StageCommonTemplate` 还会加载 `_DefaultSubStage`、`_DefaultTutorial`；本报告不声称穷尽所有关卡覆写。

- **Confirmed**：JSON直接声明的任务、分支、字段、事件或引用关系。
- **Strongly suggested**：独立配置共同支持的行为解释，没有引擎实现或动态记录闭合。
- **Plausible**：能解释现象，但仍存在其他同样兼容的实现。
- **Unknown**：本地数据不能决定；未命中不等于引擎不存在。

证据 CSV 的路径相对工作区根目录，JSON Pointer 数组索引从0开始，行号从1开始并定位对象／数组起点。`node_sha256` 是该节点按键排序、紧凑 JSON、UTF-8 编码后的 SHA-256，可用于校验版本变化；不是整个文件的哈希。CSV中的等级评价该行的直接配置事实，正文的引擎推断另行标级。

## 2. Observed Player Behavior／玩家现象

**用户提供的观测前提，未在本次调查中复现：**希儿用普攻／战技／终结技击杀当前波最后一个敌人，再现已触发，行动序列显示尚未执行的额外回合；换波后该行动消失。

这个前提约束的是“可观察的额外行动没有跨波执行”。它本身不确定 UI 图标对应的是已接受条目、预览、准备状态还是其他调度状态，也不能区分即时拒绝、稍后 abort、移除或上下文结束。本文使用中性的 **pending Insert Action** 描述尚未执行的候选行动，不先假设 `Queue<Action>`。

调查聚焦普通基础希儿。Advanced、GridFight、特殊玩法配置只能作 primitive 对照；星魂6触发的旁路伤害须单独检查，不能直接等同基础主动技能击杀。

## 3. Seele Insert Action Lifecycle／希儿生命周期

### 3.1 击杀事件到技能结束

**Confirmed：**基础文件的普攻、战技、终结技伤害节点都显式设 `CanTriggerLastKill=true`；被动 `Avatar_Seele_00_PassiveSkill_1.OnStart[2]` 添加 `Local_Seele_ListenKill`。（S01、S14–S16）引擎怎样判定死亡归属、发出死亡事件仍未知。

该 modifier 的六个回调如下，不能把它们按数组编号当成实际派发顺序：

| 回调 | 直接配置行为 | 证据 |
|---|---|---|
| `OnPhase1` | `InsertAction=0` | S02 |
| `OnListenTurnEnd` | 能量条恢复Normal，移除 `Local_Seele_PassiveActionModifier` | S10 |
| `OnTriggerDeath` | 满足有效击杀门控时 `InsertAction=1`，添加再现增伤 modifier | S03 |
| `OnTriggerDeathrattle` | 与死亡回调同构，仍是赋值1，而非累计额外回合数量 | S04 |
| `OnAfterSkillUse` | 检查标记、清标记、处理UI、请求插入；另有再现行动完成后的UI清理 | S05–S08 |
| `OnInsertActionStart` | 匹配再现标签则 `Seele_BonusInsertAction=1`，否则=0 | S09 |

死亡回调的 predicate 为：

```text
(ByIsInsertAction AND Seele_BonusInsertAction == 1)
OR (ByIsCurrentSkillActive(Caster, Inverse=true))
```

**Confirmed：**该判断的 `SuccessTaskList` 为空；`FailedTaskList` 才设置 `InsertAction=1` 并添加 `MAvatar_Seele_00_Passive_DamageUp`。按这些 predicate 的组合结构，预期门控是当前希儿技能有效，且不是已经标记的再现插入行动。配置避免再现自我无限触发；但“current skill active”的时间窗由引擎实现。两种死亡事件均写1，不能从两个监听推断每次击杀创建两个额外回合。（S03、S04）

### 3.2 `ByHaveEnemyAlive` 不控制插入请求

**Confirmed：**`OnAfterSkillUse.CallbackConfig[0]` 的外层成功条件是：

```text
Seele_Rank6_Listen == 0 AND InsertAction > 0
```

完整成功列表为三个同级任务：

```text
SuccessTaskList[0]: SetDynamicValue(InsertAction=0)
SuccessTaskList[1]: PredicateTaskList(ByHaveEnemyAlive(Caster, IncludeUnselectable=true))
  Success: SetEnergyBarState(Active), TriggerEnergyBarEffect,
           AddModifier(Local_Seele_PassiveActionModifier)
  Failed:  SetEnergyBarState(Normal),
           RemoveModifier(Local_Seele_PassiveActionModifier)
SuccessTaskList[2]: TurnInsertAction
  PrepareAbilityName = Avatar_Seele_00_Bonus
  CustomTags = [Avatar_Seele_00_BonusInsertAction]
  OnInsertAbort = SetDynamicValue(Seele_BonusInsertAction=0)
```

因此，**没有敌人会选择UI清理分支，但不会在这个 JSON 结构中绕开第三项请求。**“击杀最后一敌时仍请求插入”应写成有条件的配置结论：外层门控通过、回调实际被派发、任务列表未被外部终止时，第三项仍会执行。不能声称 JSON 已证明某次玩家事件中成功创建了引擎对象。（S05–S08）

星魂6的 `MAvatar_Seele_Rank06.OnListenAfterAttack` 按 `ByIsTurnActionEntity(Caster)` 设 `Seele_Rank6_Listen` 为0或5。未激活该监听时的动态值缺省初始化，以及这个监听相对 `OnAfterSkillUse` 的精确派发顺序不可见；本文不把省略初始化自动视为0。（S13）

### 3.3 请求、开始、abort 与回合结束

**Confirmed：**三个不同名称承担不同职责：`InsertAction` 是角色机制的触发标记；`Seele_BonusInsertAction` 是开始／abort回调操作的机制状态；`Avatar_Seele_00_BonusInsertAction` 是插入请求标签。不能把其中任何一个标记直接当成引擎 pending 列表。（S02、S05、S07–S09）

`OnInsertActionStart` 比较 `ParamString` 与再现标签，决定状态值；`OnInsertAbort` 只清 `Seele_BonusInsertAction`。回合结束回调只清UI modifier及能量条，既不显式删除插入请求，也不在此重置 `InsertAction`。abort清标记的动作是结果处理，不是发动 abort 的指令。（S08–S10）

`PrepareAbilityName` 指向 `Avatar_Seele_00_Bonus`，后者显示再现UI、触发 `Avatar_Seele_00_Bonus_Camera`、等待并播放动画；对应相机对象只含相机变更和动画等待，没有调度器清理任务。Prepare何时相对 pending接受／开始发生，仍未知。（S11、S12）

可证明的配置链与未知边界为：

```text
普攻／战技／终结技伤害允许last kill
→ [引擎死亡事件派发：时间和归属Unknown]
→ OnTriggerDeath / OnTriggerDeathrattle：门控通过时触发标记=1
→ OnAfterSkillUse：外层门控通过时清标记并请求TurnInsertAction
→ [接受／即时拒绝／pending条目：Unknown]
→ OnInsertActionStart：若派发，按标签写开始状态
  或 OnInsertAbort：若调用，清开始状态
```

**Confirmed，限定基础文件：**完整读取该监听，没有发现类似Windfury的 `OnWaveMonster` 再现恢复逻辑。文件中的波数判断属于秘技入场增伤，波1时添加增伤 modifier，不重新请求再现。（S17）不能由此排除引擎或共享配置提供其他隐式处理。

## 4. Wave Transition Lifecycle／波次转换生命周期

### 4.1 普通中间波与最终波

**Confirmed：**`StageCommonTemplate.OnStartSequece[1].TaskList[43]` 根据 `ByIsInfiniteBattle` 分流。普通分支首先调用 `DarkTeamDestroyCheck(ForWaveEnd=true)`，然后检查当前波数是否最大。（W01）这个检查的内部实现不可见，因而“最后一敌死亡→检查返回”的瞬间与死亡监听先后仍未知。

```text
普通清场检查返回
├─ 波数==最大：WaitForTurnEnd → Stage_PreLocalWin
└─ 非最终波：Stage_Wave1End
               → 监听序列：NeedShowNextWaveDialog=1
               → Wave_CommonPreProcess
               → Wave_CommonProcess
```

关键修正：**普通中间波没有在 `Stage_Wave1End` 通知之前独立调用 `WaitForTurnEnd`；等待位于通知后的预处理模板。**这是配置直接证明的先后，不是名称猜测。（W01、W02、W07）

`OnStartSequece[2]` 等待 `Stage_Wave1End` 并调用两个模板；它传入的 `TriggerNextWave` 参数是发 `Stage_Wave2End`。`[3]` 等待该通知，后继参数发 `Stage_Endless1Start`；两个循环监听 `[4]/[5]` 再交替发 `Stage_Endless2Start/Stage_Endless1Start`。这些通知在模板等待下一次清场后才被取用；不要把 `TriggerNextWave` 参数名或 `Stage_Wave2End` 字符串本身当作立即生成下一波怪物的操作。（W02–W05、W13）

### 4.2 展开 `Wave_CommonPreProcess`

定义在 `GlobalTaskListTemplate.json /TaskListTemplate/2`；完整局部任务顺序如下。（W07–W12）

| 索引 | 任务／参数 | 配置作用与边界 |
|---|---|---|
| 0 | `PauseToTurnEnd(Pause=true)` | 显式开启暂停请求；生效瞬间未知 |
| 1 | `TaskTemplateFetchParamSequence(WaveSwitchBGM)` | 调用者传入BGM任务；循环／无限刷新可传空列表 |
| 2 | `WaitFor(ByHaveDyingEntity, Inverse=true)` | 等待TeamDark的角色类dying集合为空 |
| 3 | `WaitForTurnEnd(GoNextImmediately=true)` | 显式回合结束等待；pending处理范围未知 |
| 4 | `PredicateToMakeFail(ByCheckFightFinish)` | 结束条件成立时配置OnSuccess的暂停配对调用；失败传播由引擎决定 |
| 5 | `AddMazeBuffBinding` | 绑定StageAbility及出生前两组buff |
| 6 | `WaveMonster(Appear, WaitDie=false, ForbiddenPassiveSkill=true)` | 下一波敌人创建／刷新操作入口；索引递增及旧实体处理未知 |
| 7 | `UsePassiveSkill(TeamDark)` | 单独调用敌人被动 |
| 8 | 按 `NeedShowNextWaveDialog` 发UI通知 | 换波提示 |
| 9–10 | 发入场表现Start2，等待客户端End2 | 演出同步；不是插入行动开始事件 |

**Strongly suggested：**这是一道让旧波死亡／当前回合收束，再进入敌人创建阶段的调度屏障。**Unknown：**究竟是哪个引擎任务拒绝、移除或abort旧请求；也不能证明先暂停就立刻销毁上下文。

### 4.3 展开 `Wave_CommonProcess`

**Confirmed：**该模板先处理出生后buff，再调用 `TaskList_WaveMonsterDelayCreate`，接着触发 modifier 入场、等待6个真实帧和0.1秒、角色试用页面，然后调用省略 `Pause` 字段的 `PauseToTurnEnd`，再等待真实帧／服务器帧。最后它才等待 `DarkTeamDestroyCheck(ForWaveEnd=true)`：最终波等待回合结束后发结算通知，否则取用调用者的 `TriggerNextWave` 参数。（W13）

**Strongly suggested：**省略字段的 `PauseToTurnEnd` 与此前 `Pause=true` 成对，服务于结束换波暂停／恢复推进。**Unknown：**省略字段的真实默认值、作用域、嵌套暂停计数及准确恢复状态。不能把推断写成已确认的 `Pause=false`。

延迟出生模板由 `ByContainMonsterOnWave(CreateTiming=DelayCreate, AfterWave=true)` 门控，等待1秒再调用 `WaveMonster(CreateTiming=DelayCreate)`，并完成单独演出同步。这是同一波的延迟出生对照，不能误判为清pending后开始了额外的一波。（W14）

最终波走 `Stage_PreLocalWin`，随后按失败／试用角色死亡等条件决定设置本地胜利标记并发 `Stage_WriteLocalWin`；另有并列的 `WaitAndProcessBattleResult`。终战结算不能直接代表中间波刷新。（W19、W20）

### 4.4 无限波的两个层次

**Confirmed：**通用关卡的无限分支使用 `WaitInfiniteWaveRefresh(CustomString=Stage_InfiniteWaveRefresh)`，返回后等待回合结束并发 `Stage_PreLocalWin`；另有循环监听该刷新字符串，调用 `Wave_CommonPreProcess`、出生后buff／modifier入场和省略参数的 `PauseToTurnEnd`，不直接复用完整 `Wave_CommonProcess`。`WaitInfiniteWaveRefresh` 在何时发事件、如何持续监听及何时最终返回没有实现证据。（W01、W06）

**Confirmed：**另一个层次是无限波补怪：`InfiniteWave_SummonMonster` 用 `Insert_Flag` 防重并请求 `TurnInsertAbility`，优先级为 `MonsterSummon`；对应 `BattleEventAbility_SummonMonsterInfinite_Insert/Insert2` 等待死亡动画，循环 `InfiniteWaveNextMonsterId → SummonMonster`，最后清阵型记录并通知modifier。（I01–I03）

这两条路径分别处理整波刷新与插入补怪。不能把所有无限补怪都套成“敌人整队清空→普通wave transition”，也不能从补怪插入得出再现自动跨波保存。

## 5. `WaitForTurnEnd` / `PauseToTurnEnd`

**Confirmed：**10处 `WaitForTurnEnd` 全在通用全局模板、通用关卡或测试关卡；此次完整类型搜索没有发现基础Avatar Ability直接调用它。其 JSON 声明没有暴露等待pending集合、turn owner或action-chain列表的参数。10处出现并不能恢复实现。（W01、W07、W13、W18）

| 候选语义 | 评价 | 理由 |
|---|---|---|
| A：只等正在执行的普通行动结束 | **Plausible，但“普通”及“只”未知** | 换波前收束当前回合合理；配置未排除等待插入／终结技执行状态 |
| B：等当前action chain全部结束 | **Unknown** | 数据没有给action chain定义，亦未显示该等待与整个链的绑定 |
| C：等普通回合及pending Insert Action全部执行完 | **不获支持** | 暂停后仍使用该等待；结合用户现象，不能作为“保证每个pending都执行”的解释 |
| C的较弱版本：等pending已执行或被取消、总体收束 | **Plausible** | abort后再完成等待，也能产生同样现象，无法用配置排除 |
| D：只等当前TurnOwner的动作 | **Unknown** | 类型没有公开caster参数；未暴露owner选择范围 |
| E：等待引擎的turn-end边界，另由pause控制后续推进 | **Strongly suggested，精确范围Unknown** | 多个模板与测试关卡的暂停配对、换波前等待共同支持 |

**Confirmed：**Castorice召唤物的阵型激活条件把 `InsertAbilityActionPhase`、`SelfActionEnd`、`ActionPhaseEnd`、`TurnEnd` 列为不同的可查询状态，并结合当前turn owner及无敌人判断。它支持“动作结束、插入阶段、回合结束在接口上有区别”，但这是阵型条件，不定义 `WaitForTurnEnd` 的等待范围，也不取消pending。（CS01）

这里“不获支持”不是配置已证明C为假；用户观测也未经本次复现。即使引擎等待全部条目“完成处理”，其中完成处理仍可能包含abort，不能偷换为全部执行攻击。

**Confirmed：**生产预处理显式 `GoNextImmediately=true`；最终波等待以及测试关卡的等待省略该字段。这个字段还出现在 `WaitCustomString` 等其他等待类型上。**Unknown：**它表示已满足时立即推进、同帧续行还是其他调度策略；不能仅按名称推断“不等待”，更不能把它解释成清队列命令。（W01、W10、W18）

`PauseToTurnEnd` 与 `PauseGameModeToState(PauseTurnState=BattleEnter)` 也是不同的配置入口。入场阶段允许配置检测暂停期间正在执行的插入Ability，反对把“所有pause均无条件取消所有插入”当成普遍定律；但这不是中间波保留再现的证明。（W16、W17）

## 6. Insert Action Pending / Start / Abort Semantics

### 6.1 能归纳到的层级

**Confirmed：**`TurnInsertAction` 是跨角色、敌人、BattleEvent、全局模板／modifier共享的配置primitive。字段涵盖指定执行者／技能、自动施放、准备Ability、标签、优先级、abort处理、资源消耗选项、UI选项及状态门控。其用途超出希儿专属额外回合。（S07、A01、N01、PH01、E01–E04）

**Confirmed：**可以查询“下一未使用Insert Action”的执行者、行动类型、标签；可以查询目标是否具有InsertAction；还有 `ByTurnOwnerHasPendingOneMore`。**Strongly suggested：**调度器具有未执行的行动状态和可查询的顺序／选择关系。**Unknown：**`OneMore` 是否严格等于所有 `TurnInsertAction`，以及实际存储结构、同时条目数和优先级排序。（A02、C01、PH02）

请求端 `CustomTags` 与开始事件 `ParamString` 的匹配，在希儿和Archer等配置中承担机制识别作用。配置证明标签可携带且被机制消费，不证明标签是唯一ID、去重键或队列主键。（S07、S09、A01）

### 6.2 三类插入不能合并

| 类型／接口 | 可确认的配置差异 | 不能直接迁移的结论 |
|---|---|---|
| `TurnInsertAction` | 为再现、Archer额外技能、敌人Bonus、BattleEvent行动请求使用；可带prepare和标签 | 是否与插入Ability共用存储、默认abort策略 |
| `TurnInsertAbility` | 显式AbilityName、AbilityTarget、InsertAbilityPriority；可带未使用数量PreCheck及存活状态参数 | 其pending／abort事件是否等同Action生命周期 |
| `InsertBattlePerform` | 入场演出等待及UI时机的独立入口 | 表现排队不能证明额外回合排队或取消 |

Archer同一文件同时使用两种战斗插入接口：额外行动是 `TurnInsertAction`，追击是 `TurnInsertAbility`；后者有 `ShowInActionBar=true`。因此UI上都显示行动，仍不能认定同一个scheduler primitive。（A01、A04、U01）

### 6.3 pending predicate 的真实上下文

`ByHasInsertAbilityPending` 在生产 `StageCommonTemplate` 中只找到第一波入场流程的一处：predicate满足时额外等0.7秒。`ByHasInsertAbilityExecutingDuringGameModePause` 的两处生产使用分别是入场状态记录和相机表现判断。它们没有向通用波次预处理声明“清除pending”，也没有证明其集合包含希儿再现。（W15–W17）

另两处pending predicate在岁阳系统：技能结束时没有pending插入Ability才消费倒计时，否则设 `_InsertWaitFlag=1`；`OnListenInsertAbilityFinish` 再检查没有pending且有标记后补消费并清标记。第四处pending predicate在测试关卡。**Confirmed：**配置区分请求未执行／正在执行／finish的接口；**Unknown：**这些接口与Action接受、开始、abort之间的完整映射。（H01、H02）

### 6.4 “queue”与多个请求

不能说数据完全没有Queue术语：阮梅插入Ability中确实有 **`ByIsFirstInsertAbilityInQueue`**，其逆条件控制 `Stage_ShowDefaultCameraAfterTimeline` 相机通知。（R01）

**Confirmed：**该公开类型名使用Queue词汇；**Strongly suggested：**InsertAbility在机制接口上有“首项”概念。**Unknown：**内部是否真正使用FIFO队列、是否与Action共用容器、wave transition是否clear该容器。这个单点不是H1的证据链。

Archer对下一未使用Action做不同标签判断，多个角色／目标可以发请求，支持存在多个请求来源与协调需求；但重复配置节点、数量predicate、按目标查询均不能证明某一瞬间至少两个 `TurnInsertAction` 已同时被接受。禁止据这些接口画出确定的FIFO顺序。（A02–A04、C01）

### 6.5 abort不等于“已成功创建pending后取消”

**Confirmed：**请求可以声明 `OnInsertAbort`，可以带 `AbortBehaviorFlags`、`ActivePredicate`、`PreCheck`，某些请求显式带 `CanRunAfterFightFinish=true`。**Unknown：**这些字段在哪个阶段检查，失败会否调用abort回调，以及abort是否只适用于已经接受的条目。

从配置看，至少应分开讨论：请求入口拒绝、接受后未开始的失效、准备阶段取消、已经开始后的中止。波次调查没有动态记录将希儿定位到其中某一种。`CopyAbortContext=true` 表明部分机制要求abort处理携带上下文，但不是“波／turn context必然重建”的证明。（E02、F05、AS01）

## 7. Cross-character / Cross-system Evidence／跨机制证据

### 7.1 最强线索：Windfury的无敌人abort与出生后重试

**Confirmed：**共享 `GlobalModifier_Common_Specific.json` 的 `MCommon_Windfury.OnAfterSkillUse` 按重放标记、目标技能及剩余次数门控。普通角色分支请求带 `ActionTag_Windfury`、`InsertActionPriority=Windfury` 的插入行动。其abort处理为：（F01、F02）

```text
OnInsertAbort
└─ ByCasterAliveOrLimbo 成立
   └─ ByHaveEnemyAlive(Inverse=true)
      ├─ 无敌人：_OnWaveMonster_SkillType = 1（普通分支）或2（战技分支）
      └─ 仍有敌人：清对应技能modifier与Windfury_Flag；次数不足则移除自身modifier

OnWaveMonster
└─ _OnWaveMonster_SkillType > -1
   └─ 按角色分支选择恢复路径
      └─ 普通角色SwitchCase：Case=1／2 → AddModifier → 新的TurnInsertAction
         （保存值到Switch动态hash的映射为推断）
```

确认了以下配置关系：**abort清理里存在“没有敌人”的专门分支，且出生事件重新请求路径直接用同名保存标记作门控。**这说明开发者在机制层安排了无敌人期间abort的恢复，而不是简单地只丢弃一切状态。这里“普通／战技”对应两个分支及重试Case；原始 `ByCurrentSkillType` 普通分支省略SkillType枚举，精确枚举默认值没有实现证据。

重试 `SwitchCaseByDynamicValue` 的表达式只公开 `DynamicHashes=[-465148535]`，本报告未解出它到变量名的独立映射。**Confirmed**的是同名标记门控之后存在Case=1／2的新请求分支；“按该保存值选择对应Case”属于 **Strongly suggested** 的结构推断，而不是已恢复的动态哈希绑定。（F03、F04）

**Strongly suggested：**在清场与换波窗口，插入行动可能不能自动继续，需要abort后重试。**Unknown：**究竟是空敌人集合、旧目标列表、wave end状态、调度竞争或其他因素发动abort。回调检查的是发生abort之后的状态，不是取消原因判定器。

基础希儿没有这条可见重试链；这提供了“为何某些额外机制可在新敌人出生后重新出现，而希儿再现消失”的候选解释。它仍没有把希儿的实际失效与 `OnInsertAbort` 调用直接连接起来。（S07–S10、S17、F01–F04）

特殊角色Windfury分支甚至同时设置 `CanRunAfterFightFinish=true` 和无敌人abort恢复逻辑。不能推导“fight finish之后必定abort”，也不能认为显式允许fight finish就必定保证跨wave保存；两者的引擎定义尚未闭合。（F05）

### 7.2 其他代表案例

| 系统 | 直接配置事实 | 可用于本问题的约束 |
|---|---|---|
| Archer额外行动 | `TurnInsertAction(ControlSkill02)`，标签 `Archer_Bonus`，abort清标记／移除modifier，查询下一未使用Action | 插入请求有机制级开始／失败清理及顺序协调；不是希儿专用（A01–A03） |
| Mydeimos／万敌 | 变身modifier `OnDestroy` 添加带 `STAT_MydeimosRemoveTransfer` 的modifier；插入请求把同flag列为abort条件，abort复原技能映射 | **Strongly suggested：**状态退出会使该请求失效；旗标匹配是Confirmed，实际检查时点未知（M01–M03） |
| Advanced希儿 | 自动战技插入有 `STAT_CTRL/DisableAction` flags及abort后的检查modifier | **Strongly suggested：**控制／禁行动是设计中的失败情形；不能覆盖基础再现（AS01） |
| Elation Stage Ability | abort添加重试modifier；modifier在出生、入场等事件调用重试模板；只选有效存活敌人，abort复原插入标记 | 目标可用性与重建有显式机制支持，不能把目标验证门控直接说成abort原因（E01–E04） |
| FireProwler敌人Bonus | 指定ModifierOwnerEntity，标签 `FireProwler_IF`；请求未声明abort列表 | 敌人也使用Action primitive；未声明回调不证明无法abort（N01） |
| Mascot敌人技能切换 | Skill04明确 `AbortInsertAbility` 指定Skill03／Skill02插入Ability | 显式取消原语确实存在，但这个例子取消的是Ability，场景是技能替换（N02、N03） |
| 白厄BattleEvent | 对 `BattleEventCaster` 请求带标签的Action；guard另查 `ByTurnOwnerHasPendingOneMore` | BattleEvent可驱动行动级插入，pending接口有turn owner层次（PH01、PH02） |
| 岁阳／无限补怪 | pending／finish影响倒计时；补怪通过MonsterSummon插入Ability | 特殊系统有独立等待与补怪行为，不能统一解释成普通整波转换（H01、H02、I01–I03） |

### 7.3 按abort原因严格区分

| 待验证原因 | 当前证据等级与边界 |
|---|---|
| battle end／fight finish | **Confirmed**有显式允许结束后运行的请求字段；**Unknown**缺省是否拒绝／abort，以及与wave end的关系（F05） |
| wave end／无敌人窗口 | **Confirmed**有abort内无敌人分支及出生后恢复；**Strongly suggested**两者相关；希儿实际路径仍 **Unknown**（F01–F04、E01–E03） |
| target invalid | **Confirmed**Elation重试只选有效存活敌人；作为具体abort触发原因 **Unknown**（E02） |
| caster dead | **Confirmed**Windfury abort处理先查caster存活／limbo；作为发动abort的原因 **Unknown**，不能倒置因果（F01、F02） |
| state changed／控制 | flag声明、变身销毁添加同flag均 **Confirmed**；实际失效机制 **Strongly suggested**（M01–M03、AS01） |
| another insert action conflict | **Confirmed**存在未使用数量检查及下一Action谓词；冲突必定abort或如何仲裁 **Unknown**（A02–A04） |
| 显式替换取消 | **Confirmed**敌人配置主动请求 `AbortInsertAbility`；不能推广成换波取消Action（N02、N03） |

### 7.4 Action Advance对照

**Confirmed：**布洛妮娅该节点调用 `ReduceNextActionDelay`；全局模板按当前turn owner、是否插入／Ultra、行动阶段选择 `ModifyActionDelay`、`ModifyCurrentSkillDelayCost`，或回合结束应用的modifier。镜流基础文件的对应节点也是这类延迟操作，并显式判断 `ByIsInsertAction`；该基础文件未发现 `TurnInsertAction`。（B01、B02、J01）

这些节点不能当成“与希儿同样的额外回合”。本调查不计算100%提前参数，也不把UI外观或玩家口语里的“再动”当作primitive等价证据。镜流文件的负面结果限定基础文件，不扩展到所有特殊玩法变体。

## 8. Competing Engine Models／竞争模型

| 模型 | 支持与限制 | 当前评价 |
|---|---|---|
| H1：wave transition显式清pending-action queue | 通用换波任务链没有显式clear；Queue术语仅有InsertAbility的首项predicate，不能关联到换波clear。隐藏clear可能逐项发abort，故与H2不互斥 | **Unknown**；作为确定实现不获支持 |
| H2：pending TurnInsertAction在换波边界abort | 希儿提供abort结果处理；Windfury有无敌人abort→出生后新请求；Elation另有重试链。但没有希儿请求ID／回调动态日志 | 广义“边界可能使插入请求abort／失效” **Strongly suggested**；狭义希儿已接受pending必走abort **Plausible** |
| H3：旧turn／wave执行context终止 | 暂停、死亡处理、turn end等待、敌人刷新提供边界；`CopyAbortContext`可见。没有上下文销毁／重建操作或所有权定义 | 局部行动上下文终止 **Plausible**；全角色modifier／全战斗状态统统销毁不获支持 |
| H4a：请求立即被拒绝、尚未建立pending | 无敌人时希儿仍发请求；引擎接受结果没有暴露。abort回调可能服务于入口失败 | **Plausible**；需解释用户可见行动条图标对应什么 |
| H4b：执行资格／目标失效，之后选择行动时取消 | 有目标有效性门控、abort flags、顺序predicate，可产生与H2相同外观 | **Plausible**；希儿的缺省目标及验证时点未知 |
| H4c：只是UI隐藏而额外回合仍会执行 | 配置确实先在无敌人分支清UI；但用户前提明确包含新波额外回合不执行 | UI与请求要分开；单纯隐藏不能充分解释给定现象 |

H1–H3不是互斥的实现分层：上下文终止可以驱动逐项取消，集合清空也可以逐项通知abort。证据不足时不能通过“最像某个名字”选择唯一实现。

## 9. Evidence Table／核心证据表

下表是核心引用的入口；完整72条记录、对象名称、相关事件、GameCore类型、JSON Pointer及哈希见 [evidence.csv](evidence.csv)。源文件别名见§14。所有行号指对象或数组起点，`$type` 通常在后一行。

| 编号 | 文件别名：行号 | 配置对象／事件 | 直接事实 |
|---|---|---|---|
| S03／S04 | S：1858／1957 | ListenKill死亡回调 | 有效击杀置触发标记，非累加 |
| S05／S06 | S：2059／2105 | `OnAfterSkillUse` | 完整门控与UI两分支 |
| S07／S08 | S：2151／2154 | 第三项 `TurnInsertAction`／abort | 请求独立于存活敌人UI判断；abort仅清状态 |
| S09／S10 | S：2220／1839 | 插入开始／回合结束 | 标签置位与UI清理分离 |
| W01 | W：660 | 通用第一波清场分流 | 中间波先通知，最终波先等回合 |
| W02／W03 | W：718／786 | 波1／波2通知监听 | 传入模板参数串联后续波 |
| W07–W12 | G：157 | `Wave_CommonPreProcess` | 暂停、dying、turn end、创建顺序 |
| W13／W14 | G：247／323 | Process／DelayCreate | 出生后恢复及延迟出生 |
| W15／W16 | W：413／506 | 第一波入场predicate | pending／pause检查服务入场 |
| W17／W18 | P：116／T：149 | 表现／测试关卡 | 独立相机判断与暂停配对 |
| F01／F02 | F：10962／11097 | Windfury请求abort | 无敌人时保存1／2重试标记 |
| F03／F04 | F：11647／12501 | `OnWaveMonster` | 标记门控与重新请求 |
| A01／A02 | A：5775／5835 | Archer Bonus／next unused | 标签化请求与顺序查询 |
| M01–M03 | M：5946／4548／5716 | Mydeimos状态退出 | abort flag与modifier销毁链 |
| AS01 | AS：2590 | Advanced希儿 | 控制／禁行动flags，abort后检查 |
| E01–E03 | E：2257／4484／4352 | Elation重试 | abort→modifier→出生后重试 |
| H01／H02 | H：337／471 | 岁阳pending／finish | pending阻止倒计时消费 |
| R01 | R：2168 | 阮梅插入Ability | `ByIsFirstInsertAbilityInQueue` |
| N01–N03 | N：18279／N2：617／625 | 敌人Bonus／替换 | 行动请求与显式Ability取消 |
| PH01／PH02 | PH：5459／2184 | BattleEvent／guard | 行动插入与PendingOneMore |
| B01／B02／J01 | B：236／G：4068／J：568 | 时间线调整 | Action Advance对照 |
| I01–I03 | I：3／I2：16140／16336 | 无限补怪 | MonsterSummon插入与召唤 |

### 9.1 负面搜证范围及复查命令

以下命令从工作区根目录执行；不要把无命中解释成引擎内部不存在这些操作。

```powershell
rg -n 'TurnInsertAction|OnInsertAbort|OnInsertActionStart|ByIsInsertAction' TurnBasedGameData/Config --glob '!*.layout.json'
rg -n 'WaitForTurnEnd|PauseToTurnEnd|DarkTeamDestroyCheck|Wave_Common|TriggerNextWave|WaitInfiniteWaveRefresh' TurnBasedGameData/Config --glob '!*.layout.json'
rg -n 'ByHasInsertAbilityPending|ByHasInsertAbilityExecutingDuringGameModePause|ByCompareNextUnusedInsertAction|ByTurnOwnerHasPendingOneMore|ByIsFirstInsertAbilityInQueue' TurnBasedGameData/Config --glob '!*.layout.json'
rg -n 'Clear.*(Insert|Pending)|Cancel.*(Insert|Pending)|Remove.*(Insert|Pending)|Reset.*(Insert|Pending)|Abort.*(Insert|Pending)' TurnBasedGameData/Config/ConfigGlobalTaskListTemplate TurnBasedGameData/Config/Level --glob '!*.layout.json'
```

另外对整个 `Config/` 的 `$type` 值扩展搜 `Insert|Pending|Abort|Cancel|Clear|Reset|TurnState|TurnEnd|NextWave|WaveEnd|WaveMonster|Pause`，找到并追读 `AbortInsertAbility`、`ByCurrentTurnState`、`ByTurnOwnerHasPendingOneMore`、`PendingInsertAbilityPriority` 等周边类型。取消／清除类型中也有迷宫、表现、行动延迟、阵型等无关操作，不可按名字自动归为pending删除。

**Confirmed，限定配置表面：**展开的 `Wave_CommonPreProcess`、`Wave_CommonProcess`、延迟出生模板和通用关卡没有显式 `AbortInsertAbility` 或pending InsertAction清空任务。全局模板中找到的 `OnInsertAbort` 属于Elation请求，不属于换波清理操作。**Unknown：**混淆类型、引擎默认策略，以及已命名的 `PauseToTurnEnd/WaitForTurnEnd/WaveMonster` 内部是否隐含清理。

### 9.2 场景静态核对与验收

| 场景 | 本次核对结果 | 限制 |
|---|---|---|
| 技能击杀后仍有敌人 | 外层门控通过时，UI激活分支后仍请求插入（S05–S07） | 不模拟接受或执行 |
| 中间波最后一敌死亡 | 无敌人UI清理不包住请求；清场通知后进入暂停／等待／刷新（S06、S07、W01、W07） | 两个系统的跨事件先后未知 |
| 最后一波清场 | 等待回合结束后走结算通知，不创建下一波（W01、W20） | fight finish内部策略未知 |
| 无限整波刷新／插入补怪 | 分别核对通用刷新监听与MonsterSummon插入Ability（W06、I01–I03） | 不合并不同刷新模式 |
| 另一种额外行动及abort恢复 | Archer标签化Action与Windfury出生重试均有完整分支对照（A01、F01–F04） | 不是游戏内执行测试 |

72条证据的文件路径、JSON Pointer、行号及节点哈希已逐条回查；报告引用编号有效。对希儿三个同级成功任务、UI分支不含插入请求、预处理的pause／wait／create顺序做了结构断言。只新增本目录两份交付物，数据仓库和已有项目文件保持无变更；没有运行或新增模拟器测试。

## 10. What the Data Proves／数据能证明什么

- **Confirmed：**希儿再现请求使用 `TurnInsertAction`，存活敌人判断不包住该请求；缺少敌人不在这份JSON中阻止它被请求。（S05–S08）
- **Confirmed：**开始标签、角色触发状态、abort结果处理与UI清理是分开的配置对象。（S02、S07–S10）
- **Confirmed：**通用换波预处理在创建新敌人前声明暂停、dying等待、turn end等待；局部调用链和分支可还原。（W01–W14）
- **Confirmed：**Windfury在abort后保留无敌人恢复状态，并在出生后新建请求；Elation有另一个恢复链。（F01–F04、E01–E03）
- **Confirmed：**存在请求优先级、CustomTags、下一未使用行动查询、InsertAbility的Queue术语及显式Ability取消操作。（A01–A04、R01、N02、N03）
- **Confirmed：**行动提前由延迟调整primitive表达，不能与插入回合合并。（B01、B02、J01）

## 11. What the Data Does Not Prove／数据不能证明什么

- 希儿某次请求被成功接受、pending对象已分配，或者UI显示必然对应这个对象。
- 死亡事件、技能结束、清场检查、暂停请求和插入接受之间的跨系统全序；JSON数组只能给出局部结构。
- `WaitForTurnEnd` 等待的精确状态集合；`GoNextImmediately`、省略 `Pause`、省略目标／技能等字段的实现默认值。
- 换波的真正取消触发点、取消原因代码、希儿 `OnInsertAbort` 是否执行及次数。
- pending的容器类型、FIFO／栈／优先级规则、Action与Ability是否共用容器、条目属于哪个context。
- 波索引递增或旧context销毁发生在 `DarkTeamDestroyCheck`、暂停、turn end、`WaveMonster` 中哪一步。
- `CanRunAfterFightFinish` 的默认值，或fight finish等同wave end。
- 配置中没写恢复便绝对无法恢复；隐藏共享或引擎逻辑依然可能存在。

以上均为 **Unknown**，不是调查失败；它们是release dump的证据边界。

## 12. Best Current Engine Model／当前最佳模型

**Strongly suggested：**把波次转换视为死亡处理与回合结束附近的调度屏障，而不把额外回合看作必定能跨波保存的独立普通行动。希儿请求可以在无敌人状态下发生；某些插入机制显式准备了abort后的出生重试，但希儿基础再现没有同样的可见补偿。（S05–S10、W07–W13、F01–F04、E01–E03）

**Plausible的具体执行模型：**

```text
希儿有效击杀最后一敌
→ 配置门控通过时请求再现Insert Action
→ 清场／turn-end／wave-preprocess边界使请求无法继续
   （即时拒绝、接受后abort、资格失效或局部context结束仍未区分）
→ 下一波WaveMonster与入场处理
→ 恢复推进时原再现没有可执行延续
```

最值得优先验证的是H2的abort／资格失效族解释：它有Windfury及Elation机制层恢复的交叉证据。H3可作为其底层原因；H1也可能是同一引擎过程的容器层实现，但本次没有可指定 `queue.clear()` 的证据。

“最可能在哪里失效”的可定位窗口是**无敌人形成后，到新波调度恢复前**；`PauseToTurnEnd(Pause=true) → dying等待 → WaitForTurnEnd → WaveMonster` 是优先观测段。失效可能早于预处理开始，甚至在请求入口；不能将最早的暂停操作当成已证实的取消点。

## 13. Open Questions／开放问题

以下是后续需要的证据，不是本次已执行的实验：

1. 记录同一次事件的请求ID、接受结果、pending加入／移除、开始／abort调用、取消原因、wave索引和turn状态，区分入口拒绝与已接受条目失效。
2. 在 `DarkTeamDestroyCheck` 返回、`Stage_Wave1End`、pause生效、turn end、`WaveMonster` 前后比对该请求的状态；同步记录死亡／deathrattle／skill end时间。
3. 检查 `WaitForTurnEnd` 是否只等当前执行状态，还是也等待pending处理；若包含pending，明确abort是否算完成等待。
4. 同步观察希儿 `Seele_BonusInsertAction` 与abort回调。仅看到变量为0不足以证明abort，因为开始事件的非匹配分支也会设0。
5. 对照仍有敌人、中间波最后一敌、最终波、无限补怪、整波无限刷新；并分别用普攻、战技、终结技。星魂6旁路伤害、dying／不可选中敌人须单独控制。
6. 用Windfury／Elation记录出生后行动的新旧请求ID，验证配置重试是否实际创建新条目，避免把重建误认为旧条目幸存。
7. 若获得schema／引擎源码，确认Action与Ability的容器、abort回调覆盖范围、默认字段与context所有权，进一步判定H1–H3能否区分。

## 14. Useful File / Symbol Index／文件与符号索引

所有路径以下列工作区根为基准：`HSR-Battle-Simulator-Project/TurnBasedGameData/`。完整定位以CSV为准；没有为了报告复制或改写源JSON。

| 别名 | 文件路径（相对数据仓库） | 主要对象／证据 |
|---|---|---|
| S | `Config/ConfigAbility/Avatar/Avatar_Seele_00_Ability.json` | ListenKill、Bonus、Rank06；S01–S11、S13–S17 |
| SC | `Config/ConfigAbility/Avatar/Camera/Avatar_Seele_00_Camera.json` | Bonus_Camera；S12 |
| W | `Config/Level/StageCommonTemplate.json` | 波次通知、第一波pending检查、结算；W01–W06、W15–W16、W19–W20 |
| G | `Config/ConfigGlobalTaskListTemplate/GlobalTaskListTemplate.json` | Wave_CommonPreProcess／Process、DelayCreate、ReduceNextActionDelay；W07–W14、B02 |
| P | `Config/Level/SubLevelGraph/StagePerformance.json` | 暂停期间插入执行的相机判断；W17 |
| T | `Config/Level/TestLevel/ATestLevel_1_1.json` | 测试换波pause配对；W18 |
| F | `Config/ConfigGlobalModifier/GlobalModifier_Common_Specific.json` | MCommon_Windfury；F01–F05 |
| A | `Config/ConfigAbility/Avatar/Avatar_Archer_00_Ability.json` | BonusTrigger、AttackListner、next unused；A01–A04 |
| M | `Config/ConfigAbility/Avatar/Avatar_Mydeimos_00_Ability.json` | Transfer、InsertActionAbortFlag；M01–M03 |
| AS | `Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Seele_00_Ability.json` | 自动战技插入；AS01 |
| E | `Config/ConfigAbility/BattleEvent/StageAbility_Elation.json` | Elation_InsertRetarget、InsertActionCheck；E01–E04 |
| H | `Config/ConfigAbility/BattleEvent/Heliobus_Action_Ability.json` | pending／finish消费倒计时；H01–H02 |
| R | `Config/ConfigAbility/Avatar/Avatar_RuanMei_00_Ability.json` | ByIsFirstInsertAbilityInQueue；R01 |
| C | `Config/ConfigAbility/Avatar/Avatar_Colossus_00_Ability.json` | ByHasInsertActionByTarget；C01 |
| N | `Config/ConfigAbility/Monster/Monster_W4_FireProwler_00_Ability_IF.json` | Bonus_InsertAction；N01 |
| N2 | `Config/ConfigAbility/Monster/Monster_W4_Mascot_00_Ability_LocalLegend.json` | 指定Ability取消；N02–N03 |
| PH | `Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json` | BattleEvent行动、PendingOneMore；PH01–PH02 |
| J | `Config/ConfigAbility/Avatar/Avatar_Jingliu_00_Ability.json` | 延迟调整对照；J01 |
| B | `Config/ConfigAbility/Avatar/Avatar_Bronya_00_Ability.json` | ReduceNextActionDelay调用；B01 |
| I | `Config/ConfigGlobalTaskListTemplate/GlobalTaskListTemplate_InfiniteWave.json` | InfiniteWave_SummonMonster；I01 |
| I2 | `Config/ConfigAbility/BattleEventAbility.json` | 两个无限补怪Ability；I02–I03 |
| U | `Config/ConfigGlobalTaskListTemplate/GlobalTaskListTemplate_StageUI.json` | 插入演出等待／UI；U01 |
| GN | `Config/ConfigGlobalModifier/GlobalModifier.json` | debug监听OnListenInsertAbilityAbort；GN01 |
| CS | `Config/ConfigCharacter/Servant/Servant_CastoriceServant_00_Config.json` | 阵型条件中的turn-state枚举；CS01 |

## 最终五问：明确答复

### 1. 希儿击杀最后一个敌人时，`TurnInsertAction` 有没有被创建／请求？

**Confirmed，带门控条件：配置会请求。**`ByHaveEnemyAlive` 的失败分支不阻止同级插入任务。**Unknown：**具体一次事件中引擎是否接受并创建了pending条目；不能把“调用请求”写成“成功创建”。（S05–S08）

### 2. 下一波开始前，它最可能在哪里失效？

**Plausible：无敌人形成到新波调度恢复之间，优先检查旧回合收束和预处理屏障。**候选包括请求入口拒绝、清场后abort、turn-end资格失效或局部上下文结束。没有证据把它唯一定位到 `PauseToTurnEnd`、`WaitForTurnEnd` 或 `WaveMonster`。（W07–W13、F01–F04）

### 3. 配置更支持queue clear、pending abort还是context终止？

**更支持广义abort／失效及机制层重建解释，Strongly suggested；希儿的具体pending abort为Plausible。**局部context终止仍为Plausible；显式queue clear没有配置引用链，隐藏实现Unknown。三者可能共存，无法从这份dump选择唯一内部实现。（F01–F04、E01–E03、R01）

### 4. 是否证明 `OnInsertAbort` 就是希儿换波吞回合时实际走到的路径？

**没有，Unknown。**有希儿的回调声明，有其他机制的无敌人abort／出生恢复链；没有希儿换波取消指令到该回调的直接引用链或动态日志。共享 `OnListenInsertAbilityAbort` 事件也不能代替这个证明。（S08、F01–F04、GN01）

### 5. 现有证据能把内部实现确定到什么程度？

**可以确定配置级请求门控、局部任务顺序、标签／状态消费、暂停与等待的波次屏障、若干显式取消及恢复设计。不能确定容器、条目所有权、接受时点、跨系统事件全序或希儿的实际取消调用栈。**最佳模型达到有交叉配置支持的行为解释层，尚未达到已复原引擎调度实现的程度。
