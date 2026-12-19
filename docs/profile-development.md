# Profile 开发指南

Profile 描述可复用的单位行为和装备效果。实际角色养成来自 `NormalizedCharacterBuild`，敌人数值与站位来自 Stage 的敌方出现实例（Enemy Occurrence）。新增内容时，先确定这一能力由单位、装备、环境或调度器中的哪一层拥有。[架构与数据流](architecture.md)

## 配置研究

1. 在 TurnBasedGameData 锁定提交内从单位、技能、装备或关卡记录追到实际 Ability。继续追踪 Modifier、回调、Predicate、动态值、任务模板和传参。保存仓库提交、源文件及 JSON Pointer 或行号。
2. 将配置写明的条件、实机可观察事实、推导和未解字段分开记录。实机验证需要能区分不同机制解释的反例。涉及调度时同时记录预约、入队、执行边界和可观察结果。
3. 使用只读视图读取战斗状态，用引擎已有的请求和效果表达行为。锁定数据与有效参数先经解析器投影，再由工厂生成实例，确保同一工厂可用于不同配置与会话。
4. 对影响结果的未支持项返回诊断。仅在条件命中时才生效的机制可保留到运行时诊断。现有机制裁定与待核项见[机制状态](mechanics.md)。

## Character Profile

在角色定义表按 Avatar ID 和形态注册，使用 `CharacterDefinition` 定义技能、合法开场、常驻效果及依赖的实体。技能工厂读取已解析的有效技能等级和参数。原始技能等级和星魂增级由解析器合成一次，Profile 的成长或分支逻辑读取这个结果。[角色定义表](../src/battle/profiles/character-definitions.ts) · [养成契约](../src/battle/build-contract.ts)

用实际激活状态门控星魂、额外星魂及行迹。将注册表的支持上限与实际能力保持一致，对合法但未实现的组合给出范围说明。以同一 Profile 搭配裸装和不同装备，覆盖关闭及启用行迹、资源不足、目标变化和等级变动。[行迹门控审计](roadmap/general-solver-transition/audits/profile-gates.md) · [角色装配](../src/battle/profiles/player-catalog.ts)

忆灵和其他召唤物采用独立实体身份。区分召唤因果、主人、资源归属、阵型占位和随主清理，按证据分别配置。用召唤、回复、击杀、强制离场或主人阵亡的合法次序核对生命周期。需要继承主人属性时，明确使用哪个属性视图、读取时机以及可更新条件。[忆灵机制研究](investigations/memosprite-mechanics/README.md)

## Equipment Profile

光锥和遗器套装通过装备注册与实例化层启用。以光锥 ID 或套装 ID、件数为键，将资格、叠影等级或套装门槛解析到效果工厂。区分属性解析已计入的静态贡献，以及监听器或技能行为产生的动态效果。重复应用会使同一贡献计算两次。[装备组合](../src/battle/profiles/equipment.ts) · [属性解析](../src/battle/profiles/resolve-properties.ts) · [装备支持清单](roadmap/general-solver-transition/audits/equipment-support.tsv)

测试错命途、换装、套装件数不足和不同叠影。按来源及实例登记贡献，避免效果被错误合并。针对仍待实测的异叠影交互，沿用预检和运行时互斥诊断，保留区分同名效果挑选方式的最小实机方案。[互斥规格](design/modifier-system.md) · [Q2 验证](roadmap/general-solver-transition/maintainer-questions.md)

## Enemy Profile

在敌方注册表用敌人 ID 绑定行为工厂。按上游配置逐步实现行动选择、技能步骤、状态、阈值、阶段与回调入口。复查目标规则、行动预约和可执行边界。以两个出现实例挂同一个行为定义，验证换位或改变等级后，实际技能与生命周期仍正确。[敌方注册](../src/battle/enemy-registry.ts) · [敌方支持清单](roadmap/general-solver-transition/audits/enemy-support.tsv)

数值继承使用锁定 HSR-Database 的派生结果。Occurrence 提供等级、关卡修正、站位和召唤来源。普通属性继承与召唤技能额外倍率分别应用，明确证据来自哪个配置或派生表。共享 HP、行动跟随、召唤来源和随主清理是不同关系，分别绑定。首领耗尽当前阶段时先进入 Limbo，按机制处理强制离场及阶段恢复，末阶段实际死亡才参与清波。[出现实例与关卡绑定](roadmap/general-solver-transition/design/enemy-stage-composition.md)

## Stage Profile

通过版本锁定的生成数据和 Stage Catalog 描述模式、赛期、层、节点、环境事件、初始与后续波次。用波次和站位引用 Occurrence，明确敌方阵型容量、特殊关系、活动默认值及可配置项。复用既有敌方工厂，核对环境消费参数的来源。主队由应用单独传给 `assemble`。[关卡目录](../src/battle/stage-catalog.ts) · [关卡组合](../src/battle/stage-battle.ts)

用两个队伍组合同一 Stage，再让同一队伍更换 Stage。单测验证缺失引用、非法站位、活动选项、必要机制缺口及部分支持。全波消灭的节点目标与历史研究截断各有独立的断言。需要同时参演和处理场地效果时，验证共享宿主只注册一次。[关卡组装测试](../tests/integration/stage-assembly.test.ts)

## 验证与接入

| 步骤 | 交付证据 |
| --- | --- |
| 上游配置研究 | 锁定版本、配置坐标、触发链、已确认行为和待验证项 |
| 通用实现 | 行为、输入、所属层和未支持范围可定位，使用实际实例参数 |
| 单元和组合测试 | 正例、门控关闭、边界和最小反例，关键回调验证相对顺序与资源变化 |
| 真实玩家配置实例化 | 由维护者在本地导入 Enka 样本，记录支持诊断、派生等级及属性差分。提交测试使用脱敏夹具 |
| 实机人工验收 | 记录配置、规则版本、可执行输入、实际结算及最小分歧位置。保存原始观察 |
| 必要机制修正 | 给已确认的缺陷补最短回归。记录旧结论的适用版本或被取代的依据 |

选择能改变验证结论的实例和反例。实机路径与同版确定性回归各自保留。维护命令及基本数据更新流程见[开发与验证](development.md)。
