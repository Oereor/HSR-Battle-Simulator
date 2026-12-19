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

Web 由 [主入口](../src/app/main.ts) 装载。开战配置从预设注册表取得，当前会话由 [BattleController](../src/app/controller.svelte.ts) 操作同一运行时。检查区从行动投影和检查点读取历史，独立操作区依据实时输入窗口工作。导入 Replay 先在新实例中验证，通过后替换现有会话。未来 Solver 通过 Headless 的合法输入和节点结果接入；通用网页会话和新版 Replay 由后续阶段处理。

### 节点结果

| 状态 | 含义 |
| --- | --- |
| `pending` | 节点继续推进或等待合法输入 |
| `won` | 当前节点全部波次敌人消灭，阶段及清波义务结算完成 |
| `lost` | 完成清波前参战队伍全员阵亡 |
| `stopped` | 研究停止、达到用户 AV 预算或引擎 tick 预算，以及由调用方报告的取消或外部中止 |
| `unsupported` | 缺失确定目标或可靠执行所需的机制 |

普通 MoC 与 Tierce 共用胜利条件。轮次索引与累计 AV 作为统计。调用方停止推进后可以用 `nodeResult('cancelled')` 或 `nodeResult('external')` 报告中止。这个调用读取结果，不会修改战斗状态或覆写已结算的终点。机制裁定和实机证据见[机制索引](mechanics.md)。

## 数据版本

生成器读取锁定的 TurnBasedGameData 与 HSR-Database 产物。玩家清单记录补丁版本及技能、属性等派生表来源，关卡清单记录上游提交、DB 提交、已生成数据的摘要和 Occurrence 的来源。敌方继承采用 DB 已验证的上下文，召唤技能的额外倍率独立应用。常规运行读取已提交产物。维护者根据锁定来源完整再生，并对照版本、输入指纹及测试差分。[数据维护](development.md#数据再生) · [版本基线](roadmap/general-solver-transition/baseline.md)

## 单次伤害计算

`calculateDamage` 接收 `DamageRequest`，返回各伤害分量、乘区及最终理论伤害。CLI 读写 JSON，网页负责表单转换和实测对比。百分比在 Headless 输入中使用小数。其它边界、计算顺序及各类伤害公式见[伤害计算规格](design/damage-calculation.md)，实测录入见[游戏内验证](game-verification.md)。
