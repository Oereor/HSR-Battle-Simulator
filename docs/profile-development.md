# Profile 开发指南

Profile 描述可复用的单位行为和装备效果。实际角色养成来自 `NormalizedCharacterBuild`，敌人数值与站位来自 Stage 的敌方出现实例（Enemy Occurrence）。新增内容时，先确定这一能力由单位、装备、环境或调度器中的哪一层拥有。[架构与数据流](architecture.md)

## 新增完整实体

使用 [DSL v2 正式规格](investigations/battle-dsl/phase-7.3/SPEC.md) 和 [Phase 7.4 迁移矩阵](investigations/battle-dsl/phase-7.4/MIGRATION-MATRIX.md)。[风堇](../src/battle/profiles/rules/hyacine.json) 展示常驻、秘技、技能、关联实体、延迟请求和实时属性。[装备](../src/battle/profiles/rules/memory-equipment.json) 通过独立 Behavior 接入。敌方继续使用现有接口。

1. 在锁定数据版本下查明完整技能、变体、行迹、星魂、召唤与跨实体契约。参数取自装配结果，避免写入队伍、场景或固定轴。
2. 声明 constants、templates、entries。通过 compileRules 校验并预编译。角色注册使用 createRuleCharacter，开场相位、优先级及分支放在 character 指向的入口。装备按目录键装配，并将 bind 返回值附到 inputKey。
3. 在判定点读取视图。明确区分请求预约时捕获的值与执行时重验的资格。技能身份用 ID，状态用来源、持有者和实例 ID，禁止依赖翻译名。
4. 使用合成模块验证新原语。运行实体分支、交叉装配、严格 Replay 与 Solver 回溯。变更公共语义时更新规则身份与差异记录。正式装配不得回调旧实体专用代码。


### 共用模板与开场装配

多个注册 ID 共用机制时，用同一份编译结果调用 `createRuleCharacter(rules, avatarId)`。在 character 入口接收该参数，返回对应 avatarId 和 form。角色及关联实体共用当前养成、关联模板和均衡等级绑定的 inputKey。分别验证每个注册项，覆盖缺失关联数据和错误元数据。[合成装配示例](../tests/unit/dsl-v2-extensions.test.ts)

常规秘技使用 technique 入口，第三个参数接收开场选择的目标。常规主动攻击使用 attack 入口。需要跨相位安排时使用 entryParts，未接管的选择返回无值，让通用装配继续处理。返回空列表表示该选择已经处理。需要观测能量溢出的角色在元数据声明 `trackEnergyOverflow: true`。

### 调度与资源

使用 [领域记录表](investigations/battle-dsl/phase-7.4/RECORDS.md) 检查必填字段。追击预约时记录来源和取消补偿，执行时重新检查目标。连续选择用 choose 提交合法候选，玩家选项与随机决策分别测试。局部递归规则用具名 let 直接绑定 @rule，并声明终止条件。复合行动中读取实时累计伤害使用 @currentDamage。

使用 quotePayment 预检替代资源，支付时重读视图。群体回能按 teamEnergyTargets 选取独立能量条，单个受益者用 resolveEnergyOwner 核对归属。事件型不可叠加效果先按资格过滤，再使用 aggregateContributions 的同序标记决定哪些来源提交。不要在运行时重复计入已由养成解析贡献的装备属性。

## 配置研究

从目录或运行时注册表确认单位、形态、技能触发键和 ID，再在 `TurnBasedGameData` 锁定提交内追踪实际引用。每条机制证据记录提交、路径和 JSON Pointer 或行号。静态数值、动态参数与触发条件各自注明来源。

| 上游入口 | 核对内容 |
| --- | --- |
| `ExcelOutput` | 实体与技能 ID、等级、参数、行迹和星魂入口、装备叠影与关卡引用 |
| `ConfigCharacter` | 实体模板、控制技能映射、Ability 与 AI 绑定、动态值读写、行为标志 |
| `ConfigAbility` | 技能阶段、Modifier、回调、Predicate、动态表达式与结算先后 |
| `ConfigAI` | 自动选技、合法候选、标记、评分组与优先级 |
| `ConfigGlobalModifier`、`ConfigGlobalTaskListTemplate` | 全局状态、任务模板及调用方传入的变量与目标 |
| `ConfigSummonUnit` 及实际引用的其他配置 | 生成模板、召唤归属、属性继承、生成及离场条件 |

按引用追完适用的配置。文档注明哪条引用触发了进一步调查，以及哪些分支能在当前支持的养成、敌方出现实例和关卡中进入。

### 自动选技与选敌

从实体模板的 AI 引用定位具体 TriggerKey。分别追踪候选过滤、预检查、全局组和技能专属组。对每个生效因子记录 Source、Mapper、区间边界、`CombineOperator`、`PostProcess` 和上层优先级，并核对标志的施加与撤销。按实际技能版本隔离评分组，增强技能的同名规则也需要复核引用。

分别测试标记存在、标记失效、相邻数量不同、同分、敌方优先级状态，以及条件式随机。保留稳定复现所需的候选顺序与抽样时点证据。原生同分或随机条件仍缺证时，记录模拟采用的规则、影响、实机最小对照及预期读数。Runtime 负责自动决策并记录实际目标，求解器只枚举合法玩家输入。

### 归属、生命周期与结算

逐项记下实际施法者、攻击者、出伤实体、状态来源、持有者、受益者和判定目标。召唤、换波、首领转阶段、治疗越过阈值、死亡及离场分别对照。检查同一效果多来源并存、装备与召唤物关系，以及替换养成时旧状态清理。

把自然回合、技能施放、攻击段、攻击结束和额外请求分开追踪。对每个分支写出触发、预约、入队、开始、伤害及削韧、攻击后回调和动作完成的相对顺序。界面按钮和动画可用来找到观察点。用攻击后治疗、计数或追踪事件验证实际边界。

## Character Profile

在角色定义表按 Avatar ID 和形态注册，使用 `CharacterDefinition` 定义技能、合法开场、常驻效果及依赖的实体。技能工厂读取已解析的有效技能等级和参数。原始技能等级和星魂增级由解析器合成一次，Profile 的成长或分支逻辑读取这个结果。[角色定义表](../src/battle/profiles/character-definitions.ts) · [养成契约](../src/battle/build-contract.ts)

用实际激活状态门控星魂、额外星魂及行迹。将注册表的支持上限与实际能力保持一致，对合法但未实现的组合给出范围说明。以同一 Profile 搭配裸装和不同装备，覆盖关闭及启用行迹、资源不足、目标变化和等级变动。[行迹门控审计](roadmap/general-solver-transition/audits/profile-gates.md) · [角色装配](../src/battle/profiles/player-catalog.ts)

忆灵和其他召唤物采用独立实体身份。区分召唤因果、主人、资源归属、阵型占位和随主清理，按证据分别配置。用召唤、回复、击杀、强制离场或主人阵亡的合法次序核对生命周期。需要继承主人属性时，明确使用哪个属性视图、读取时机以及可更新条件。[忆灵机制研究](investigations/memosprite-mechanics/README.md)

## Equipment Profile

光锥和遗器套装通过装备注册与实例化层启用。以光锥 ID 或套装 ID、件数为键，将资格、叠影等级或套装门槛解析到效果工厂。区分属性解析已计入的静态贡献，以及监听器或技能行为产生的动态效果。重复应用会使同一贡献计算两次。[装备组合](../src/battle/profiles/equipment.ts) · [属性解析](../src/battle/profiles/resolve-properties.ts) · [装备支持清单](roadmap/general-solver-transition/audits/equipment-support.tsv)

测试错命途、换装、套装件数不足和不同叠影。按来源及实例登记贡献，避免效果被错误合并。对同类不可叠加数值，在单条属性贡献或伤害字段上声明 aggregation 的 group 与 max。来源独立计时，强者失效后允许弱者接管。同组可叠加时用 sum，未分组项保留原公式。只有真正的状态互斥才使用 stacking.policy 的 replace。禁止按叠影、站位或先后顺序选择贡献。[DSL 示例](investigations/battle-dsl/phase-7.3/SPEC.md#数值聚合与护盾) · [机制审计](investigations/battle-dsl/phase-7.3.1/AUDIT.md)

同机制护盾应复用稳定实例 ID，并按需要声明 shieldStackCap。查询实际保护量使用 effectiveShield(modifiers, holder)。判断获得护盾时使用 isShieldGrant，过滤扣盾与计时更新。为多来源组合加入反向施加、独立到期、同值、重复命中和实际伤害断言。[护盾规格](investigations/battle-dsl/phase-7.3.1/SHIELDS.md)

## Enemy Profile

在敌方注册表用敌人 ID 绑定行为工厂。按上游配置逐步实现行动选择、技能步骤、状态、阈值、阶段与回调入口。复查目标规则、行动预约和可执行边界。以两个出现实例挂同一个行为定义，验证换位或改变等级后，实际技能与生命周期仍正确。[敌方注册](../src/battle/enemy-registry.ts) · [敌方支持清单](roadmap/general-solver-transition/audits/enemy-support.tsv)

数值继承使用锁定 HSR-Database 的派生结果。Occurrence 提供等级、关卡修正、站位和召唤来源。普通属性继承与召唤技能额外倍率分别应用，明确证据来自哪个配置或派生表。共享 HP、行动跟随、召唤来源和随主清理是不同关系，分别绑定。首领耗尽当前阶段时先进入 Limbo，按机制处理强制离场及阶段恢复，末阶段实际死亡才参与清波。[出现实例与关卡绑定](roadmap/general-solver-transition/design/enemy-stage-composition.md)

## Stage Profile

通过版本锁定的生成数据和 Stage Catalog 描述模式、赛期、层、节点、环境事件、初始与后续波次。用波次和站位引用 Occurrence，明确敌方阵型容量、特殊关系、活动默认值及可配置项。复用既有敌方工厂，核对环境消费参数的来源。主队由应用单独传给 `assemble`。[关卡目录](../src/battle/stage-catalog.ts) · [关卡组合](../src/battle/stage-battle.ts)

用两个队伍组合同一 Stage，再让同一队伍更换 Stage。单测验证缺失引用、非法站位、活动选项、必要机制缺口及部分支持。全波消灭的节点目标与历史研究截断各有独立的断言。需要同时参演和处理场地效果时，验证共享宿主只注册一次。[关卡组装测试](../tests/integration/stage-assembly.test.ts)

## 验证与接入

1. 先确认单位与技能 ID，查全引用链、静态数值及动态来源。区分配置明确、实机观测、派生解释和未知条件。
2. 核对事件时序、跨实体归属、状态生命周期、操作合法性和 AI 行为。已有历史录像和测试可用于定位，但应依据当前证据复核其结论。
3. 判断共享 Runtime 的现有能力能否表达该机制。使用只读视图、既有请求和效果，将有效参数留在解析与工厂层。对已声明未支持且影响结果的路径返回诊断。
4. 实现后用最小场景覆盖标志开关、边界、失效与相对顺序。在审计记录中分清已确认、已修复、暂缓、待取证和不支持。剩余问题应配可区分解释的实机方案。[机制状态](mechanics.md)

| 步骤 | 交付证据 |
| --- | --- |
| 上游配置研究 | 锁定版本、配置坐标、触发链、已确认行为和待验证项 |
| 通用实现 | 行为、输入、所属层和未支持范围可定位，使用实际实例参数 |
| 单元和组合测试 | 正例、门控关闭、边界和最小反例，关键回调验证相对顺序与资源变化 |
| 真实玩家配置实例化 | 由维护者在本地导入 Enka 样本，记录支持诊断、派生等级及属性差分。提交测试使用脱敏夹具 |
| 实机人工验收 | 记录配置、规则版本、可执行输入、实际结算及最小分歧位置。保存原始观察 |
| 必要机制修正 | 给已确认的缺陷补最短回归。记录旧结论的适用版本或被取代的依据 |

选择能改变验证结论的实例和反例。实机路径与同版确定性回归各自保留。维护命令及基本数据更新流程见[开发与验证](development.md)。
