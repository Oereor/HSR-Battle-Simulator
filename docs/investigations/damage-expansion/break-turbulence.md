# 漆黑残响的记忆紊流

[StageConfig](../../../../TurnBasedGameData/ExcelOutput/StageConfig.json) 302293 起，关卡 30127121 的 _CreateBattleEvent 指向 [BattleEventConfig](../../../../TurnBasedGameData/ExcelOutput/BattleEventConfig.json) 16010–16056 的 30150。TeamNeutral、AbyssTurnCountDownEvent，BaseHP 90、Speed 100。使用共享轮次边界，场地实体无独立自然回合。配置版本 4.7.0 `957e082a`。提取器已交叉校验 MazeBuff 3030150 与战斗事件的六个参数，记录于 [C 的脱敏输入](../../../src/battle/data/break-moc.json)。

## 事件与倍率

[BattleEventAbility_2](../../../../TurnBasedGameData/Config/ConfigAbility/BattleEventAbility_2.json) 29704–30470 的 BattleEventAbility_Challenge_Month_50 给自身添加计数监听，并给我方成员加普通攻击伤害修正。按[现有静态哈希检验](../../../../HSR-Battle-Engine-Audit/05-context-expression/hash-probe.md)复算 BattleEvent_P1_ADF 至 P6，结果均与回调中的动态键一致。

| 参数 | 哈希 | 值 | 应用 |
|---|---:|---:|---|
| P1 | 546201620 | 0.5 | OnBeforeHitAll 核对 ByAttackType Normal，增加普通增伤 50% |
| P2 | -1698326973 | 1 | OnListenAfterSkillUse 我方普攻后增加 1 段 |
| P3 | -1617256738 | 15 | MDF_Count 上限 |
| P4 | -2020024603 | 0.12 | 阶级 1 或 2 |
| P5 | -1938954368 | 0.02 | 阶级 3 |
| P6 | 111484335 | 0.012 | 其余阶级 |

- **Configured**　30080–30338 的普攻伤害修正与计数使用不同判定。施放监听的 ByCurrentSkillType 省略默认值，MazeBuff 中文文案键 4536916858236838009 明示普攻。使用 SkillUse 的 gameplayType 识别施放，按每次使用计数。按 Attack 类别判断直伤增益，排除附加、DoT、真伤与欢愉。多段、多个目标不会多计施放。
- **Configured**　29704–30002 的 OnPhase1 仅在计数至少 1 时发动，循环次数为 MDF_Count（-2027709849）。每次随机选 1 个敌方，读取其 BaseHP（_Temp_Hp_TeamDark，232453066），乘以阶级对应的单段比例，造成物理 TrueDamage、ByBaseDamage，结束后总计清零。场地通过共用目标选择、白值读取和真伤路径实现，当前生命与生命上限加成不进入基数。
- **Derived**　按本版敌人模板将 Minion / MinionLv2 对应 1 / 2，Elite 对应 3，LittleBoss / BigBoss 走其余分支。[飞霄配置](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Feixiao_00_Ability.json) 1767–1824 的 BreakableElite 监听也以 ≥3 为界。映射通过敌人 Profile 找到模板，兼容召唤物与实例重命名。黑萨姆的基础属性若随阶段变化，读相应阶段白值。
- **Derived**　场地计数在 OnStack 初始化，脚本未见切波清零。当前按同一计数跨波，下一次 cycleStarted 结算。一次轮次结算共享一个攻击身份，逐段重新选敌。配置含 IncludeLimbo，当前复用共享层的可选存活目标和死亡提交，尚无实机证明濒死状态中的后续随机段如何选敌。验收时优先检查清波当次计数及一段造成击杀后的剩余段。

## 验证

[实现](../../../src/battle/profiles/break-turbulence.ts) 的输入身份包含六参数和敌人模板倍率。执行 `pnpm exec vitest run tests/unit/break-turbulence.test.ts` 通过 4 项，覆盖普通攻击伤害与施放分类、逐段随机、白值与抗性隔离、不同阶级、确定性回放、15 段上限、空计数、击杀后换目标与跨波计数。针对性 ESLint、`pnpm typecheck` 通过。暂未用 C 录像核对。
