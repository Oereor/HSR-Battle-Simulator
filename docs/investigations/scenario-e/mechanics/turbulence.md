# 30150 记忆紊流与共享阿哈

## 来源与机制证据

Observed · 场景 fixture `src/battle/data/elation-moc.json` 锁定 4.7.0 正式服赛期 1037、关卡 5612、节点三 Stage 30127123、记忆紊流 3030150 / BattleEventID 30150。数据来源与哈希见 `mechanics/data.md`。

Observed · `TurnBasedGameData` `Config/ConfigAbility/BattleEventAbility_2.json` 的 `BattleEventAbility_Challenge_Month_50` 添加 `Modifier_BattleEventAbility_Challenge_Month_50`。回调根据 `MDF_Count` 执行场地攻击；`OnListenAfterSkillUse` 对我方技能使用增加计数并受配置上限约束，子状态对伤害做独立修正。Simulator 已有 `src/battle/profiles/break-turbulence.ts` 对这一场地事件的功能模型。

Maintainer-confirmed · 2026-12-17 维护者确认场地 30150 中的阿哈与共享欢愉体系的中立阿哈是同一个行动序列单位，记录为 ELA-D015。不得由 `turbulenceOpening` 和 `elationOpening` 重复生成两个 `aha` 单位。

## 集成约束

- 场景只生成共享中立阿哈，由 Elation Runtime 提供实时派生速度、笑点驱动的自然行动与阿哈时刻。
- 30150 由 createBreakTurbulence 组合到 neutralProfile。普攻增伤，按普攻使用累计有上限的段数。cycleStarted 请求 insertOnly 的 cycle，每段按随机目标白值生命和阶级系数造成真伤，完成后清空段数。自然技能 instant 使用动态笑点。旧场景的 30149 不参与本场。

E6.4 合成验证通过。共享阿哈在 AV 150 同刻按现有 Timeline 先自然行动再换轮，AV 180 时先结算场地。两例均只执行一次场地攻击和一次阿哈时刻，AG、笑点、段数与回放一致。实机同刻优先级仍待确认。
