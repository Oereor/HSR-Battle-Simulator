# 模拟器架构

Headless 库拥有战斗定义和运行时契约。应用将玩家队伍、关卡、开场和种子传入装配入口。运行时在每个会话独立维护状态、行动顺序和合法输入。[公开入口与类型](../src/index.ts) · [本地运行](development.md)

## 依赖与模块职责

| 范围 | 职责 |
| --- | --- |
| `src/stat`、`src/damage` | 属性贡献及转换、一次伤害与击破的计算。CLI 与网页计算器使用同一计算函数。 |
| 战斗核心 | `BattleState` 提交实体、Modifier、属性、阵型与时间轴变化。`BattleRuntime` 管理执行栈、请求、合法输入与结算，输出事实、行动投影和检查点。 |
| Profile | 用共享的行为契约描述角色、敌人、装备或关卡环境能力。工厂接收该次实例的有效参数，用只读视图和既有请求、效果表达机制。 |
| 玩家解析与场景装配 | 解析规范配置，选择角色、技能、装备与敌方行为，绑定队伍、波次和环境，生成 `BattleDefinition`。 |
| 应用和兼容适配器 | 创建、运行、观测或重放会话。通用装配与版本化历史预设分别拥有入口。 |
| 工具、测试与证据 | 生成和验证版本化产物，并回归当前的工程与机制契约。私人输入与历史研究由独立流程保管。 |

战斗核心读取行为契约与运行时数据。Profile 无需访问应用、研究样本或具体玩家配装。公开 Headless 入口独立于 Web 和图像目录。[运行时](design/battle-runtime.md) · [Profile 开发](profile-development.md) · [静态依赖检查](development.md#验收命令)

## 玩家配置与装备组合

`importLocal` 从已解码的本地 Enka JSON 提取队伍养成字段，分别报告每条记录的状态。`NormalizedCharacterBuild` 保存形态、等级、晋阶、星魂、行迹、光锥和遗器原始输入。`resolveCharacter` 按版本化数据重算有效技能等级与属性。`instantiateCharacter` 为指定槽位生成成员定义和 Profile，队伍装配检验成员、配置键与槽位的唯一性。

光锥和套装效果由独立注册表按资格、叠影、件数及实际穿戴组合。属性来源随效果和实例记录，动态效果只在作用条件满足时进入计算。调用方通过 Result 和诊断区分输入非法、机制未支持和部分支持。查看有效参数与获得完整的战斗支持是两个不同的检查结果。[玩家输入类型](../src/battle/build-contract.ts) · [组合实现](../src/battle/composition.ts) · [角色装配边界](roadmap/general-solver-transition/phase-one.md)

## 敌方、出现实例和关卡

敌方静态目录提供模板、变体、技能参数及其来源。Stage 的敌方出现实例（Enemy Occurrence）描述当场的波次、站位、数值上下文、召唤因果和实体关联。敌方注册表用工厂绑定当局唯一的实体和 Profile。共享 HP、行动跟随和随主清理各自保有独立关系，生命周期由 Runtime 调度。

Stage Catalog 通过 StageID 或模式、赛期、层与节点的完整键定位关卡。Stage 组合波次、阵型容量、活动默认值和环境效果。玩家队伍从另一份输入独立提供。环境与队伍需要共享宿主时，装配层合并能力，例如同一场地中的阿哈参演和环境效果。缺失必需机制的关卡报告对应诊断，研究预设可以在已支持范围内设置停止位置。[Stage Catalog](../src/battle/stage-catalog.ts) · [敌方实例化](../src/battle/enemy-registry.ts) · [组合设计](roadmap/general-solver-transition/design/enemy-stage-composition.md)

## 会话与 Replay

`assemble` 接收 1–4 名规范化队员的槽位、Stage、开场、均衡和种子，以及可选执行预算。装配阶段检查支持度、生成定义并创建独立的 Runtime。调用方通过 `step` 或 `advance` 取得快照，通过当前窗口提交选择或预约终结技。检查点和行动摘要可用于只读检查。

Schema 3 Replay 记录规则版本、种子、输入位置、操作和终点等身份信息。现代验收预设由 [验收适配器](../src/battle/acceptance/presets.ts) 投影为规范输入，调用通用装配。已存的预设 Replay 由 [旧版适配器](../src/battle/acceptance/legacy-scene.ts) 的 `definitionForReplay` 选择兼容定义，交给 `BattleRuntime.replay` 对照有效输入指纹和规则严格重建。历史研究停止位置保存在预设内。遇到版本差异，保留原件并使用对应规则版本验证。

[Schema 4](../src/battle/portable-replay.ts) 内嵌规范参战配置、站位、开场、Stage occurrence、seed、算法与数据身份、执行预算和有效输入指纹。精确有序输入按位置执行，随机候选、概率、选择和 roll 从 seed 重算并逐项比较，最后核对结束位置、节点结果和版本化状态摘要。它提供同步及可取消的异步重建。所有校验在候选会话完成，成功后才替换当前会话。Schema 3 继续走已有版本化适配器，原件保持原版本。

Web 由 [主入口](../src/app/main.ts) 装载。通用配置控制器以 IndexedDB 保存版本化规范角色库及草稿，原始文件不保存。随机本地成员键与站位分离，Runtime 保留已有实体标识，会话显式记录两者映射。历史预设可快速填入，独立研究入口保留旧规则交换能力。

[PlaybackProjection](../src/battle/playback.ts) 按实际检查点生成顺序增量收取 Trace 区间。队列保存摘要和检查点引用，完整状态按需读取，父子行动使用互不重叠的伤害区间。[BattleController](../src/app/controller.svelte.ts) 分开管理实时位置、收取位置、观察游标与逐命中子游标。Timeline、战场、资源、操作和 Inspector 读取同一观察状态，历史、播放及只读 Replay 同时在 UI 和控制器禁止战斗输入。输入没有新增观察节点时仍保留有序日志。

攻击元数据在构造及结算处记录，保留实际属性、范围、主目标与重复弹射的事实。合法目标预览与实际结算标记独立。节点总伤害按来源队伍分列，使用已有计入统计口径。理论伤害、计入伤害与 HP 损失保留各自含义，禁止从快照 HP 差推算伤害。逐命中浏览沿用节点边界状态，无中间快照的事实不生成虚拟状态。

技能施放使用自身类别与行动上下文。攻击开始时按实际施放及当前状态解析附加分类，攻击结束和伤害事实保留原类别及独立附加资格。命中乘区以分类成员资格匹配，每条来源在同次命中只应用一次。伤害结算还可单独指定欢愉伤害的属性读取者，事件、目标和伤害归属继续使用实际攻击者。

未来 Solver 可复用规范配置、合法有序输入和严格 Replay。本阶段没有引入搜索。

## 关卡计时与效果组合

关卡提供独立的阵容、轮次长度、切波行动值策略、目标、AV 期限和效果配置。轮次定时点用精确分数与自然行动并排调度。混沌回忆使用默认切波重置，异相仲裁持续计时并保留存续单位行动量。同刻可执行的自然行动先结算，随后倒计时产生轮次变化或节点失败。

固定特性、所选裁决象限、轮次增益和混沌回忆紊流由同一个关卡效果组合器装配。动态效果复用运行时的回调、Modifier 与字段资源。候选象限来自关卡数据，选择进入规范战斗输入、检查点和回放身份。历史关卡仍使用原规则身份。 [关卡效果组合](../src/battle/profiles/stage-effects.ts) · [异相仲裁数据](investigations/phase-six-three-arbitration.md)

## 节点结果

| 状态 | 含义 |
| --- | --- |
| `pending` | 节点继续推进或等待合法输入 |
| `won` | 当前节点全部波次敌人消灭，阶段及清波义务结算完成 |
| `lost` | 完成清波前参战队伍全员阵亡，或达到关卡 AV 期限且未达成胜利条件 |
| `stopped` | 研究停止、达到用户 AV 预算或引擎 tick 预算，以及由调用方报告的取消或外部中止 |
| `unsupported` | 缺失确定目标或可靠执行所需的机制 |

普通 MoC 与 Tierce 共用胜利条件。轮次索引与累计 AV 作为统计。调用方停止推进后可以用 `nodeResult('cancelled')` 或 `nodeResult('external')` 报告中止。这个调用读取结果，不会修改战斗状态或覆写已结算的终点。机制裁定和实机证据见[机制索引](mechanics.md)。

## 数据版本

生成器读取锁定的 TurnBasedGameData 与 HSR-Database 产物。玩家清单记录补丁版本及技能、属性等派生表来源，关卡清单记录上游提交、DB 提交、已生成数据的摘要和 Occurrence 的来源。敌方继承采用 DB 已验证的上下文，召唤技能的额外倍率独立应用。常规运行读取已提交产物。维护者根据锁定来源完整再生，并对照版本、输入指纹及测试差分。[数据维护](development.md#数据再生) · [版本基线](roadmap/general-solver-transition/baseline.md)

## 单次伤害计算

`calculateDamage` 接收 `DamageRequest`，返回各伤害分量、乘区及最终理论伤害。CLI 读写 JSON，网页负责表单转换和实测对比。百分比在 Headless 输入中使用小数。其它边界、计算顺序及各类伤害公式见[伤害计算规格](design/damage-calculation.md)，实测录入见[游戏内验证](game-verification.md)。
