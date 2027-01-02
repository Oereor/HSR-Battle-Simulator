# 敌方 AI 静态证据与迁移判断

## 取样与版本

逐项查阅 TurnBasedGameData 对应提交的文件内容。场景快照来自 HSR-Battle-Simulator `cc0a9661dc9ade5511e6060c910db8381b4e601d` 的 `src/battle/data`。本文比较的是迁移前行为和静态配置，迁移状态、测试结果以矩阵和验收记录为准。

- `stage-manifest.json` 的 22 个不同 monsterId 对应 4.7.0，锁定 `957e082a26122ad5a9f41d7b7746a363c7fcef25`。
- `arbitration-manifest.json` 的 9 个不同 monsterId 对应 4.8.0，锁定 `dde48a7383175f4f12782d145f57c3054d3a5c93`。
- 从两份清单递归读取同时有 monsterId 和 skills 的对象，含空技能表、召唤物及攻击变体。与 wave-one 以及四个 moc 快照取并集，仍为 31 个不同 ID。相同 ID 的站位、等级、精英组和独立世代不合并为运行时实例。
- 两个版本之间对命中的 22 个 AI 路径做 Git 差分，只有 W4_Claymore_00、W4_Claymore_02 的存活掩码拼写从 Mask_AliveOnly 变为 Bit_Alive。两个实际实例均用 4.7.0。此比较不外推到所有技能或 Modifier。

| 批次 | 依赖组 | ID 数 |
| --- | --- | ---: |
| [7.5.1](7.5.1-AUDIT.md) | 横扫、持续伤害、成长与燃烧 | 4 |
| [7.5.2](7.5.2-AUDIT.md) | 黑狮鹫与弓手、金人与龙鱼 | 4 |
| [7.5.3](7.5.3-AUDIT.md) | 狮鹫、独角兽与铁鹰 | 3 |
| [7.5.4](7.5.4-AUDIT.md) | 天人分裂谱系 | 3 |
| [7.5.5](7.5.5-AUDIT.md) | 战甲、横扫与吞噬 | 3 |
| [7.5.6](7.5.6-AUDIT.md) | 黑萨姆与蛰虫 | 2 |
| [7.5.7](7.5.7-AUDIT.md) | 亚婆离与胚芽 | 2 |
| [7.5.8](7.5.8-AUDIT.md) | 帕姆王与合金保姆 | 2 |
| [7.5.9](7.5.9-AUDIT.md) | 天谴之矛、战车与征服 | 3 |
| [7.5.10](7.5.10-AUDIT.md) | 王棋与四个手部模板 | 5 |

## 如何复核指针

- M/n 表示 `ExcelOutput/MonsterConfig.json#/n`，T/n 表示 `ExcelOutput/MonsterTemplateConfig.json#/n`。按 MonsterID → MonsterTemplateID 查找，再用实例非空 OverrideAIPath 或模板 AIPath。C 为模板 JsonConfig，I 为实际 AI 文件。M/、T/ 后接字段名时，从该行继续。实例 AbilityNameList、CustomValues、OverrideSkillParams 也会改变绑定。胚芽 503201002 的技能 503201001 首参采用实例覆盖 2。
- 技能格式为 `SkillID → SkillTriggerKey @n`，n 指向 `ExcelOutput/MonsterSkillConfig.json#/n`。S01 等简记 Skill01。触发键与数字后缀不总相同。角色配置中的 SkillList、SkillAbilityList 和 DynamicValues/Floats 分别核对入口、执行链及参数读取。清单有行不保证主动可选。
- Dn 为 `I#/DecisionList/n`，过滤在 ConsiderAxisList，执行序列在 RootTask/TaskList。Stepper 分组内再次读取 DecisionList。A 为各实体的 Ability 文件，An 为 `A#/AbilityList/n`。王棋两份文件标为 A0、A1，正文按 00 或 01 文件名区分。角色到 Ability 数组的索引只列同文件中按名称解析出的条目，不含演出等外部引用。Modifier 的“回调 n”从标出的对象继续到 `/_CallbackList/n`，按 Event 与 CallbackConfig 核对。每份审计列出影响迁移的代表性回调。
- 每批正文中 D、A 引用描述配置事实；“旧”指上述提交下的运行路径。“建议”“推导”“检查”属于项目解释或测试要求。没有仅凭静态配置推断视频结果或实际运行验收。

## 决策语义

22 份文件含 136 个 AIDecisionConfig、136 个 SequenceConfig、9 个 AIStepperDecisionGroupConfig、178 个 UseSkill、1 个 UseSequencedSkill。任务内分支会产生多个 UseSkill，不能按节点数量推算实际行动次数。两种版本共用的 Common_SequenceThree 只计一次。

1. **候选**。先按自然、额外、插入请求区分可执行技能，排除退场、控制、无有效目标及仅插入技能。阶段组和 AIFlag 决定偏好，条件还可检查 Modifier、友军数量和阵型。检查结果不应修改状态。Common_SequenceThree 的 D0 需要结合实例或模板序列。手部、弓手等受行动限制的实体不能因存在该路径获得自然行动。
2. **优先级与随机**。SuccessScore 和 Weight 的 0.5 缺少独立掷骰依据。先匹配特定条件，再用宽条件回退是拟合，特别是胚芽存在本体时。两处显式 ByRandomChance 均在 Witch 的 D3、D5，分别决定是否重置下次状态。随机目标和技能内随机另算。使用现有记录、选项顺序和种子，查询、预览与取消重选不得额外推进随机流。
3. **目标**。15 个 SelectAISkillTarget 覆盖偏好标记、排除状态、指定本体和复杂技能选择。显式选择目标、技能执行中重新定向以及多段弹射分开处理。按各规则声明候选为空时回退其他目标、改用另一技能或取消。插入动作保留原目标和失效策略。
4. **提交与调度**。选中具体分支后，在真实行动开始时执行该分支的计数、标记与移除，再进入技能。单个技能可以从多个状态进入，也可按不同分支写不同后继。不能只按最终技能 ID 推进。击破、切阶段、召唤世代与死亡分别管理状态。保留旧 `src/battle/runtime.ts` 950–1019 的合法集合、enemySteering 与 aiOptions、单选自动执行、目标策略、插入请求和终结技中断重选边界。

## OneMore 的证据与分歧

两版 `Config/ConfigGlobalModifier/GlobalModifier_Common_Specific.json#/ModifierMap/OneMorePerTurn/_CallbackList` 结构一致。索引 0、1 管理创建与销毁，2 在 OnPhase1 对拥有者施加 OneMore，3 在 OnActionEnd 更新次数，4 在 OnListenTurnEnd 重置。`#/ModifierMap/OneMore` 具有 LifeTime 1、ActionPhaseEnd、LifeStepImmediately 和 Merge。

由此推导，在正常双动中，首次行动决策时尚有后续行动，首个行动阶段结束后消耗 OneMore。天人、恐龙和战车旧实现与这个解释相容。帕姆王、金人、王棋部分旧分支用“当前已是第二动”代替“仍可追加”，可能产生反向结果。静态配置不能单独确定中断后重新施加的全部时机。建议按一致的可观测状态处理，并对普通双动、受控取消、击破、切阶段和续动分别比较技能及下一状态。最小实机区分是让帕姆王在无控制、无击破状态完成第一回合，记录第二动为 S01 还是 S03。

盛会实例另有来自 FigureBoss 文件的 OneMorePerTurn 挂载。这解决了历史 `docs/investigations/profile-semantic-audit/audits/foes.md` U06 仅查常规 Ability 后留下的证据缺口。详见首批审计。
