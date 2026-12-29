# Phase 6.4 Profile 接入与验证

工作基线为模拟器 `aefcf6de9a06a550fe0629e23a328bdd79cddd99`。白厄、丹恒·腾荒、星期日与阮·梅已登记 E0–E6，配套四张光锥已登记 S1–S5。正式装配与 Enka 读取使用本地 TurnBasedGameData v4.8.0 `dde48a7383175f4f12782d145f57c3054d3a5c93` 的数值。四名角色同队已在混沌回忆和异相仲裁各完成一次两波正式胜利。

`node scripts/data/generate-phase-six-four.mjs --check` 从锁定提交校验技能、行迹、星魂、目标和叠影。生成器同时比对该版本晋阶与属性行迹数值，已有静态表中的对应条目与 v4.8 一致。旧配队保留原规则和数据身份。含新增角色或启用新增光锥的配队通过 `profiles-6.4` 规则身份导出 Schema 4 Replay。

## 证据与裁定

- [火种监听调查](fireseed.md)记录原生技能选中、带标签回能、切波回能与结算时机。维护者确认，星期日终结技只选中已有 8 点火种的白厄时，回能行迹开启到 10，关闭到 9。两次资源更新期间无法预约终结技。
- [火种触发矩阵](skill-target-matrix.md)记录 48 条代表路径，涵盖此前登记的 22 个角色形态、四名新增角色、关卡、敌技、装备和召唤物。每行保留测试需求和证据状态。
- [变身调查](transformation.md)追踪境界、暂离、回归、特殊回合、濒死和昔涟联动，并保留跨波、超时和最后一击的实机对照。
- [支援机制调查](support-mechanics.md)追踪龙灵关系、关联行动排序、护盾和击破恢复。[星期日实现记录](sunday.md)说明受福者、目标标签、养成与待验证分支。[光锥调查](equipment.md)核对四张光锥的 v4.8 S1–S5 参数、晋阶成长和触发分支。

## 引擎契约

| 能力 | 入口与结算 | 回归证据 |
| --- | --- | --- |
| 技能目标 | `Skill.abilityTargets` 或 `SkillUse.abilityTargets` 声明主目标和子目标。实际用法开始时记录 `skillTargetsResolved`，技能钩子可读取该次用法的 `resolvedTargets`。执行中选取的目标可用带 `duringUse` 的 `skillTargeting` 显式记录。伤害命中和效果接收继续使用各自事实。 | [目标、回能与 Replay](../../../tests/unit/energy.test.ts) |
| 回能与预约 | `energyGain` 的 `recovery` 可提供效果来源和标签，保留受影响单位、实际入账单位、倍率、请求量、入账与溢出。无普通能量条的单位可收到符合声明的 `energyRecovery` 事件，实际入账为零。`holdUltimateReservation` 可对单次技能结算关闭外部终结技预约，状态变化仍进入同一动作的轨迹。操作入口和求解器都读取 `ultimateOptions`。 | [回能与预约](../../../tests/unit/energy.test.ts) |
| 可撤销暂离 | `temporarilyDepart` 与 `returnToBattle` 通过独立来源控制同一实例。暂离状态排除默认目标与行动资格，保留单位存续、相关实体、护盾和既有状态。按白厄的维护者裁定，暂离冻结自然 AG 推进，明确覆盖暂离队友的行动变化仍可更新 AG，回归时以当时的速度计算 AV。 | [暂离、重入与 Replay](../../../tests/unit/temporary-departure.test.ts) |
| 关联行动 | `associateAction` 可更换关联角色。创建者、随主清理和能量归属继续使用原字段。`setActionReady` 可直接把未来槽置零并声明最终同 AV 中的相对顺位。切换关系或置零的操作由同一 Runtime 结算。 | [关系切换、关联排序与 Replay](../../../tests/unit/action-order.test.ts) |
| 护盾 | 同一个有效 Modifier 实例可用 `shieldStackCap` 按剩余值叠加至当前上限。施加时更新该实例的持续时间，已有吸收、耗尽及不同来源并存规则继续适用。下次应用可使用新的上限。 | [剩余值、刷新、来源与边界](../../../tests/unit/shield-stacking.test.ts) |
| 击破恢复 | `delayBreakRecovery` 在符合自然回合恢复条件且未被冻结拦截时提供可选反应。延后路径保留击破与零韧性，取消该次普通行动并结算指定反应。随后的恢复仍走原入口，显式强制恢复保留原优先级。 | [恢复、冻结、超击破与 Replay](../../../tests/unit/break-recovery-delay.test.ts) |

当前求解器以合法输入和 Replay 前缀重新推进 Runtime。暂离及行动关联在状态、检查点和求解进度中可见，相关 Replay 专项逐个核对相同输入后的状态与事件。历史 Replay 继续按自己的规则身份读取。

## 验证记录

111 个文件的 1,476 项测试和 8 项 Chromium 冒烟通过。类型、Svelte、ESLint、架构、数据与资源检查、Headless 和 Web 构建、3 个伤害 CLI 示例均通过。

四人队的正式集成测试覆盖两套关卡计时、境界暂离、龙灵关联、击破恢复延后、装备和独立 Portable Replay。另有星期日对白厄回能行迹的 8→9、8→10 及接近门槛时无终结技预约窗口的对照，并验证刻律德菈 E0/E1 与昔涟专属赠诗。 [集成测试](../../../tests/integration/phase-six-four.test.ts) · [光锥各叠影测试](../../../tests/unit/cone-ranks.test.ts)

异相仲裁接入复验发现「血嗜」曾消耗白厄辅助计时事件的内部 HP。原生 `OnListenCharacterCreate` 的发布范围和 `BattleEventConfig` 的 `AssistEvent` 分类支持排除此类事件。修复保留普通角色的原扣血规则，并断言境界计时能发起强化行动。 [Phase 6.3 关卡调查](../phase-six-three-arbitration.md#倒计时和关卡效果)

代表阵容使用 E6、S5、固定种子 1 与合法养成输入。Replay 和配置写入本地 `dist/phase-six-four/profiles`，两份 Replay 均经独立的 `pnpm battle verify` 入口严格重建。

| 节点 | 结果 | 输入数 | 累计 AV |
| --- | --- | ---: | ---: |
| 混沌回忆 `30127122` | 两波胜利 | 52 | 303.2562073450427 |
| 异相仲裁骑士（一） `30512011` | 两波胜利 | 51 | 284.55016654093237 |

固定输入通过各场景的正式适配器执行。每份 Replay 写盘后以新的 Headless 进程读取并严格重建。以下记录对应已支持的代表阵容。

| 场景 | 结果 | 输入数 | 累计 AV |
| --- | --- | ---: | ---: |
| 黄泉 `acheron-moc` | 两波胜利，确定性复验一致 | 190 | 671.0145003525973 |
| 流萤 `break-moc` | 两波胜利，确定性复验一致 | 124 | 598.4970437874206 |
| 遐蝶 `remembrance-black-echo-moc` | 两波胜利，确定性复验一致 | 120 | 235.3680261126706 |

本地验证文件存于 `dist/phase-six-four/verification.09EX4a`。Phase 5.1 历史实机 0T 原始 Replay 在当前工作区缺失，严格复验仍需要原件。异相仲裁现有三关的装配、同 AV、波次继承、结果和超时专项纳入全量测试，v4.8 仲裁源锁生成检查通过。旧混沌回忆的离线生成数据通过一致性校验，重新生成仍依赖其锁定的历史 `moc.json`。

## 待验证的实机边界

白厄境界计时间隔采用当前配置推导。回归时的同 AV 顺位、濒死、恰好清波、首领转阶段与异相超时重叠的个案，以及敌技动态标记和各种既有召唤的完整触发矩阵仍待实机核对。多召唤物同 AV 分组、龙灵离场时切换同袍、护盾上限降低与同盾值顺序各有最小对照，见对应研究页。自动化与独立回放证明当前模拟规则在这些输入下能稳定重建。
