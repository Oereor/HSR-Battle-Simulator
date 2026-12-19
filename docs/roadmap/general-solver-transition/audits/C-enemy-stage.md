# C · 敌方、波次与终局关卡

模拟器 15fc7e0c39e2391ac948a3d9ab67b19aef04c0a6，TurnBasedGameData 957e082a26122ad5a9f41d7b7746a363c7fcef25（4.7.0）。除另注外，TS 路径相对 src/battle，上游表相对 ExcelOutput。审计方法为锁定配置与当前工厂、状态转换及现有测试逐处对照，未把静态覆盖视作实机证明。

[六个预设](scenario-matrix.tsv) 只涉及四个 StageID。[敌方清单](enemy-support.tsv) 对五个快照的初始敌人、衍生物与共享代理逐一关联 MonsterConfig、快照及行为，合计 22 个 MonsterID。清单的部分支持表示有实现但缺少完整独立验证或存在范围限制；技能 ID 列为数据库存。非怪物控制事件另列于下。

## 从上游到当前定义

- ChallengeMazeConfig.json#/626 和 /638 的 EventIDList、MazeBuffID 指向关卡与环境。第三节点来自 ChallengeMazeTierce.json#/4 的 DLCKKJFMJOB=5612 和 HFIAAGAKFMD=[30127123]。StageConfig.json#/6747、/6771、/6772、/6773 的 MonsterList 各有两波，Level=95，HardLevelGroup=3，StageConfigData 中 _CreateBattleEvent 为 30149 或 30150。以矩阵槽位为模拟器落点，勿将上游 Monster0 直接当成槽 1。
- HardLevelGroup.json#/294 的 HP、ATK、SPD 系数为 375.4385、34.75065、1.32。EliteGroup.json#/139、/141、/142、/150 分别给出矩阵倍率。scripts/extract-wave-one.mjs:400–451 用模板、变体、难度行及精英组计算面板，核对上下文 HP 并解析技能参数。527–593 核验赛期、Stage 与环境，按 MonsterList 和召唤标记取数。生成物已经过修正，不得在实例化时再次套系数。
- 30149 使用 remembrance-moc.json#/turbulence 的 [5,20]，profiles/moc-turbulence.ts:25–58,86 起绑定 aha、终结技资源与轮次反应。30150 在三份 1037 数据的 /turbulence 使用 [0.5,1,15,0.12,0.02,0.012]，profiles/break-turbulence.ts:17–56 按 profile 查阶级倍率并随机选敌，宿主缺省 moc/30150，欢愉场通过 scene.ts:196–210 传入共享宿主。均属于环境能力。
- 亚婆离的 fallen-spawn-event（20041，remembrance-moc.json#/waves/1/summonEvent，速度 132）与 fallen-break-event（速度来自 response 参数下标 9）为不可选、不占位的敌侧辅助实体。profiles/fallen.ts:24–68,78–98,240–252 的分生与失衡随阶段清除。帕姆王的 pam-order（20033，中立）与 pam-helper（20032，友方）见 elation-moc.json#/pamEvents 及 profiles/pam-king.ts:49–114,223–253，后者与敌方 5012120 同名但不是同一实体。需保留其阵营、充能、额外回合与离场语义。

## 发现与反例

### C-01 · 已确认架构限制 · 预设持有关卡身份

scene.ts:63–155 的玩家工厂和开场能力由场景键选择，157–182 的 seasonStage 接受的是队伍场景名。297–310 用记忆队调用 seasonStage('acheron-moc') 已证实队伍可替换，但每个新组合仍要注册工厂，并在版本指纹中处理特例。Archer 与记忆队复用物竞天择首波，scene.ts:223–272 还存在无场地的 wave-one 研究入口。保留这些入口的旧语义。Phase 2 提取四个关卡来源、六个验收预设及各自停止点；同节点换队后的敌方解析内容应相同。

### C-02 · 已确认架构限制 · 复用粒度仍在波次

scene-types.ts 的 EnemyData 将变体、已修正面板、阶段 HP 和字符串身份放在一起。profiles/enemies.ts:45–58 将 data.id 同时用作默认实体 ID 与 profile，402301001 缺 AG 时特判 0.5。591–603 强制两只精英和铁鹰配套。profiles/acheron-wave.ts:318–325、break-wave.ts:120–128、black-sam.ts:222–229 固定数量、顺序和 ID。只交换 acheron 第一波数组次序就触发配置不匹配，即使两者身份和参数均可解析。composition.ts:215–216 拼接全部 Profile，runtime.ts:224–234 拒绝重复 profile.id。复制同一工厂到第二波且重复注册将无法构造。

复用时不能只去掉校验。break-wave.ts:52–73 闭包将 data.id 当 owner，hearse.ts:29–50 捕获 boss 与 warrior，fallen.ts:221 按 profile 查询，enemies.ts:582–588 的同型鹰共享技能完成触发。多实例可能串用计数或扩大监听范围，现有配置未证实误触发。Phase 2 用两个同种实例、两个召唤源和跨波同模板验证独立状态，须先核实同型全体与同一所属组的机制区别。

### C-03 · 已确认架构限制 · 验收边界不等于关卡胜利

scene.ts:269–272 和 runtime.ts:1744–1755 在亚婆离恢复后产生 scenarioCompleted；Archer 只组装第一波。runtime.ts:1875–1879 无敌方争夺时按 nextWaves 的存在选择 victory 或 waveCleared，随后才判断友方败北。verification.ts:372–373 另将 victory 投影为 scenarioCompleted。此投影不宜作为求解目标。

ChallengeMazeConfig 两行均含 StageNum=2、ChallengeCountDown=30、ChallengeTargetID=[251,252,253]。ChallengeTargetConfig.json#/72–74 是剩余轮数和死亡目标。Tierce /4 另有 [601,602,603] 及数值 45；仅凭混淆字段无法断言其截止规则。StageConfig 各行的 LevelWinCondition、LevelLoseCondition 为空，也不足以推出无限时。当前终态逻辑未承载整层计时、跨节点和星数判定。Phase 2 需区分单节点、整层、附加目标和研究截断。Phase 5 仅接受已明确目标范围、完成所有必需波次且满足对应条件的路径。缺失规则先报未支持。

### C-04 · 已确认配置依赖与待验证数值 · 召唤和活动

- scripts/extract-wave-one.mjs:442–451,578–590 检查唯一精英候选，1037 快照的八个衍生条目均保留 eliteConfidence=inferred。唯一候选不证明游戏实际继承。天人没有普通 SummonIDList，MonsterConfig.json#/2043/CustomValues 的 SummonID1/2 决定两级裂变。profiles/elation-enemies.ts:25–40,110–117 在死亡后产生独立实体，按容量和技能参数给 AG、初始韧性；不能按随主自毁实现。黑日弓手另在 break-wave.ts:39–50 应用 403303002 的 HP、ATK 比率。共享生命的 nikadory 快照 hpContext=unresolved-shared-membership 也不能改写为独立 HP。
- scene.ts:184–212 写死敌方入侵与友方支援均 3、参演优先级和开场参数 94。profiles/gluttony.ts:5–32 把两类等级分开定义，故应分别记录来源及取值。自由编队后需由当局角色提供参演能力，不能直接遍历固定四人。Phase 2 验收分别改变一个活动等级并验证另一项无变化。最小实测在同节点固定活动设置，录下弓手生成后白值或可还原的精确 HP，区分仅模板、继承 Elite 和追加技能倍率。若画面只有百分比，则记录无额外结算的多次已知伤害与击杀上下界，区间重叠仍标未定。

### C-05 · 已修复与待验证边界 · 阶段耗尽和强制离场

上游 Config/ConfigAbility/Monster/Monster_W4_Hearse_00_Ability.json:242–265 的行动关系与 HP 主从方向不同。7611–7810 的 OnLimboWaitHeal 经阶段判定、SetMonsterPhase、ForceKill 转入 TurnInsertAbility（MonsterChangePhase），5641–5642 指向 Config/ConfigGlobalTaskListTemplate/GlobalTaskListTemplate.json#/TaskListTemplate/0/TaskList 的解击破、恢复 HP 和韧性路径。详见 [历史配置追踪](../../../investigations/action-scheduling-audit/audits/upstream.md#lifecycle-and-phase-recovery-follow-up)。

当前 profiles/hearse.ts:127–171,262–269 把主池放在隐藏控制器，代理槽 3、hpOwner 指控制器、actionFollower 指向控制器且 interval=2；phaseDepleted 清征服，phaseStarted 重置 AI。state.ts:289–379、415–429 区分 Limbo、最终死亡及召唤者死亡。runtime.ts:703–743,1434,1744–1755 在请求管线恢复与记录阶段，历史延迟清理问题已修复。配置优先级标签不足以裁定独立追击与恢复的先后，保留现有顺序并建议实机触发同一击耗尽阶段和独立追击，记录征服离场、恢复、追击目标与输入窗口。

## Phase 2 保护点

| 不变量 | 现有证据与迁移验收 |
| --- | --- |
| 共享池只耗尽一次，代理保位且不可普通选择；标记先清、恢复一次 | tests/hearse.test.ts:31–100、tests/unit/battle-scheduler.test.ts:61–106、tests/integration/remembrance-echo.test.ts:46–67，补两个池并存及过期请求 |
| 最终死亡与随主自毁、主动离场、独立死亡反应各走原路径 | tests/unit/enemy-profiles.test.ts:69 起，profiles/black-sam.ts:65–87,199–206 及 pam-king.ts:231–242，补同步死亡与无奖励自毁 |
| 末敌分裂可撤销清波，跨波请求、行动进度和场地保留策略一致 | runtime.ts:1772–1833,1851–1859 及 tests/unit/break-turbulence.test.ts:36,122，补末敌天人、已满容量和跨波复合行动 |
| 关联调度不随普通站位重排而丢失 | tests/unit/timeline.test.ts:134 起，校验同一时钟、推条与链接先后 |

上述是测试定位与建议的迁移门槛。基线执行结果由 [验证日志](../validation-log.md) 统一记录。
