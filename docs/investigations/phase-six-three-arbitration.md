# Phase 6.3 · 喜笑与悲泣上游调查

## 关卡和静态数值

本期依据本地 TurnBasedGameData v4.8.0 的 `dde48a7383175f4f12782d145f57c3054d3a5c93`。第 12 期 `ChallengePeakGroupConfig`、`ChallengePeakConfig`、`ChallengePeakBossConfig` 将关卡分别关联 `StageConfig` 和 `StageInfiniteGroup → StageInfiniteWaveConfig → StageInfiniteMonsterGroup`。难度和阶段属性先解析精英表来源，再使用 HSR-Database `ad3956672181a7dd6846e9d24134921e8581d445` 的已审计变体继承。生成器记录每条出现实例及源表位置和输入摘要。已有 MoC 和角色数据沿用原版本锁。 [关卡数据版本锁](../../scripts/arbitration.lock.json) · [生成目录](../../src/battle/data/arbitration-manifest.json) · [生成器](../../scripts/data/generate-stage.mjs)

| 关卡 | 等级 / 精英组 | 敌方阵容 | 固定特性 |
| --- | --- | --- | --- |
| `30512011` 骑士（一） | 95 / 370、378，来自 InfiniteEliteGroup | 金人司阍、忆域迷因「狂怒褪去之壳」 → 忆域迷因「狂怒褪去之壳」、「星核猎手」萨姆。金人可召唤灯昼龙鱼 | `3033058` |
| `30512021` 王棋 | 100 / 369，来自 InfiniteEliteGroup | 贪欢的神颅 `503501202` 与其部件 | `3033093`、`3033051` |
| `30512022` 绝境王棋 | 120 / 169，来自 EliteGroup | 同一首领变体，使用绝境的属性和独立特性组合 | `3033094`、`3033052`、`3033072` |

王棋两关均从 `3033096`、`3033060`、`3033066` 中选择一个裁决象限。王棋三阶段原始 HP 条倍率为 1、1、2.35，常规王棋首条约 2585 万，绝境首条约 1.334 亿。实际 HP、攻击、防御、韧性和速度按各关有效上下文及部件自身变体计算。

## 倒计时和关卡效果

`BattleEventConfig` 中 30502/30503 的参数为 `[0.5,7,4,0.5]`，30504 为 `[0.5,3,0,0]`。三者速度均为 100。原生 `BattleEventAbility_ChallengePeakBattle_CountDown` 的 `OnEnterBattle` 仅在首波设置初始额外两段行动量和失败回调。Phase01 每次倒计时更新轮次并递减剩余次数。按维护者裁定，同 AV 的普通行动与其结算优先，倒计时最后。完整战斗预算分别为 900 和 500 AV，切波后沿用当前轮次、AV 进度和已获得的增益。

倒计时在 500 AV 结算后进入 3T，`RageTime` 同步开始增加层数。实际层数按 0T–6T 为 0、0、0、1、2、3、4。Rage 属性由 `BaseDamageMultiRatio` 读取并按 `1 + 0.5 × 层数` 结算。按维护者裁定，普通、附加、持续、欢愉、击破、击破持续和超击破均使用该乘数，真伤保持原公式。TeamLight 的创建回调为新单位同步当前层数。

| 原生 AbilityList 索引 | MazeBuff | 执行语义 |
| --- | --- | --- |
| 38 | 3033058 | 自然行动前支付 500 HP，护盾可抵扣 |
| 34、35 | 3033051、3033052 | 入场时选取我方站场角色的速度两端，再按难度应用速度调整 |
| 59、60 | 3033093、3033094 | 开场降低角色当前 HP，保留至少 1 HP |
| 45 | 3033072 | 为敌方加装减伤层，整次攻击结算后减一层，首领转换阶段时刷新 |
| 92 | 3033096 | 普攻抗性穿透，普攻击中饕噬时使用欢愉的转换系数 |
| 79 | 3033060 | 欢愉伤害提高，阿哈时刻开始时增加笑点 |
| 82 | 3033066 | 领队战技及终结技获得抗性穿透 |

上表索引对应锁定的 `Config/ConfigAbility/BattleEventAbility_ChallengePeakBattle.json`。固定特性、象限和 Rage 通过同一关卡效果装配路径进入 Modifier、事件和字段资源系统。 [效果实现](../../src/battle/profiles/arbitration-effects.ts)

「均衡」与「均衡+」的原生排序任务给出速度和升降序。维护者确认加速及减速两组在同速时都优先取较小编队站位，从 1 号位开始。

## 敌方机制

- 骑士行为使用 `MonsterConfig` 的单体覆盖与 `MonsterSkillConfig` 基值，并核对金人司阍的惩戒与召唤、忆域迷因「狂怒褪去之壳」的二动与成长、萨姆的燃烧战技点与解除强化。维护者确认耗点技能开始时结算萨姆 160% 攻击力的不可致死火伤，无需命中萨姆。原攻击结束后，每个敌方受击目标获得以原攻击实际计入该目标的伤害为底本的 30% 火附伤。
- 王棋先核对 `Monster_W5_Gluttony_02_Config.json` 绑定的 `Monster_W5_Gluttony_00_Ability.json`、`Monster_W5_Gluttony_01_Ability.json` 及 AI。阶段一具有藏人和双手救援，阶段二具有两组转轮、额外事件 20043 与饕噬，阶段三使用独立行动序列。
- 饕噬的主要证据在 `GlobalModifier_Common_Gluttony.json` 的 `MCommon_Gluttony_Unique`。技能基值为 `[0.77,1.6,1,3,1.6]`，本期两个实例的 503501210 覆盖均为 `[-1,1,-1,-1,1]`。维护者裁定本期王棋的 `-1` 槽继承，其余槽按显式值生效。首次归零后使用原血条 1 倍的上限，饕噬按实际生命消耗的普通 1 倍和欢愉 3 倍转化。可恢复上限达到该血条 23% 或更低时停止复苏。
- 王棋轮盘以动态次数计算炸膛，玩家轮盘提供继续和放弃的显式输入。第三阶段包含疯狂点和笑点易位、受伤后的插入技能及 60051 支援技「超银河欢愉魔术秀」。维护者确认本期两关支援技由零能量起步，充满后可手动插入。普通技能和欢愉技的充能分别读取 PassiveSkill03 的第 5 和第 4 项，技能伤害、韧性和分段来自 6005101。60052、60053 关联性别和演出，运行时只登记可操作的 60051。 [王棋实现](../../src/battle/profiles/arbitration-king.ts)

## 维护者补充复核

- **绝境鳞甲与支援技。** 维护者观察到鳞甲剩 8 层时，支援技的单段显示伤害为 1,567,752，并确认一次八段攻击只扣一层。按锁定的第三阶段生命上限 `313550456.18647856 × 4% ÷ 8`，未计鳞甲时为 1,567,752.280932，按 8 层减伤时为 1,191,491.733509。观测吻合现行的跳过鳞甲减伤模型。绝境集成测试验证八段显示值均为 1,567,752，鳞甲从 8 层降至 7 层。
- **藏人、轮盘和敌方欢愉。** 维护者确认阿哈选错手的现行处理，也确认「轮到你了！」首次由单人承受炸膛、第二次起由全队承受，以及我方笑点不提高敌方欢愉。没有其他存活且未被抓的角色时，王棋立即插入「死亡，妙手空空」。锁定的 `Monster_W5_Gluttony_00_Ability.json` 第 5084–5220、6220–6329、16777–16970 行分别给出抓人、角色离场及剩余目标的判定。王棋两关使用修订后的 `arbitration-node-2` 规则标识。
- **第三阶段的插入技与自拉条。** 锁定的 `Monster_W5_Gluttony_01_Ability.json` 第 9156–9495 行在累计掉血达到阈值后，按蓄力状态插入 `Skill02_Insert`、`Skill022_Insert` 或 `Skill03_Insert`。三条技能链均增加疯狂点，其技能体没有直接的行动值重置。疯狂点反超的回调另行调用 `ModifyActionDelay` 或 `ModifyCurrentSkillDelayCost`，减去 `PassiveSkill03[6]=0.5` 的标准行动间隔。原生回调及参数声明分别见同文件第 8177–8255、8817–8895 行和 `Monster_W5_Gluttony_02_Config.json` 第 718–724 行。若插入技的疯狂点增长使王棋反超，且剩余行动量至多半格，后续自然行动可与插入技发生在同一 AV。

- **血量插入技与已预约终结技。** 三个原生请求都显式标记 `InsertAbilityPriority=MonsterInsertAttackSelf`，见 `Monster_W5_Gluttony_01_Ability.json` 第 9352、9419、9473 行。王棋 Profile 已登记这三条路径为行动结束后可执行的 `reaction`。调度器在同一边界把可执行的 `reaction` 排在普通终结技的 `standard` 之前。同一优先级才按入队顺序处理。专项回归先预约我方终结技，再用第一段伤害触发王棋插入请求，验证第二段打完后依次结算王棋插入技和我方终结技，并严格复现 Replay。 [引擎排序规则](../design/action-order.md#请求排序与恢复) · [王棋排序回归](../../tests/integration/arbitration.test.ts)

## 阶段收尾复核

- **王棋。** 锁定的 `Config/ConfigAI/Monster_W5_Gluttony_00_AI.json` 三组 `DecisionList` 的技能序列与 Profile 推进状态相符。第三阶段 `MMonster_W5_Gluttony_01_Growth` 的 `OnDynamicValueChange` 和 `OnElationPointChange` 都只在一方严格大于另一方时切换领先方。入场比较为大于等于，之后平点沿用上一状态。按已登记的合法边界与优先级结算血量插入技。
- **金人司阍。** 锁定的 `Config/ConfigAI/Monster_W2_Mecha03_00_AI.json` 第 60–155 行在惩戒模式下，按 `OneMore` 区分首动「缚束」和追加行动「戒退」。「缚束」优先选择没有 `MCommon_Confine` 的敌对目标。锁定的 `Config/ConfigAbility/Monster/Monster_W2_Mecha03_00_Ability.json` 第 470–481 行将入场行动延迟设为零。第 2477–2490、2775–2788、3271–3284 行将惩戒入场请求设为 `MonsterChangeState`，受控或击破时中止。已按现有状态切换优先级接入，回归验证惩戒入场在已预约终结技前结算，并在超过一个行动间隔的延后下仍把金人拉到 0 AV。
- **交接。** 三关当前使用 `arbitration-node-2/stable-av-1/portable-1`。旧规则的回放使用本地归档 `dist/phase-six-three/arbitration-node-1-headless/cli/battle.js`。本期已确认的机制和本地历史产物限制均记录在本报告，无新增规则裁定请求。

## 回归证据

测试覆盖固定种子下三个关卡的组装与推进、绝境失败及导出 Replay 重建、裁决象限选择、同 AV 顺序、跨波行动进度和 Rage 继承。 [时间与效果测试](../../tests/unit/arbitration-rules.test.ts) · [真实关卡集成](../../tests/integration/arbitration.test.ts)

历史黄泉 Replay 用归档规则严格重建两波 3T，累计 525.171338405136 AV。将输入投到 Phase 6.2 原始基线 `3ac3b09` 以及 Phase 6.3 时，两者在同一 AV 和 RNG 序列成功重投 125 条操作，随后分歧均发生于黄泉终结技的目标选择。在当前规则中将末次终结技的三段斩击指向存活的蛮神，严格重建了同一 AV 的两波 3T。Phase 5.1 的实机 0T Replay 记录于 `dist/phase5-1/final-boundaries/replay.json`，当前工作区缺少该产物。Phase 5.2 已记录后续规则下 1T 与先前 0T 的差异。当前规则及 Phase 6.2 基线均以维护的固定夹具重建两波胜利，累计 235.3680261126706 AV，120 条输入。 [黄泉历史见证](architecture-correctness-hardening/verification/acheron-3-report.json) · [记忆队的跨版对照](../roadmap/general-solver-transition/phase-five-two.md)

CLI 对骑士（一）和王棋分别以 80 节点预算推进并保存检查点，恢复后均继续推进 80 节点，无机制阻塞。绝境使用同一黄泉队和种子时，首领在 41.6666666667 AV 的首动造成全队败北，该结果可严格重建。绝境超时则由保留到 500 AV 的边界用例独立验证。

`pnpm generate:arbitration --check` 和 `pnpm data:check` 均核对通过。旧 `generate:stage --check` 还要求锁定的历史 HSR-Database `moc.json`，当前兄弟仓库提供 v4.8 产物，摘要与旧锁不匹配。既有提交的 MoC manifest 和摘要通过离线核对。

本机通过 105 个测试文件的 1,387 项测试及 8 项 Chromium smoke，包括绝境选关、象限选择、时间显示和 Replay 导出。TypeScript、Svelte、ESLint、架构、数据、资源、生产构建和三个伤害 CLI 示例均通过。
