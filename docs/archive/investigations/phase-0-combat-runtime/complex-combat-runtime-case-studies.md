# Phase 0：复杂战斗运行时案例调查

> 历史研究材料。现行项目规范见[单次常规伤害计算](../../../design/damage-calculation.md)。

## 1. 执行摘要

**推断：三个案例加强了“角色机制由共享原语、Modifier 回调和模板组合”的证据，但本地 JSON 尚不足以恢复与原游戏等价的通用战斗运行时。** 配置可以说明对象创建、事件消费、变量传递和插入请求；真正的事件顺序、目标求值、队列处理和离场行动值规则仍未闭合。表达式可读不等于技能可准确执行。

- **事实：Sam 的超击破连接已找到。** 共享敌方 Modifier 在 `OnBeforeBeingStanceDamage` 读取 `ParamValue2`，累计到 `MDF_TotalStanceDamage`；Sam 在 `OnAfterAttack` 调用 `DealSuperBreakDamage`。**未知：击破当段是否计入、事件值单位／截断时机，以及未传 `StanceValue` 时的缺省参数提供者。**（S18–S21、T03）
- **事实：Hyacine 的纯治疗技能可追到治疗输入、召唤和完成通知。** Ica 是独立 Servant；0 速度、关闭普通行动、锁延迟与插入行动请求共存。后续治疗由失血标记和边界回调驱动，不能归约为普通速度行动条。（H04–H08、H14、H18–H23）
- **事实：Phainon 循环创建多个 `BattleEvent(11408)`。** 基线8个事件，前7个请求强化行动，末个请求自动终结。退出保存的是队伍排序标记；**具体原行动值怎样保存／恢复仍未知。**（P04–P12、P20–P22）

人工 Sam 报告的“Advanced 未发现”“超击破未发现”“Skill02 提前未发现”均已补出本地连接；“`MDF_PropertyValue` 可能就是削韧效率”需要修正。原报告保持原样，逐条审计见§3.7。

交付为本报告和 [complex-runtime-evidence.csv](complex-runtime-evidence.csv)。S/A/H/P/T 证据编号对应附录A的文件、JSON Pointer和CSV记录；B行为Character参数声明，D行为选定五个Ability文件的逐表达式动态消费。后两类是可核查输入索引，不是已恢复的运行时实现。

## 2. 范围、方法与外部行为基线

### 2.1 固定基线与统计

**事实：**只读数据提交 `724b139d8c9c32d12552eb95745a4fee72bfe48b`；版本 `OSPRODWin4.6.0_D16707949_A16704710_L16700845`（4.6.0）。案例为 `AvatarID=1310/1409/1408`，`ServantID=11409`，`BattleEventID=11310/11408`；另比较Sam `EnhancedID=1`。沿用 [首轮调查](combat-ability-reconnaissance.md) 和 [表达式与动态输入调查](postfix-expression-dynamic-input-contract.md)，未改写其内容。

使用仓库外临时Python标准库脚本；递归枚举JSON字典，`$type`节点计数与类型set去重，含`PostfixExpr`的对象计一次表达式；运行时统计排除`.layout.json`。严格Base64解码后按前次候选结构检查输入索引、调用立即数、操作数数量和结束栈深度，没有实现生产解释器或调度器。

| 运行时Ability文件 | $type节点 | 去重类型 | 表达式 |
|---|---:|---:|---:|
| `Config/ConfigAbility/Avatar/Avatar_Sam_00_Ability.json` | 816 | 93 | 107 |
| `Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Sam_00_Ability.json` | 751 | 94 | 108 |
| `Config/ConfigAbility/Avatar/Avatar_Hyacine_00_Ability.json` | 382 | 58 | 90 |
| `Config/ConfigAbility/Servant/Servant_HyacineServant_00_Ability.json` | 258 | 46 | 32 |
| `Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json` | 1575 | 168 | 158 |

五文件共 **3,782个带`$type`节点、495个表达式对象**，其中493个有动态操作数，2个仅有固定操作数。495个表达式全部通过Base64、索引和候选栈结构检查，解析／结构失败0；这仅证明结构兼容。三个基础Avatar文件的完整类型交集为 **38种**，含表现、容器、目标与战斗类型，不能作为解释器核心规模。

前次低置信分类中，本次仍涉及 `CKCOFEAAJII`、`LAJIKDENEOO`、`RPG.GameCore.SetResilience`、`RPG.GameCore.AddGlobalDynamicOffsetIgnoreEntity`、`RPG.GameCore.SwitchBattleArea`、`NKLOMENKLHK`。前次未归入未知类的类型也不意味着执行语义已恢复。

定向读取五个Ability及对应Character、Avatar/Skill/SkillTree/Rank/Servant/BattleEvent Excel记录、全局模板、共享Modifier、目标Alias/Operation；跨`Config`搜索`Stance_*`、`ParamValue2`、累计槽、`ReduceNextActionDelay`、混淆任务和`CallBack_SettleSkillOrInsertAbility`。没有反编译原游戏，也没有游戏内事件日志。负面结论限定为本地配置和该搜索范围，不断言引擎缺少实现。

### 2.2 参数与置信度

一级为数值基线；机制随等级变化的输入对照十级。三个Avatar技能记录均支持1…15级，`MaxLevel=15`不能证明无星魂时可训练到十五级。技能树使用Level1；星魂、Advanced和剧情条件分别处理，未默认激活。

**事实／强支持：**沿用`00 ii`固定输入、`01 ii`动态输入，`02/03/04`加减乘；`10 nn`只是强支持的可调用结构，`11`只是当前结束／结果结构。**假设（合理候选）：**`05`除法、`0E`负号及`min/max/floor`数值语义仍保持前次置信度。本次结构检查没有反例，也没有独立引擎结果将候选升级为已确认。

已验证的字符串哈希连接已有名称与整数，但不证明读取实体、作用域、单位或提供者。`1659254037`继续按`Stance_One`强支持名称对应处理，数值未知；`Stance_Spread/All`同样不补显示值。`ReadInfo.Type=None`不代表默认0。

CSV D行区分最近局部声明与Character声明候选；同整数匹配不能自动证明每处读取正确实体。模板／Modifier参数复制、初始化默认和上下文优先级仍未知。正文的表达式数值是输入约束，不能直接等同最终HP、伤害或行动值。

### 2.3 外部来源、版本与访问限制

访问日 **2026-10-06**；全部外部请求显式通过`urllib.request.ProxyHandler`使用 **`http://127.0.0.1:7890`**，未绕过代理。以下页面成功读取，仅交叉检查可观察行为描述，不用于证明引擎实现。

| 来源 | 修订信息 | 适用范围与限制 |
|---|---|---|
| [Bwiki：流萤](https://wiki.biligame.com/sr/%E6%B5%81%E8%90%A4) | 100174；2026-07-28 | 普通／加强描述、提前、倒计时、弱点和超击破阈值；没有逐击顺序实验 |
| [Bwiki：风堇](https://wiki.biligame.com/sr/%E9%A3%8E%E5%A0%87) | 102316；2026-09-12 | 0速度、失血治疗、After Rain与额外行动；不定义混淆指令 |
| [Bwiki：白厄](https://wiki.biligame.com/sr/%E7%99%BD%E5%8E%84) | 100251；2026-07-31 | 多倒计时、敌方立即行动、反击、弹射、自动终结；不定义调度器 |

页面未注明严格适用本地4.6.0。**事实：风堇页面的十级Ica后续单体治疗描述为2%+20，本地1140903十级`ParamList[1:3]`为约2.8%+28。**采用本地参数并保留冲突，不以社区值覆盖JSON。（H27及十级绑定行）

Prydwen三角色页、Fandom的Hyacine/Combat、Phainon/Combat、Toughness及Honey Hunter尝试返回403；HomDGCat返回SSL EOF。KQM猜测指南地址404；`/firefly/`重定向图片，不能当已读机制文章；API找到`/i/firefly/`、`/i/hyacine/`、`/i/phainon/`，但已读页面只有信息图标题，未采用图片内容。Bwiki搜索API可访问，未得到能约束击破当段的独立观测。本次没有完成游戏内实验，外部补证没有解决事件顺序。

## 3. 流萤／Sam

### 3.1 普通Skill02：扣血、比例回能、两段伤害与提前

**事实：**`AvatarConfig(1310)`→Character `SkillList[1]`→`Avatar_Sam_00_Skill02_Phase01`→`TriggerAbility(Phase02,IsSkillPerform=true)`。选敌入口为`EnemySelect`，Ability用`SkillTargetEntityList`；`AbilityTargetEntity`实际填充与快照依赖Skill-runtime。（S01–S06）

Phase02 `[1]`为`LoseHPByRatio(Caster,MaxHP,Floor=1)`；`[2]`为`ModifySPNew.FixedAddMaxSPRatio`；`[4]/[6]`是两次Fire伤害。以下Character声明Pointer统一为`/DynamicValues/Floats/<hash>/ReadInfo`，索引零起始。（S03–S06、S09；BSam及对应D行）

| 输入 | 动态槽／来源 | 一级→十级 | 边界 |
|---|---|---|---|
| 扣血 | `482888879`→Skill02[1] | .4→.4 | MaxHP、Floor1明确；实际扣除受保底和当前HP影响 |
| 比例回能 | `38910034`→Skill02[2] | .5→.6 | FixedAddMaxSPRatio明确；上限／效率／事件规则未知 |
| 攻击倍率 | `-1847083384`→Skill02[0] | 1→2 | 两任务同槽，HitSplitRatio=.4/.6 |
| 削韧 | `1659254037`→Stance_One | **未知** | 不用显示值补30或10 |
| SPHitRatio | 固定 | 1、1 | 如何与SPBase和分段合并未知，不能重复发两份完整能量 |
| 下一行动提前 | `-439143209`→Skill02[3] | .25→.25 | 消费位置是监听Modifier |

**事实：25%提前已有显式链。** Passive `OnStart[8]`添加`MAvatar_Sam_00_Skill02_DelayReduce`，其`OnAfterSkillUse`判断当前`Skill02`，调用`ReduceNextActionDelay`，传`Arg0_NormalizedValue=.25`和`ModifierOwnerEntity`。（S07/S08）

共享模板判断是否当前回合持有者、是否插入／Ultra、行动阶段是否结束，选择直接`ModifyActionDelay(0-Arg0)`、`ModifyCurrentSkillDelayCost(0-Arg0)`，或加`MCommon_ModifyActionDelayOnTurnEnd`在`OnListenTurnEnd`应用。Bronya使用同模板，是独立对照。（T01/T02/T05）**推断：不需要Sam专用暗藏特例；精确时机仍依赖通用行动阶段。**`DelayRatio=1`及UI预览不能代替此路径。

### 3.2 强化Skill21：逻辑段、倍率和削韧输入

**事实：**Phase02 `[5]`循环四次，每次主目标一次，再Retarget最多两个邻接目标各一次；循环外`[8]`主目标、`[10]`邻接目标为末次。比例`.15×4+.4=1`。（S14–S16）静态有4个不同位置的伤害节点；展开为主目标5次、每个保持在集合中的邻接目标5次，两个邻接目标时至多15次单目标逻辑调用。这是请求结构，不是实测派发数。动画／WaitSecond支持五轮表现切分；动画命中、飘字聚合、死亡和目标变化使精确表现段数未闭合。主目标SPHitRatio=1；邻接任务省略该字段，缺省未知。

| 输入／写入结果 | 来源 | 一级→十级 | 消费 |
|---|---|---|---|
| `1882622235`主倍率基底 | Skill21[0] | 1→2 | 写Skill21_DamagePercentage供主目标读取 |
| `46116613`副倍率基底 | Skill21[1] | .5→1 | 写Skill21_DamagePercentageAD |
| `1444750242`自疗 | Skill21[2] | .25→.25 | HealByHealerMaxHP |
| `237049100`弱点持续期 | Skill21[3] | 2→2 | 基础版主目标AddModifier |
| `-2101032080/1996091412` | Skill21[4]/[5] | .2/.1→同值 | 击破特攻对主副倍率的系数 |
| `2144845684`上限 | Skill21[6] | 3.6→3.6 | 属性读取后比较／赋值钳制 |
| `_BreakDamageAddedRatio` | SetDynamicValueByProperty | 当前实体属性 | 属性变化回调重算 |
| Stance_One／Stance_Spread | 运行时槽 | **未知** | HitSplitRatio怎样缩放事件削韧未知 |
| `-1667871944` | Skill03[0] | .1→.2 | 临时Modifier修改击破类Defender_AllDamageTypeTakenRatio |
| PointB1 force比例 | SkillTree PointB1[0] | .55 | 激活且当前目标无火弱点时围绕伤害加／移除 |

**推断：**主副变量约束为`base+coefficient×min(currentBreakDamageAddedRatio,3.6)`；该min来自明确比较／赋值，不需要确认min函数操作码。（S10/S12/S17/S24/S29）PointB3读取攻击并剔除已有攻击转换，比较1800，通过`floor((eligibleAttack-1800)/10)×.007999999`候选表达式写击破转换属性。参数明确，floor／除法及属性基准完整规则仍未知。（S31及D行）

### 3.3 超击破运行链

图中实线是配置引用／变量依赖，虚线是未证明的执行边界；不表示任务数组已证明同步顺序。

```mermaid
flowchart LR
  A[Skill21伤害任务] -. 削韧派发和缩放未知 .-> B[OnBeforeBeingStanceDamage]
  B --> C{Break或ForceSuperBreak标记}
  C --> D[ParamValue2写入本击槽]
  D --> E[敌方Modifier累计MDF_TotalStanceDamage]
  A -. 攻击结束边界未知 .-> F[Sam OnAfterAttack Priority100]
  F --> G[DealSuperBreakDamage]
  E --> G
  G -. 缺省StanceValue未知 .-> H[复制累计槽或读取显式值]
  H --> I[ByBreakDamage / ByPureDamage / Super]
```

**事实：共享累计器属于目标。**`MStageAbility_BattleCommonRule_SuperBreak`向`AllDarkTeamWithAllDarkTeamUnselectable.RemoveBattleEvent`安装子Modifier，AliveOnly=false。局部槽`MDF_HitStanceDamage=-1094919248`、`MDF_TotalStanceDamage=2124587683`均ReadInfo=None。（S19/S20）

`OnBeforeBeingStanceDamage`判断目标已有Break、来源ParamEntity含STAT_ForceSuperBreakDamage或目标含同标记，满足任一条件才读VariateType=ParamValue2并累加。`AQABAQIR`字节`01 00 01 01 02 11`支持旧累计＋本击。`OnListenBeforeAction`和`OnAfterBeingAttackedEnd`清零。**事实：槽中没有按攻击者分桶声明；推断：无重入普通动作下是目标局部单攻击累计；跨插入／同时攻击隔离未知。**

Sam `PointB2_SuperBreakBuff.OnAfterAttack`为Priority100，按击破特攻选DamagePercentage，对AttackTargetList调用模板；基础PointB2参数`[2,3.6,.35,.5]`，安装受PointB2和RedMode等条件控制。（S18/S24/S30）

模板先定义ContextTaskTemplate的`TDF_TotalStanceDamageOnTarget`；若模板`StanceValue<0`，从当前目标指定子Modifier复制累计槽，否则取显式StanceValue；只有结果>0才请求Super伤害。（T03）

`BreakDamagePercentage=AQABAQAABQQR`，字节`01 00 01 01 00 00 05 04 11`，动态数组`[44044987,1039671212]`依次对应DamagePercentage与TDF累计，固定值30。**假设（除法候选）：**输出`DamagePercentage×(累计削韧/30)`。30是模板确实存在的操作数，不是Stance_One来源；ByBreakDamage/ByPureDamage后续公式未在此展开。

**未知：Sam未传StanceValue，模板只声明该槽ReadInfo=None，没有负哨兵默认。**“预期走累计分支”是推断，尚缺提供者、默认／继承与读取作用域契约。这与ParamValue2单位缺口不同，不能因找到累计器便宣称完整数值闭合。

### 3.4 第三段击破时的顺序约束

假设第三个逻辑段使韧性归零，之前没有强制超击破标记。配置要求累计器检查回调当时的Break；StanceBreakState.OnCreate又提供Break与击破效果；Sam到OnAfterAttack才请求超击破。**未知：事件名不证明它相对减韧、Break安装和普通击破伤害的真实顺序。**（S20/S21）

| 相容假设 | 第三段 | 第四／五段 | 证据限制 |
|---|---|---|---|
| H1：Before→减韧→安装Break | 普通Break分支不计 | 正常派发且目标仍在则可累计 | 合乎命名，没有生产端／日志证明 |
| H2：先建立本击Break再发事件 | 可累计 | 可累计 | 本地无法排除 |
| H3：值先分割／截断 | 可部分计或0 | 取决于破韧后是否提供理论削韧 | 没有ParamValue2生产定义 |

ForceSuperBreak标记会改变门控，不能把H1扩展为所有角色规则。破韧后仍有超击破的行为描述也不证明事件值等于韧性槽实际减少量：当前韧性为0时这种等同会遗漏后续理论削韧。名义／效率修正后／剩余韧性截断值均未辨识。**结论：第三段是否计入未知；第四第五段存在条件路径，实际值及派发未证明。**

### 3.5 弱点植入与强制削韧

**事实：**基础Skill21给主目标加FireWeakType，持续参数2；OnStack用`StackWeakness(OP=Attach,Fire)`，带STAT_AttachWeakness、Stacking=ReplaceByCaster。（S13/S22）持续期刷新、移除时多来源弱点合并仍属运行时。

PointB1激活且目标无火弱点时给攻击者ForceStanceDamage，叠ForceStanceBreakRatio=.55，围绕主副伤害加／移除。（S14/S23/S29）这是共享标记和属性的组合，不是另一套完整公式。RedMode的Attacker_StanceBreakAddedRatio=.5与force比例如何组合未知；植入何时立即生效也不能只靠任务位置证明。

### 3.6 RedMode、映射、倒计时和退出

**事实：**终结技创建BE11310，传BattleEvent_Sam_00_BaseSpeed，绑定Skill03[3]=70；同时声明RedMode、ModifyActionDelay.AddNormalizedValue=-1、ModifySPNew.AddRatio=1。BE记录Light／AssistEvent，入口到PassiveSkill01_BattleEvent，事件Modifier叠BaseSpeed并锁延迟。（S11/S25–S27）

RedMode OnStack映射ControlSkill01→Skill11、02→Skill21，叠速度和抗性等；OnDestroy映回01/02并清衍生状态。速度Skill03[2]一级30、十级60。CharacterChangePhase也存在，但战斗状态以映射、属性和行为标记为依据。（S24）

BE OnPhase1向BattleEventCaster请求插入BattleEvent_Insert，Priority=AvatarBuffOthers，随后ForceKill事件。退出能力控制检查通过时移除RedMode；否则安装ExitRedMode，其OnModifierRemove在不含STAT_CTRL时重试插入并移除自身。（S27/S28）**未知：删除与请求执行先后、控制状态重试可达性、死亡／复活／波次边界。**

### 3.7 基础与Advanced差异、人工报告逐条审计

**事实：**AvatarConfigEnhanced[8]记AvatarID1310、EnhancedID1，JsonPath指Advanced Character，技能为1131001…1131009系列；Character连接Advanced Ability。基础AvatarConfig连接基础文件。（A01）**未知：实际选型／解锁、两套是否合并加载、同名定义解析。**文件共存不证明同时生效。

按Ability／Modifier名规范化`_Advanced_Sam_→_Sam_`对齐，去除可明确识别的镜头／音效／模型／UI预览后人工核查；原始19个差异名称仍含表现变化，不当作19项机制变化。

| 机制 | 基础 | Advanced | 结论／证据 |
|---|---|---|---|
| 火弱点 | 主目标、动态持续期2 | 主＋邻接、固定2 | 事实：范围变化；S13/A02 |
| 非弱点force | PointB1=.55及Skill11/21围绕伤害的分支 | 对应force分支／定义消失 | 事实：移除该实现途径；S23/S32/A02/A10 |
| 自疗 | Skill21[2]=.25 | 固定.25 | 事实：数值不变；Advanced[2]/[3]=0且不消费，不能解释成治疗／时长0 |
| PointB1 | 非弱点force | RedMode叠BreakDamageAddedRatioBase=.25、次数3 | 事实；A03/A06 |
| PointB1触发 | 无此链 | OnTriggerBreak且Skill11/21、次数>0时减次数，对匹配Sam BE加归一化延迟+.1 | 事实：延后倒计时，非自身提前；单位／锁来源判断未知；A04 |
| 超击破 | 阈值2/3.6、系数.35/.5 | 1.5/3、1/1.5 | 事实：同模板／事件，参数和安装位置变化；S30/A05/A07 |
| 攻击转击破 | [1800,10,.007999999] | 同值同主体结构 | 部分理解：函数／属性规则仍候选；S31/A08 |
| 强化伤害 | 四次＋末次，主副倍率变量 | 同组合，去force分支 | 事实；A02 |
| 倒计时锁 | 白名单Caster | Caster+BattleEventCaster | 事实：延迟来源许可变化 |
| Rank06火穿透 | UltraDamageTypeAddRatio中叠FirePenetrate | 改名Rank06_FirePenetrate | 名称变化不等于新公式；星魂独立条件 |
| Rank01名称解析 | 基础Modifier | Advanced OnStart仍引用MAvatar_Sam_00_Rank01 | 事实：跨套名称残留，基础定义共享加载未知；A09 |

Rank01 BPNeed修改、Rank02追加行动／冷却、Rank04抗性主体未发现要求新调度原语；名称、声音、缓存状态差异不据此认定完全等价。星魂／秘技条件保留在CSV索引，零星魂基线不默认执行。

对[人工报告](avatar-sam-observations.md)逐条审计，未修改原文：

| 人工观察 | 审计 | 独立依据／修正 |
|---|---|---|
| 基础配置、加强版未发现 | 修正 | 基础成立；加强有Enhanced入口；A01 |
| Skill02 .4/.6二段 | 支持／未闭合 | 两逻辑任务成立；表现和回调数非已证；S05/S06 |
| 扣最大HP40% | 支持 | ReadInfo→131002[1]=.4、Floor1；S03/S09 |
| 固定比例回能成长 | 支持／未闭合 | .5→.6及字段成立，完整能量规则未知；S04/S09 |
| 25%提前未发现 | 修正 | 监听→共享模板→阶段分支；S07/S08/T01/T02 |
| 强化自疗25% | 支持 | 基础动态、Advanced常量分别核实；S12/A02 |
| 主／邻接扩散 | 支持／未闭合 | Character SubTarget与Retarget MaxNumber2；死亡快照未知 |
| .15×4+.4、五段 | 支持／未闭合 | 逻辑轮与比例成立，精确表现命中／事件数未知 |
| 超击破未发现 | 修正 | 共享累计器＋角色消费者＋模板；S18–S20/T03 |
| 终结技新增倒计时 | 支持 | BE11310及能力链；S25–S27 |
| 速度70未确认 | 修正为支持 | Skill03[3]→创建参数→BaseSpeed |
| RedMode速度／抗性 | 支持 | 真实属性和控制任务；S24 |
| MDF_PropertyValue或为效率 | 修正 | 是通用Modifier参数；效率.5实际位于ModifyDamageData.Attacker_StanceBreakAddedRatio |
| -1对应100%提前 | 支持／未闭合 | 确有归一化-1请求；基准和队列边界未知 |
| HP减伤、BE阈值、攻击转换待研究 | 补充／部分理解 | Passive HP回调、PointB2/3可定位，公式与顺序非全闭合 |

### 3.8 剩余未知

主要为削韧生产端与击破当段、Stance_*值、模板缺省StanceValue、累计器重入隔离、控制／死亡下退出、Advanced锁白名单和实际选型。不能用发现更多字段替代这些契约。

## 4. 风堇／Hyacine

### 4.1 纯治疗技能执行

**事实：**Avatar1409→Character `Skill02(TargetType=AllTeamMember)`→Phase01→`TriggerAbility(Phase02,IsSkillPerform=true)`；Phase02在CasterServant活体数<=0时CreateServant11409，否则复用。之后有团队治疗、忆灵治疗、ModifySPNew.AddRatio1、SkillPerformFinish，动画等待位于召唤和治疗／完成之间。（H01–H08）

```mermaid
flowchart LR
  A[Skill02入口] --> B[Phase01触发Phase02]
  B --> C{CasterServant活体数为0}
  C --> D[CreateServant11409并传动态值]
  C --> E[复用现有忆灵]
  D -. 创建完成边界未知 .-> F[团队HealHP排除Caster.GetServant]
  E --> F
  F -. 调度和等待未知 .-> G[CasterServant专用HealHP]
  G --> H[ModifySPNew / SkillPerformFinish]
  D --> I[忆灵被动Modifier]
  I --> J[失血标记与边界治疗]
  I --> K[After Rain插入行动]
```

实线为引用／数据依赖，不证明同步执行。技能140902一级记录SPBase30、SPMultipleRatio.5、BPNeed1、DelayRatio1、AttackType=BPSkill、SkillEffect=Restore。Ability有AddRatio1，却没有手写扣1战技点；Phase02.OnStart[13]有SkillPerformFinish。（H07/H08/H26）**推断：基础能量和战技点参与公共Skill流程；未知：选择SPBase、效率、SPMultipleRatio和扣／回资源时序。**非攻击技能仍有阶段、资源与完成事件，不能把完成当普通函数return。

### 4.2 HealHP输入契约

Character四个ReadInfo均为SkillParam/Skill02，以下是实际消费，不是ShowHealList推导。（H05/H06/H26；BHyacine和D行）

| 目标 | HealPercentage | ModifyValue | 一级→十级基础输入候选 |
|---|---|---|---|
| AllTeamMember - Caster.GetServant | -1544075911→Skill02[0] | 26571817→[1] | 风堇MaxHP×.04+40 → ×.08+160 |
| CasterServant | 1162693943→[2] | -203632277→[3] | 风堇MaxHP×.05+50 → ×.1+200 |

**事实：**两任务均FormulaType=HealByHealerMaxHP，没有显式把属性读取者改为受疗者。**推断：默认healer是执行任务的风堇，HP基准不是Ica。**完整公式怎样合并百分比／固定值、治疗／受疗加成、额外治疗、过量、上限和异常状态仍未知，不能凭公式名认定完整算法。

Ica后续治疗先显式读CasterSummoner.MaxHP，构造ModifyValue，不传HealPercentage；执行主体是Ica。**事实：HP来源与治疗行为来源可分离；推断：默认healer仍为Ica，不能因公式用了风堇MaxHP便把所有治疗事件归风堇。**

OnBeforeDealHeal/OnAfterDealHeal、SetDynamicValueByHealDataProperty、ModifyHealData.Healer_HealRatio提供挂钩。风堇累计`_HealValue×(1+ExtraHealRatio)`等值，PointB1在低血量条件修改HealRatio。（H24/H25）**未知：记录尝试治疗、有效恢复还是含过量的名义值；多目标事件次数、双方加成、免治疗及Limbo处理未恢复。**

### 4.3 目标集合代数

**事实：**AliasDict.AllTeamMember为Caster→TargetMapAllTeamMember；CasterServant查询Servant、AliveOrLimbo，再比较ParamEntity.GetSummoner==Caster；OperationDict.GetServant先映射召唤物再按Servant类型过滤。（H11–H13）

| 真实表达式 | 配置约束 | 缺口 |
|---|---|---|
| AllTeamMember - Caster.GetServant（H05） | 团队集减自己忆灵 | 是否含别人忆灵、去重／排序和空查询行为 |
| CasterServant（H06） | 按召唤者匹配，允许AliveOrLimbo | 创建判断额外AliveOnly=true，状态范围不完全同一 |
| AllTeamMemberWithUnselectable-Caster（H22） | HP Halo扩展不可选成员并排除Caster | Halo的Caster、成员关系与刷新 |
| (ModifierOwnerEntity + AllTeammateWithUnselectable).WithBattleEvent.SortByActionOrder（P10） | 联合、扩展BE、排序 | 运算语法／优先级、快照、重复实体 |
| (AllTeammateWithUnselectable - Phainon_ActionableTeammember).WithBattleEvent（P11） | 特殊可行动队友不被离场 | 状态变化时更新时机 |

**推断：**无自己忆灵时差集应保留团队集；**未知：**底层空查询是否确实空集合。不能把CasterServant与Caster.GetServant视为所有状态下完全同义。跨角色用例支持共享目标语言，但没有集合求值器实现。

### 4.4 Ica生命周期、继承、状态与重建

CreateServant实参含当前`_SummonerHealValueTotal`及SkillP01_P3_DamageIncrease、P4_LifeTime、P5_Layer，来自风堇Passive[2:5]，一级`.4/2/3`、十级`.8/2/3`。（H04及BHyacine）

**事实：**AvatarServantConfig[3]指独立Character，技能1140901/03/05/06连接攻击、被动、BattleCry、DeathRattle与公共Servant能力。HPBase="0"、HPInherit="#1"、HPSkill=140904；SpeedBase="0"、SpeedInherit="0"、SpeedSkill=140904。（H09/H10）**推断：**若#1是一起始技能参数号，则取Passive[0]=.5、继承50%MaxHP；**未知：**该字符串解析和创建时属性快照没有本地实现，不标为已恢复HP算法。

Servant Character的ReadInfo.SkillParam与AvatarServantSkillConfig TriggerKey匹配；如何取召唤者技能等级并注入仍属初始化契约。AvatarServantSkillLink全表没有11409；其他连接1409的Servant技能不能替Ica造必经桥。（H28）

**事实：**Ica有独立HP和可变状态：扣自己的HP、读取自己的MaxHP、保存自己的治疗累计。OnBeforeDying将累计复制给CasterSummoner._TempServantHealValueTotal；新实体OnStack在临时累计>0时复制回来，说明重建可携带部分状态，不能一律清零。（H14/H15）

活体存在则不再次CreateServant；死亡／Limbo但未销毁时可能再满足创建条件，替换、上限、旧对象清理和主从解绑未知。BattleCry首次分支给召唤者15+30=45，再次15，并设置_FirstTimeSummon=1；**本地未找到初始0写入，不能依赖None=0闭合。**DeathRattle读取1140906[0]=.3请求召唤者行动提前。（H16/H17）

### 4.5 失血标记、延迟治疗与自身扣血

**事实：**OnListenHPChange读ParamValue到HPChangeValue；值<0、ParamEntity属于允许的Light集合、不是Ica自身且尚无LoseHpFlag时添加标记。（H18）这支持按目标记录待治疗，不支持每次失血自动累计独立次数。

实际入口为OnListenBeforeTurnPhase1End，以及CheckParamFlagCallBack中ByContainsParamFlag(CallBack_SettleSkillOrInsertAbility)。空的OnActionEnd／OnListenActionEnd不作实际治疗证据；命名标记由谁注入未知。（H19/H20）

| 步骤 | 实际输入／状态 | 边界 |
|---|---|---|
| 查待治目标 | 外层Retarget带标记AllLightTeam、MaxNumber1触发一次链 | 嵌套遍历／捕获和重入未知 |
| Ica扣血 | LoseHPByRatio(Caster,MaxHP)，1140903[0]=.04；实际比例写_RealRatio | 不能把名义4%当所有条件下实际扣除 |
| 记录扣血 | 自身MaxHP×_RealRatio写扣血和累计槽 | 属性读取时机未知 |
| 标记目标治疗 | 显式召唤者MaxHP×[1]+[2]，然后移标记 | 一级.01/+10，十级约.028/+28 |
| After Rain额外团队治疗 | 有召唤者Halo时再用[3]/[4]治疗AllLightTeam | 一级.01/+10，十级约.028/+28 |

这是事件、Modifier状态与HealHP/LoseHPByRatio共享原语组合。多次失血合并、Ica濒死中断、治疗引发HP变化的重入抑制、两个结算入口同遇时去重仍未知。Ica自身失血被排除出标记，不能据此构造无限自触发。（H18–H20/H27）

### 4.6 After Rain与0速度行动

**事实：**终结技两组治疗团队一级`.05×MaxHP+50`、忆灵`.06×MaxHP+60`；十级`.1/+200`、`.12/+240`。读取风堇当前MaxHP并剔除HPConvert后，把基础HP、比例`.15→.3`、固定`150→600`及星魂参数传MaxHpHalo，LifeTime=3。（H21/H22）

Halo声明LifeStepMoment=ModifierPhase1End；自身在风堇上，子Modifier向团队叠HP。OnActionPhaseBegin读剩余持续期写UI，不是UI生成真实时长。OnAfterSkillUse请求TurnInsertAction(CasterServant,Priority=Character_ChainSkill)，支持风堇行动后驱动忆灵攻击；请求是否立即成功、被禁普通行动时是否准入仍由运行时处理。

Ica OnStack明确SpeedOverride0、SetEntityActionState(UniqueName=Hyacine_Summon,ActionState=false)、LockActionDelayChange，并请求延迟隐藏行动条。（H14）**推断：0速度与插入通道共存；不能实现为速度0禁止所有行动／能力。**Phainon关闭普通行动但由BE驱动提供独立对照。

Ica OnAfterSkillUse在召唤者有Halo时调用CKCOFEAAJII、目标Caster。活动用例同类型带GNLDHNBHMOC=ActionPhaseEnd/TurnEnd，支持阶段／持续期步进候选。社区描述“自身状态持续期-1”不能证明其省略阶段默认、递减量、过滤范围。（H23/H29）

### 4.7 剩余未知

完整HealHP／记录值、创建继承／替换同步、团队Servant成员关系、首次变量、命名结算回调生产、混淆持续期任务及插入准入未闭合。基础输入可追，端到端精确执行结果仍不足以证明。

## 5. 白厄／Phainon

### 5.1 技能身份、映射与变身

**事实：**Character有普通Skill01/02/03、强化Skill11、防御Skill21、弹射Skill22。Skill31属于终结技能力组合与自动插入路径，不是编号暗示的常规可选技能。（P01/P02/P20）

| 身份 | 记录／入口 | 主要行为 |
|---|---|---|
| 普通普攻／战技 | 140801/140802，Skill01/02 | 正常选敌、战技邻接 |
| 终结技进入 | 140803，Skill03 | Ultra、BE循环、区域切换 |
| 强化普攻 | 140808，Skill11 | 强化扩散、资源变动 |
| 防御反击 | 140809，Skill21 | Guard、敌方零延迟、标记、Insert |
| 资源弹射 | 140811，Skill22_Entry | 消耗决定次数，四层v2 |
| 自动终结 | Skill03参数、Skill31_SelectTarget/Phase01/02 | 最终BE／结束检查请求 |

Ultra OnStack映射ControlSkill01→Skill11、02→Skill22、04→Skill21；OnDestroy映回01/02并清第四控制位。子Modifier给敌人物理弱点，ActionBarManager/Halo处理队友离场。CharacterChangePhase/Model不是唯一战斗证据。（P03/P10/P11）

### 5.2 终结技状态机

```mermaid
flowchart LR
  A[Skill03进入Ultra] --> B[循环CreateBE11408 N=8]
  B --> C[索引 / 速度 / 初始归一化延迟]
  C -. 排序与同值处理未知 .-> D[BE OnPhase1]
  D --> E{FinalHint}
  E -->|否| F[TurnInsertAction强化行动]
  F --> G[Skill11 / Skill21 / Skill22]
  E -->|是| H[TurnInsertAbility Skill31]
  H --> I[最终攻击 / ForceKill剩余BE]
  I --> J{剧情或Cyrene续期}
  J -->|普通分支| K[区域清理 / WaitFrame / RemoveUltra]
  J -->|特殊分支| B
  K --> L[解除离场 / 技能映回 / 排序处理]
  L -. 具体原行动值恢复未知 .-> M[正常调度]
```

实线是配置依赖，TurnInsertAction/Ability是请求，不证明调用点完成。WaitAnimState、WaitTimelineFinish、WaitFrame(IsRealFrame=true)及异步区域／模型成功回调不能随意删除。Ultra的EnduranceLogicOnly、常量500等不能凭名解码为调度优先级。临死、BE为空、剧情和Cyrene续期路径使“八轮必退出”不足以描述数据。（P03/P04/P21/P22）

### 5.3 数量、索引、初始行动值、排序和重定向

**事实：**Skill03_Phase02.OnStart[4]循环上限Skill03[3]=8，ADF_Index从0起；每次传BE_Index=ADF_Index、BE_Count=8、BE_Speed=CDF_SpeedConvertRatio×Phainon_BaseSpeed，索引再+1。（P04/P24）

BE11408为Light／AssistEvent，绑定Skill03_BattleEvent。OnAdd的SetActionDelay.NormalizedValue编码`AQABAQAAAQIAAAMQAgUR`、字节`01 00 01 01 00 00 01 02 00 00 03 10 02 05 11`，动态数组`[BE_Index,max(696029444),BE_Count]`、固定1。**假设（函数／除法候选）：**`i/max(1,N-1)`，N8时为0,1/7,…,1；`i>=N-1`加FinalHint。（P05/P06）

**事实：8次对象创建请求，不是单对象减1。未知：**显示是否聚合／隐藏、死亡重建后数量。显示条目不能直接当普通回合数。

Phainon_UltraBE按BaseSpeed Modifier过滤BattleEventEntityList；初始RedirectActionDelayChange到SortByActionOrder.Select1。Ultra监听BE死亡，集合为空则取消，否则死者属于该集时改到Select2。（P03/P23）**未知：**死亡回调是否仍含死者、Select默认索引、同值稳定排序、跨拥有者隔离。该别名未显式按BattleEventCaster过滤，不能直接推广为多白厄完备契约。

### 5.4 “固定速度”及特殊行动生成

**事实：**被动读取BaseSpeed写Phainon_BaseSpeed，普通比例取Skill03[2]=.6，Rank01另取星魂输入；BaseSpeed和比例变化有刷新BE属性路径。（P08/P09及BPhainon）因此取的是角色BaseSpeed而非完整当前速度，不是永远冻结的常量。**推断：普通SpeedDelta不应直接作为事件输入；未知：BaseSpeed／转换定义完整规则。**锁定白名单、reason和Bit_Decrease的底层语义仍未知。

BE OnPhase1普通分支请求TurnInsertAction给BattleEventCaster，标签Phainon_BEInsertAction、CanInsertUltraSkill=true；最终分支请求TurnInsertAbility Skill31_SelectTarget，Priority=AvatarInsertAttackSelf，然后ForceKillBE。（P07）标准8事件约束为 **7个强化行动请求＋1个自动终结请求**；额外行动／取消／重建可改变实行动数，不是8次玩家自由选择。

插入能力有OwnerAliveOrLimbo、STAT_CTRL/DisableAction的Abort及UnusedCount=1预检。配置说明条件，不定义队列持久性、重入去重、同优先级排序和失败删除时机。

### 5.5 全敌方SetActionDelay0、队友离场与AV

防御Skill21声明资源、Guard、SetActionDelay(AllEnemy,Value=0)、敌方Mark、等待和SkillPerformFinish。（P13）**事实：不是直接TriggerAbility敌人。未知：**技能未结束、敌人正在行动、多个0并列、无法行动／死亡实体准入与排序。数据只提出延迟设置请求。

ActionBarManager进入时对`(ModifierOwnerEntity+AllTeammateWithUnselectable).WithBattleEvent.SortByActionOrder`逐个添加ActionOrder Modifier，Count为递增索引；关闭白厄普通行动、锁延迟；若当前回合未结束还ResetActionDelay(SkipTargetTurn=true)。（P10）

TeamStealth向不具STAT_ForceActionable的队友及相关BE加AttachEntityDeparted(MuteEntityAction)，状态组明确HideEntity、MuteEntityAction；ForceActionable新增／移除监听调整豁免。（P11/P12）

退出按保存Modifier值排序处理实体，移除离场和排序标记、解除白厄锁并加退出增益。**事实：保存的是顺序Count，未见读旧ActionDelay存槽或明确设回旧值。未知：**离场冻结、引擎快照或区域机制怎样保留数值AV。社区“原行动状态”不能证明实现。

### 5.6 Guard、敌人行动与反击插入

**事实：**Guard叠AllDamageReduce=.75，初始层含1，Rank04可额外加层。OnAfterBeingAttacked遇Dark加层并清标志；OnListenBeforeSkillUse对Dark设置_haveNotGainCountFromEnemyAction=1；OnListenAfterAction若仍1加层，再清零并HitBackCheck。（P14）**推断：**让攻击／非攻击行动均可记层并避免同动作重复；多段技能实际事件计数未知。

Mark移除受ByTurnOwnerHasPendingOneMore(Inverse)条件约束，不是每次攻击即完成敌人机会。HitBackCheck非Limbo时查剩余带Mark敌人，**查不到时**有活敌才请求TurnInsertAbility(Skill21_Insert_Phase01)；无活敌则安装InsertCheck，在创建、进入、自定义、波次、插入结束入口重试。（P14/P16）Guard也监听Phainon BE回合开始，清Mark并请求反击，是另一入口。

**未知：**死亡即时过滤、无法行动者标记、多次行动pending生产、双入口去重、请求拒绝补偿。不能写成所有敌人各行动一次后必反击。

反击读取Guard层数，群攻一次、四次随机单体弹射；一级`.2×(1+layer×.2)`及`.15×(1+layer×.2)`，十级主系数`.4/.3`。分别消费Stance_All/One；临时AddRegardAsAttackType(Insert→BPSkill)在末尾清除，再移Guard。（P15/P25）这是攻击类型重标记和共享伤害模板组合。

### 5.7 Scourge、净化、随机弹射与四层群攻

**事实：**Skill22_Entry以Energy>=Skill22[3]=4走v2。Count在ContextAbility由min(Energy,4)候选式设置；普通／v2先DispelStatus(Caster)、存旧资源，再调用LAJIKDENEOO，目标Caster、命名资源Skill22_Energy、输入0-Count。（P17–P19）

**推断：**该混淆任务按有符号增量修改资源；正量增益、负Count消耗和消费后比较形成约束，但上下限、通知、clamp和失败回滚未知，不能以普通SetDynamicValue替代。Rank02在消耗4层条件满足时请求Phainon_Free_Skill22插入行动，基线不默认加入。

| 输入 | 一级→十级 | 真实消费 |
|---|---|---|
| Skill22[1]弹射倍率 | .225→.45 | 每次命中，未额外传HitSplit |
| [2]每层次数 | 4→4 | Loop=4×Count |
| [3]上限 | 4→4 | min候选与v2阈值 |
| [0]群攻倍率 | 2.25→4.5 | 四层且有活敌追加，HitSplitRatio=1/ADF_TargetCount |
| [4]总量 | 5.85→11.7 | 不是群攻输入；16×.225+2.25=5.85只作交叉检查 |
| 削韧 | **未知** | 弹射Stance_One、群攻Stance_All，不补显示值 |

Bounce_SelectTarget模板用GLOABNLLLEL、TemplateParamEntityList、ByRandom、IncludeLimbo、MaxNumber1，通过HP／无活目标谓词后执行调用方ParamTaskList。（T04）**事实：**选择与任务序列传递复用；**未知：**概率、重复抽取、死亡替补、过量伤害和目标池快照。四层可展开16次弹射请求＋群攻，不保证16次有效伤害。

### 5.8 自动Skill31、清理与回归

FinalHint BE请求Skill31_SelectTarget→Phase01/02。最终伤害消费Skill03[0]一级4.8、十级9.6，结合剩余ADF_BECount与被动.125形成倍率；不是无条件直接输出4.8。Stance_All与群体目标数参与输入。（P07/P20/P21/P24/P27）

普通结束分支清Guard／Limbo，最终伤害与DamagePerformFinish，ForceKill剩余BE，等待Timeline，移VisualManager，Include Phainon_00_ClearAvatarArea(IsAsyncLoad=1)、WaitFrame、RemoveUltra。Ultra销毁映回技能／清弱点，依赖ActionBarManager销毁解除离场。（P03/P21/P22）

**事实：**Phainon_UltraNeverEnd剧情／Cyrene条件会重建BE，非总退出；普通基线假设这些条件未激活，临死另有自动终结入口。**未知：**末BE删除后的Count视图、异步区域／模型成功边界、自动能力取消补偿和数值AV恢复。

### 5.9 剩余未知

对象、索引、速度来源、分支与退出请求可追；同值排序、锁reason、重定向集合视图、原AV、无法行动／多次行动、队列去重、资源混淆和RNG仍缺。不能改成理想连续八回合并宣称等价。

## 6. 共享运行时发现

| 分类 | 共享原语／契约 | 组合和新增约束 |
|---|---|---|
| 已有理解（配置层） | PredicateTaskList、Retarget、SetDynamicValue、Add/RemoveModifier、TriggerAbility | 条件／变量／目标拼装机制；不是角色ID直接决定执行；S14/H04/P18 |
| 已有理解（绑定层） | SkillParam／SkillTreeParam、Character/Servant记录 | 固定索引能闭合大量输入；当前属性和运行时槽仍不同于技能常量 |
| 部分理解 | DamageByAttackProperty、HealHP、LoseHPByRatio、ModifySPNew | 同类型承载普通／超击破、直接／事件治疗；完整公式和归属未知；T03/H05/H19/P15 |
| 部分理解 | StackProperty／StackWeakness、持续期、Halo／AdditionDependency | 变身、弱点、HP转换、离场均为组合；刷新和销毁规则未知 |
| 新增约束 | OnBeforeBeingStanceDamage、ParamValue2、OnAfterAttack | 目标侧累计器与攻击者侧消费者分离；需单位、顺序和作用域契约 |
| 新增约束 | TurnInsertAction／TurnInsertAbility、ControlSkill | 0速度／禁普通行动可与插入共存；可选行动与自动能力不同；H14/H22/P07 |
| 新增约束 | CreateServant／CreateBattleEvent／ForceKill | 独立实体生命周期，不能把BE等同普通角色回合 |
| 新增约束 | Set/Modify/ResetActionDelay、Lock、Redirect、ReduceNextActionDelay | 普通回合、插入、阶段内技能、离场要不同处理；T01/P06/P10/P13 |
| 运行时黑盒 | 混淆资源／持续期／随机选择 | 输入和实例约束候选，未证明副作用 |
| 运行时黑盒 | 事件派发、队列、即时／快照读取、目标语言 | 横跨角色，比增加一个伤害类型更影响精确性 |

**推断：角色特定的是参数、条件和组合，未见这些例子要求每个角色独立伤害解释器。**共享类型复用不等于类型语义已知；原始类型数和交集也不能直接估算核心规模。

**事实：有可变值生产后再消费的结构约束。**Sam属性变化回调重写Skill21倍率槽，攻击任务读取该槽；Phainon在循环中写ADF_Index、传入创建实参并递增，而BE自身保存BE_Index；资源技能Count显式放在ContextAbility后被循环和模板任务序列消费；Ica事件读ParamValue后写标记／局部值，再由结算回调读取。（S17/P04/P18/H18–H20）**推断：**全文件加载时一次性冻结所有表达式无法表达这些设计；但这不证明每个嵌套任务都即时读值。创建实参是否先求值再复制、循环是否捕获变量、模板是否继承Ability上下文、Modifier回调重入时看到哪个版本，仍按前次作用域结论保留未知。

条件基线独立记录如下；所列是本次链路相关条件，并非所有星魂的完整机制调查。

| 条件域 | 基线处理 | 相关配置证据 |
|---|---|---|
| Sam技能树 | PointB1 force／Advanced新效果、PointB2 SB、PointB3转换分别检查是否激活 | S29–S31/A06–A08；SkillTreeParam与BySkillPointActivated |
| Sam星魂 | Rank01改变BPNeed；Rank02追加行动／冷却；Rank06穿透／效率增量不混入零星魂值 | RedMode、独立Rank能力、SkillRank声明；A09名称残留未闭合 |
| Hyacine技能树／星魂 | PointB2驱散、PointB1治疗数据修正、PointB3属性转换独立；终结Halo额外Rank参数不默认有值 | H21/H24/H25及Character声明 |
| Phainon星魂 | Rank01速度比例、Rank02四层后额外行动、Rank04 Guard额外层分别分支 | P09/P14/P18/P19；未将分支参数加入普通基线 |
| Advanced | EnhancedID=1选型，不自动覆盖基础报告 | A01；实际加载／合并规则未知 |
| 剧情／其他角色条件 | UltraNeverEnd／Cyrene续期假设未激活 | P21；该假设不消除配置中的特殊分支 |

## 7. 有证据支持的隐式Skill-runtime行为

| 行为 | 本地对照 | 最小结论和边界 |
|---|---|---|
| 初始化技能目标、主副目标 | Character.TargetInfo、SkillTargetEntityList、AbilityTargetEntity/AdjoinEntity | **推断：**入口层传目标；选择／执行时快照、死亡重选未知；S02/S14/H02/P02 |
| 普通战技点消耗 | BPNeed；Hyacine无扣点任务；Sam Rank01显式ModifySkillPropertyByName BPNeed Unset／恢复 | **推断：**BPNeed参与公共流程；扣点时机、退款未知 |
| 基础能量输入 | SPBase、SPMultipleRatio与AddRatio／SPHitRatio共存 | **推断：**依赖当前技能上下文；AddRatio1不等于回满，逻辑段不直接重复SPBase |
| 标准行动成本 | DelayRatio、ModifyCurrentSkillDelayCost、SkillPerformFinish、阶段谓词 | **推断：**公共阶段／成本流程；精确结算与插入规则未知 |
| 完成／等待 | IsSkillPerform、WaitAnim/Timeline、DamagePerformFinish、SkillPerformFinish | **事实：**显式通知存在；**未知：**释放控制和事件派发，不能随意删除等待 |
| Stance_*注入 | 三案例共用槽，未有足够实际数值绑定 | **未知：**疑似Skill-runtime提供，未找到生产端；不以ShowStanceList/StanceDamageDisplay补值 |

Sam25%提前已经是显式Modifier＋模板，不归入角色专用隐式引擎特例。Phainon创建BE、Hyacine召唤和治疗也显式；真正隐式的是它们依赖的入口、队列和生命周期。

## 8. 更新后的缺口矩阵

| 来源类别 | 未闭合契约 | 影响 | 本地约束 |
|---|---|---|---|
| 编码 | 除法／函数、混淆任务、省略字段默认 | BE位置、资源、随机、持续期 | 候选结构无反例，操作数和实例已定位 |
| 绑定 | Stance_One/Spread/All、模板StanceValue缺省 | 普通／扩散／弹射／SB输入 | 消费／名称可见，未知不补零／UI值 |
| 绑定 | SkillRank、Servant等级、#1、EnhancedID | 条件数值、创建与选型 | 表／Character入口和候选索引可见 |
| 运行时语义 | ParamValue2、Break安装、清零／累计时序 | 击破当段和超击破 | 共享累计器、消费者、转换模板可见 |
| 运行时语义 | healer、公式、有效／名义治疗、事件归属 | 治疗增益、过量、递归 | HP来源、百分比／固定输入、挂钩可见 |
| 运行时语义 | 集合语法、空集／快照／随机分布 | Servant成员、弹射、BE归属 | Alias/Operation及跨角色对照可见 |
| 运行时语义 | Insert准入／优先级／去重／补偿 | 0SPD忆灵、反击、自动终结、退出 | Priority/Abort/UnusedCount请求可见 |
| 运行时语义 | 离场数值AV、零延迟同值排序、Lock/Redirect | Phainon退出及敌方立即行动 | 排序标记和延迟任务可见 |
| 运行时语义 | 创建、死亡、Limbo、重建、异步 | 重复Ica、BE清理、跨波 | 创建入口、部分状态保存和重试可见 |

这些不能统一解释为操作码未知；即使操作码全解出，事件、生命周期和调度仍缺。定向搜索可能补调用者／默认配置，但不会凭空提供任务实现。

## 9. 对战斗运行时可行性的更新判断

**推断：配置驱动方向更可信，精确模拟仍未被证明可行。**三例跨实体、攻击双方Modifier、模板和控制映射复用，能够减少人工角色特例；此前超击破无连接、0速度无法行动、单倒计时代表白厄全部回合的模型都不足以解释配置。

结构追踪已可行；带明确假设的局部输入验证可行；宣称全角色精确伤害／行动序列目前证据不足。Sam追到事件消费但不能给逐段正确SB；Hyacine追到治疗数值但不具完整治疗／创建时序；Phainon追到对象与请求状态图但缺数值AV恢复。未知必须保留，不能补显示数或直觉同步顺序。

## 10. 唯一建议的下一项调查

**仅建议：定向调查`OnBeforeBeingStanceDamage.ParamValue2`生产契约与击破当段顺序。**选基础Sam Skill21、无ForceSuperBreak标记的单敌，让第三逻辑段恰好击破；对照攻击前已击破条件，记录每段名义／效率修正削韧、Break建立、累计清零／增长和攻击末SB。能取得生产端定义／事件日志则优先使用；否则以控制变量观测约束，保留不可辨识项。

该问题直接阻断逐击数值链，有具体生产端名、消费者和反例场景，适合狭窄补证。验收仅区分当段计入、效率／剩余韧性截断和回调与Break先后；模板缺省StanceValue作为混杂因素记录，不扩展第二项调查或实施路线图。

## 附录A：关键链路定位

编号与CSV相同。文件链接用于打开完整JSON，Pointer定位对象；截断片段仅帮助辨识。B行保留Character声明，D行保留每个动态表达式及解码字节，消费是事实而部分来源解释是推断。

| ID／机制 | 本地文件 | JSON Pointer |
|---|---|---|
| S01：配置记录 | [AvatarConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarConfig.json) | `/53` |
| S02：Skill02 入口及目标 | [Avatar_Sam_00_Config.json](../../../../../TurnBasedGameData/Config/ConfigCharacter/Avatar/Avatar_Sam_00_Config.json) | `/SkillList/1` |
| S03：MaxHP 扣血 | [Avatar_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Sam_00_Ability.json) | `/AbilityList/5/OnStart/1` |
| S04：最大能量比例输入 | [Avatar_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Sam_00_Ability.json) | `/AbilityList/5/OnStart/2` |
| S05：第一伤害 | [Avatar_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Sam_00_Ability.json) | `/AbilityList/5/OnStart/4` |
| S06：第二伤害 | [Avatar_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Sam_00_Ability.json) | `/AbilityList/5/OnStart/6` |
| S07：安装提前监听 | [Avatar_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Sam_00_Ability.json) | `/AbilityList/11/OnStart/8` |
| S08：战技使用后提前监听 | [Avatar_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Sam_00_Ability.json) | `/AbilityList/11/Modifiers/MAvatar_Sam_00_Skill02_DelayReduce/_CallbackList/0` |
| T01：按行动状态处理下一行动提前 | [GlobalTaskListTemplate.json](../../../../../TurnBasedGameData/Config/ConfigGlobalTaskListTemplate/GlobalTaskListTemplate.json) | `/TaskListTemplate/43` |
| T02：回合末应用延迟修改 | [GlobalModifier_Common_Specific.json](../../../../../TurnBasedGameData/Config/ConfigGlobalModifier/GlobalModifier_Common_Specific.json) | `/ModifierMap/MCommon_ModifyActionDelayOnTurnEnd` |
| S09：配置记录 | [AvatarSkillConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarSkillConfig.json) | `/2244` |
| S10：配置记录 | [AvatarSkillConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarSkillConfig.json) | `/2291` |
| S11：配置记录 | [AvatarSkillConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarSkillConfig.json) | `/2259` |
| S12：强化战技自身治疗 | [Avatar_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Sam_00_Ability.json) | `/AbilityList/7/OnStart/2` |
| S13：主目标植入火弱点 | [Avatar_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Sam_00_Ability.json) | `/AbilityList/7/OnStart/4` |
| S14：四次循环主副伤害 | [Avatar_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Sam_00_Ability.json) | `/AbilityList/7/OnStart/5` |
| S15：末次主目标伤害 | [Avatar_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Sam_00_Ability.json) | `/AbilityList/7/OnStart/8` |
| S16：末次邻接目标伤害 | [Avatar_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Sam_00_Ability.json) | `/AbilityList/7/OnStart/10` |
| S17：倍率变量重算 | [Avatar_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Sam_00_Ability.json) | `/AbilityList/11/Modifiers/MAvatar_Sam_00_PassiveSkill` |
| S18：超击破阈值与调用 | [Avatar_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Sam_00_Ability.json) | `/GlobalModifiers/MAvatar_Sam_00_PointB2_SuperBreakBuff` |
| S19：敌方累计器安装 | [Level_BattleCommonRule_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Level/Level_BattleCommonRule_Ability.json) | `/AbilityList/0/Modifiers/MStageAbility_BattleCommonRule_SuperBreak` |
| S20：削韧事件读 ParamValue2 并累加 | [Level_BattleCommonRule_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Level/Level_BattleCommonRule_Ability.json) | `/AbilityList/0/Modifiers/MStageAbility_BattleCommonRule_SuperBreak_SubOnEnemy` |
| S21：Break 状态创建效果 | [GlobalModifier_Common_Specific.json](../../../../../TurnBasedGameData/Config/ConfigGlobalModifier/GlobalModifier_Common_Specific.json) | `/ModifierMap/StanceBreakState` |
| T03：超击破模板及除数30 | [GlobalTaskListTemplate.json](../../../../../TurnBasedGameData/Config/ConfigGlobalTaskListTemplate/GlobalTaskListTemplate.json) | `/TaskListTemplate/44` |
| S22：弱点堆叠 | [Avatar_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Sam_00_Ability.json) | `/GlobalModifiers/MAvatar_Sam_00_Skill21_FireWeakType` |
| S23：非弱点强制削韧标记 | [Avatar_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Sam_00_Ability.json) | `/GlobalModifiers/MAvatar_Sam_00_ForceStanceDamage` |
| S24：RedMode 完整回调与技能映射 | [Avatar_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Sam_00_Ability.json) | `/GlobalModifiers/MAvatar_Sam_00_PassiveSkill_RedMode` |
| S25：终结技创建倒计时并提前 | [Avatar_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Sam_00_Ability.json) | `/AbilityList/10/OnStart` |
| S26：配置记录 | [BattleEventConfig.json](../../../../../TurnBasedGameData/ExcelOutput/BattleEventConfig.json) | `/47` |
| S27：倒计时事件配置 | [Avatar_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Sam_00_Ability.json) | `/AbilityList/12` |
| S28：倒计时事件退出请求 | [Avatar_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Sam_00_Ability.json) | `/AbilityList/13` |
| A01：配置记录 | [AvatarConfigEnhanced.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarConfigEnhanced.json) | `/8` |
| A02：强化战技语义差异 | [Avatar_Advanced_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Sam_00_Ability.json) | `/AbilityList/7` |
| A03：强化 RedMode、PointB1 时次 | [Avatar_Advanced_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Sam_00_Ability.json) | `/GlobalModifiers/MAvatar_Advanced_Sam_00_PassiveSkill_RedMode` |
| A04：新 PointB1 击破后延迟倒计时 | [Avatar_Advanced_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Sam_00_Ability.json) | `/GlobalModifiers/MAvatar_Advanced_Sam_00_PassiveSkill_RedMode/_CallbackList/6` |
| A05：新超击破阈值调用 | [Avatar_Advanced_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Sam_00_Ability.json) | `/GlobalModifiers/MAvatar_Advanced_Sam_00_PointB2_SuperBreakBuff` |
| A06：技能树参数 | [AvatarSkillTreeConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarSkillTreeConfig.json) | `/5183` |
| A07：技能树参数 | [AvatarSkillTreeConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarSkillTreeConfig.json) | `/5184` |
| A08：技能树参数 | [AvatarSkillTreeConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarSkillTreeConfig.json) | `/5185` |
| S29：技能树参数 | [AvatarSkillTreeConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarSkillTreeConfig.json) | `/2987` |
| S30：技能树参数 | [AvatarSkillTreeConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarSkillTreeConfig.json) | `/2988` |
| S31：技能树参数 | [AvatarSkillTreeConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarSkillTreeConfig.json) | `/2989` |
| A09：Rank01 仍引用基础 Modifier 名称 | [Avatar_Advanced_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Sam_00_Ability.json) | `/AbilityList/16/OnStart/0` |
| A10：强化普攻路径 | [Avatar_Advanced_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Sam_00_Ability.json) | `/AbilityList/3` |
| S32：基础强化普攻路径 | [Avatar_Sam_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Sam_00_Ability.json) | `/AbilityList/3` |
| H01：配置记录 | [AvatarConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarConfig.json) | `/68` |
| H02：治疗技能入口与团队目标 | [Avatar_Hyacine_00_Config.json](../../../../../TurnBasedGameData/Config/ConfigCharacter/Avatar/Avatar_Hyacine_00_Config.json) | `/SkillList/1` |
| H03：阶段调用与动画等待 | [Avatar_Hyacine_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Hyacine_00_Ability.json) | `/AbilityList/2` |
| H04：忆灵缺席条件、创建、传值 | [Avatar_Hyacine_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Hyacine_00_Ability.json) | `/AbilityList/3/OnStart/0` |
| H05：团队治疗排除自身忆灵 | [Avatar_Hyacine_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Hyacine_00_Ability.json) | `/AbilityList/3/OnStart/8` |
| H06：忆灵专用治疗 | [Avatar_Hyacine_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Hyacine_00_Ability.json) | `/AbilityList/3/OnStart/9` |
| H07：治疗技能能量任务 | [Avatar_Hyacine_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Hyacine_00_Ability.json) | `/AbilityList/3/OnStart/10` |
| H08：治疗技能完成通知 | [Avatar_Hyacine_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Hyacine_00_Ability.json) | `/AbilityList/3/OnStart/13` |
| H09：配置记录 | [AvatarServantConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarServantConfig.json) | `/3` |
| H10：忆灵技能入口 | [Servant_HyacineServant_00_Config.json](../../../../../TurnBasedGameData/Config/ConfigCharacter/Servant/Servant_HyacineServant_00_Config.json) | `/SkillList` |
| H11：CasterServant 查询 | [TargetAliasConfig.json](../../../../../TurnBasedGameData/Config/GlobalConfig/TargetAliasConfig.json) | `/AliasDict/CasterServant` |
| H12：AllTeamMember 映射 | [TargetAliasConfig.json](../../../../../TurnBasedGameData/Config/GlobalConfig/TargetAliasConfig.json) | `/AliasDict/AllTeamMember` |
| H13：GetServant 运算 | [TargetOperationConfig.json](../../../../../TurnBasedGameData/Config/GlobalConfig/TargetOperationConfig.json) | `/OperationDict/GetServant` |
| H14：SpeedOverride=0、禁止普通行动、保存恢复局部值 | [Servant_HyacineServant_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_HyacineServant_00_Ability.json) | `/GlobalModifiers/MServant_HyacineServant_00_Passive/_CallbackList/5` |
| H15：临终保存治疗累计 | [Servant_HyacineServant_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_HyacineServant_00_Ability.json) | `/GlobalModifiers/MServant_HyacineServant_00_Passive/_CallbackList/6` |
| H16：首次与再次召唤资源 | [Servant_HyacineServant_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_HyacineServant_00_Ability.json) | `/AbilityList/1` |
| H17：离场后提前召唤者 | [Servant_HyacineServant_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_HyacineServant_00_Ability.json) | `/AbilityList/2` |
| H18：失血标记 | [Servant_HyacineServant_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_HyacineServant_00_Ability.json) | `/GlobalModifiers/MServant_HyacineServant_00_Passive/_CallbackList/7` |
| H19：回合边界结算失血治疗 | [Servant_HyacineServant_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_HyacineServant_00_Ability.json) | `/GlobalModifiers/MServant_HyacineServant_00_Passive/_CallbackList/0` |
| H20：行动结算命名回调 | [Servant_HyacineServant_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_HyacineServant_00_Ability.json) | `/GlobalModifiers/MServant_HyacineServant_00_Passive/_CallbackList/9` |
| H21：终结技治疗及雨后初晴 | [Avatar_Hyacine_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Hyacine_00_Ability.json) | `/AbilityList/6` |
| H22：After Rain 持续期、HP Halo、插入行动 | [Avatar_Hyacine_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Hyacine_00_Ability.json) | `/GlobalModifiers/MServant_HyacineServant_00_MaxHpHalo` |
| H23：忆灵行动后混淆任务 | [Servant_HyacineServant_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_HyacineServant_00_Ability.json) | `/GlobalModifiers/MServant_HyacineServant_00_Passive/_CallbackList/8` |
| H24：治疗数据事件与累计 | [Avatar_Hyacine_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Hyacine_00_Ability.json) | `/AbilityList/7/Modifiers/MAvatar_Hyacine_00_Passive` |
| H25：低血量治疗倍率事件修改 | [Avatar_Hyacine_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Hyacine_00_Ability.json) | `/GlobalModifiers/MAvatar_Hyacine_PointB1_Effect` |
| H26：配置记录 | [AvatarSkillConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarSkillConfig.json) | `/4438` |
| H27：配置记录 | [AvatarServantSkillConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarServantSkillConfig.json) | `/144` |
| H28：ServantSkillLink 全表（无11409记录） | [AvatarServantSkillLink.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarServantSkillLink.json) | `` |
| P01：配置记录 | [AvatarConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarConfig.json) | `/67` |
| P02：技能身份及入口 | [Avatar_Phainon_00_Config.json](../../../../../TurnBasedGameData/Config/ConfigCharacter/Avatar/Avatar_Phainon_00_Config.json) | `/SkillList` |
| P03：Ultra 回调、映射、重定向 | [Avatar_Phainon_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json) | `/GlobalModifiers/MAvatar_Phainon_00_Ultra` |
| P04：创建多个倒计时 | [Avatar_Phainon_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json) | `/AbilityList/18/OnStart/4` |
| P05：配置记录 | [BattleEventConfig.json](../../../../../TurnBasedGameData/ExcelOutput/BattleEventConfig.json) | `/50` |
| P06：BE 索引、初始归一化延迟、锁定 | [Avatar_Phainon_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json) | `/AbilityList/19` |
| P07：BE 到期生成普通/最终插入行为 | [Avatar_Phainon_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json) | `/AbilityList/19/Modifiers/MAvatar_Phainon_00_Skill03_BattleEvent_Passive` |
| P08：基础速度读取及更新 | [Avatar_Phainon_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json) | `/AbilityList/24` |
| P09：基础/Rank01速度比例 | [Avatar_Phainon_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json) | `/AbilityList/25` |
| P10：原队伍排序标记及恢复 | [Avatar_Phainon_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json) | `/GlobalModifiers/MAvatar_Phainon_00_Ultra_ActionBarManager` |
| P11：队友离场 | [Avatar_Phainon_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json) | `/GlobalModifiers/MAvatar_Phainon_00_Ultra_TeamStealth` |
| P12：离场状态组 | [GameCoreConstValue.json](../../../../../TurnBasedGameData/Config/GlobalConfig/GameCoreConstValue.json) | `/DepartedConfigGroups/MuteEntityAction` |
| P13：所有敌人 SetActionDelay=0 与 Guard/Mark | [Avatar_Phainon_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json) | `/AbilityList/8` |
| P14：Guard 事件及反击条件 | [Avatar_Phainon_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json) | `/AbilityList/8/Modifiers/MAvatar_Phainon_00_Guard` |
| P15：反击伤害与清除 | [Avatar_Phainon_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json) | `/AbilityList/10` |
| P16：跨波/重试插入检查 | [Avatar_Phainon_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json) | `/GlobalModifiers/M_Phainon_00_Skill21_InsertCheck` |
| P17：四层分支入口 | [Avatar_Phainon_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json) | `/AbilityList/11` |
| P18：Scourge 普通分支消耗与弹射 | [Avatar_Phainon_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json) | `/AbilityList/13` |
| P19：四层版本追加群攻 | [Avatar_Phainon_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json) | `/AbilityList/15` |
| T04：随机单目标弹射模板 | [GlobalTaskListTemplate.json](../../../../../TurnBasedGameData/Config/ConfigGlobalTaskListTemplate/GlobalTaskListTemplate.json) | `/TaskListTemplate/29` |
| P20：自动最终攻击选目标 | [Avatar_Phainon_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json) | `/AbilityList/21` |
| P21：最终伤害、事件清理、变身退出 | [Avatar_Phainon_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json) | `/AbilityList/23` |
| P22：退出区域模板 | [Avatar_Phainon_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json) | `/GlobalTemplates/2` |
| P23：专用BE筛选 | [Avatar_Phainon_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Phainon_00_Ability.json) | `/GlobalTargetAlias` |
| P24：配置记录 | [AvatarSkillConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarSkillConfig.json) | `/4221` |
| P25：配置记录 | [AvatarSkillConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarSkillConfig.json) | `/4263` |
| P26：配置记录 | [AvatarSkillConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarSkillConfig.json) | `/4500` |
| P27：配置记录 | [AvatarSkillConfig.json](../../../../../TurnBasedGameData/ExcelOutput/AvatarSkillConfig.json) | `/4349` |
| T05：独立角色使用相同行动提前模板 | [Avatar_Bronya_00_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Bronya_00_Ability.json) | `/AbilityList/1/OnStart/7` |
| H29：混淆持续期任务显式阶段 | [Activity_FateRin_Stage_Ability.json](../../../../../TurnBasedGameData/Config/ConfigAbility/Activity/Activity_FateRin_Stage_Ability.json) | `/AbilityList/7/Modifiers/Modifier_FateRin_BigTurn_LightTeamModifierPhase/_CallbackList/1/CallbackConfig/0` |

## 附录B：22个问题独立回答

| 问题 | 回答 |
|---|---|
| 1. SB怎样连接每击削韧？ | **事实：**目标侧OnBeforeBeingStanceDamage读ParamValue2累加，Sam OnAfterAttack调用模板；**未知：**缺省StanceValue和生产值契约；S18/S20/T03。 |
| 2. 击破当段计入吗？ | **未知：**Break安装先后及事件截断未定义，包含／不包含／部分包含本地均不能排除；S20/S21。 |
| 3. 植入和强制削韧？ | **事实：**AddModifier→StackWeakness Attach；基础PointB1围绕伤害加force标记和.55属性。Advanced扩邻接植入并去对应force；S13/S22/S23/A02。 |
| 4. 变身怎样重映？ | **事实：**RedMode OnStack ControlSkill01/02→11/21，OnDestroy映回；S24。 |
| 5. Advanced变了什么？ | **事实：**有Enhanced入口、范围／force／PointB1倒计时延后／SB阈值系数／绑定常量／锁白名单变化；选型与基础名称残留解析未知；A01–A09。 |
| 6. Skill02提前在哪？ | **事实：**Passive安装DelayReduce→OnAfterSkillUse→ReduceNextActionDelay，Skill02[3]=.25；S07/S08/T01/T02。 |
| 7. 纯治疗能端到端追吗？ | **部分：**入口、创建、两HealHP、资源、Finish均可定位；公式和执行时序不足以证明精确结果；H02–H08。 |
| 8. HealHP输入契约？ | **事实：**目标、FormulaType、HealPercentage、ModifyValue及执行实体／显式属性读；**推断：**默认healer为执行者，完整加成／过量／归属未知；H05/H06/H19/H25。 |
| 9. Ica怎样创建／寻址？ | **事实：**CreateServant11409→独立Character／技能，CasterServant按GetSummoner匹配，GetServant筛召唤物；初始化／替换未知；H04/H09–H13。 |
| 10. 事件治疗怎样运行？ | **事实：**负HP变化加队友标记，边界回调扣IcaHP，读召唤者HP构造治疗并清标记，Halo再团队治疗；去重／重入未知；H18–H20。 |
| 11. 0SPD怎样行动？ | **事实：**0速度／禁普通行动与TurnInsertAction并存；**推断：**插入通道独立，准入／取消仍属运行时；H14/H22。 |
| 12. 真是多个BE吗？ | **事实：**循环8次CreateBattleEvent11408、索引递增；P04/P05。 |
| 13. 数量／速度／顺序？ | **事实：**Count=8，BaseSpeed×比例；**假设：**i/max(1,N-1)；末索引FinalHint。实际单位／同值排序未知；P04/P06/P08/P09。 |
| 14. 如何生成特殊回合？ | **事实：**普通BE请求TurnInsertAction，末BE请求Skill31能力；标准7强化行动请求＋1自动终结，不等于8个可选回合；P07。 |
| 15. SetActionDelay0与调度？ | **事实：**设置延迟而非调用技能；**未知：**准入、当前边界、同值、不能行动处理；P13。 |
| 16. 反击如何插入？ | **事实：**Guard记层／Mark、HitBackCheck无剩余Mark时请求Insert；BE边界及跨波重试也可触发；死亡／多次行动／去重未知；P14/P16。 |
| 17. 资源弹射怎样表示？ | **事实：**Count min候选、混淆负Count处理，4×Count循环Bounce，四层追加群攻，Rank02条件追加行动；资源／RNG未知；P17–P19/T04。 |
| 18. 自动终结怎样触发？ | **事实：**FinalHint BE→TurnInsertAbility Skill31_SelectTarget→后续Phase；另有临死／BE空结束检查；P07/P20/P21。 |
| 19. 原AV怎样保留恢复？ | **事实：**排序Count、Departed和退出清理；**未知：**具体旧ActionDelay冻结／快照／恢复；P10–P12。 |
| 20. 新观察哪些通用？ | **推断：**事件累计、目标集、Halo、召唤／BE、插入、控制映射、延迟锁／重定向、治疗／HP变化为共享层，角色组合参数条件；§6。 |
| 21. 哪些隐式Skill-runtime？ | **推断：**入口目标、BPNeed流程、SPBase等与任务连接、行动成本／完成派发；Stance注入未知。Sam25%已经找到显式链；§7。 |
| 22. 本地不能闭合哪些？ | **未知：**事件生产顺序、完整公式／归属、默认／作用域、队列、集合／RNG、离场AV、召唤死亡同步、混淆实现；全解操作码也不能解决；§8。 |

## 附录C：复算、引用与文件完整性

标准库复算口径：按§2五路径加载，递归字典计`$type`并set去重；含PostfixExpr计对象；`base64.b64decode(OpCodes,validate=True)`，按前报告候选token结构检查数组索引、调用立即数和栈深度。CSV是UTF-8 BOM标准csv读写，换行／引号转义不改变Pointer。

CSV共 **783行**：关键链路103行、Character参数声明187行、动态表达式消费493行，主定位涉及26个文件。另2个固定表达式纳入结构统计。D行不是493项机制；B行不表示所有声明在基线激活。

CSV主定位、显式参数索引与附录链接逐一核查，正文编号核对CSV。未知不补0。A09、Stance_*、模板缺省、首次召唤变量、事件标记生产者、混淆指令、具体AV等引用／实现缺口均明确保留。JSON／结构失败0不等于语义未知0。

核查共执行1,513次主定位／显式参数Pointer解析、113个本地文件链接检查；26个被索引数据文件逐一与固定提交内容比较一致（允许Git检出文本的CRLF转换）。数据仓库状态为空，HEAD仍为固定提交。以上检查保证引用和文件完整性，不是运行时语义测试。

开始时模拟器仓库已有未跟踪人工报告。以下为原6份文件SHA-256，交付前复算一致。数据HEAD／状态未变；相对初始状态仅新增本报告和CSV，无依赖、生产脚本或模拟器实现。

| 原文件 | SHA-256 |
|---|---|
| [avatar-sam-observations.md](avatar-sam-observations.md) | `52d5bd250b406a719d6504f41a4fa2be14dd5664f17dc76e6618fa90d2eca56c` |
| [combat-ability-reconnaissance.md](combat-ability-reconnaissance.md) | `dd7fa9a7c6a1fb2bedeeca8abb1d7e75c4d825b5b20b48d10b01b3267f22c593` |
| [combat-primitive-inventory.csv](combat-primitive-inventory.csv) | `7e04de5c182feddc057a296378a035d6729a4f293b55c1a0e9b8258ff876d0f1` |
| [dynamic-hash-resolution.csv](dynamic-hash-resolution.csv) | `bd76fc7e1bd25fdceb18767ab20ae5b2590deb482ea8dfbafd5d1e8b4ab4d8f6` |
| [postfix-expression-dynamic-input-contract.md](postfix-expression-dynamic-input-contract.md) | `1bac5259a4149a069eae26bca93cb1be423069c4fc46e8a2fa23b8de771a2064` |
| [postfix-opcode-samples.csv](postfix-opcode-samples.csv) | `b6fd9018ebb1a61dabd1f1af15a2db37945dc9b8b8eb5d3d3671f4c8834978b4` |
