# Phase 7.2 · 插入行动与跨波恢复

[Phase 7.1 跨波样本及 SIM-W1](../phase-7.1/WAVES.md) · [D71-01](../phase-7.1/DECISIONS.md) · [合成 Profile 与断言](../../../../tests/unit/dsl-waves.test.ts)

## 待结算状态与单次申请

合成角色 Pilot 用 `pending` Modifier 保留监听资格，用实体计数 `charge` 保留资源。启动技能调用 `deposit` 模板存入两点。监听器在 `entitySpawned` 和 `waveStarted` 检查资源阈值与可选中敌人。存在合法目标时，可重复提交下面的同一条声明。

```ts
const request = {
  kind: 'request', action: 'extra', skill: 'echo', key: 'signal',
  acrossWave: 'retain', phase: 'actionEnd',
  target: { kind: 'selectable', of: { kind: 'enemies' } },
  fallback: 'first',
  eligible: {
    kind: 'compare', op: 'ge',
    left: { kind: 'counter', key: 'charge', of: { kind: 'self' } }, right: 2,
  },
} as const;
```

- 提交时记录首个目标的实体 ID。引擎在入队时按行动者与带 Profile 命名空间的 key 检查活动申请。同一批同步效果内重复申请也只入队一次。取消或完成后可复用 key。
- 插入窗口仍由战斗引擎决定。已具备资格的候选按优先级及序号执行，随后重新检查其余候选。若都不合格，最早候选会被取消。持续等待依赖保留的标记、资源和显式的重试事件。
- 执行前通过技能合法性检查。原目标失效时，`first` 和 `random` 从当前合法候选中选择，`abort` 取消。随机选择沿用引擎决策记录，单候选不抽样。同一站位的新敌人有自己的 ID。
- Echo 启动扣 30 能量。技能体读出当前计数到局部变量，再调用模板扣除对应数量，移除标记，按原计数扣除所选目标的生命。取消申请不会支付这两项费用。该时点是合成机制的定义，实际角色可另行声明。

## 场景验收

|场景|检查点|
|---|---|
|C 同步触发多请求|重复申请去重。高优先级候选立即执行或等另一候选消耗资源后通过复核。手动撤回后同键重试只支付一次。|
|D、G 保留|旧波申请保留原 ID，新波两名敌人入场和开波监听均未重复启动。只扣新波首个目标 10 HP。|
|D、G 取消|跨波策略改为 `cancel`。首个 ID 取消，标记和资源延续，新波获得新 ID 并结算一次。|
|D、G 空场|清场后才获得标记与资源。只在新波申请一次。|
|D 目标失效|同波原目标死亡后分别中止、选首个、单候选随机回退。跨波未绑定目标的随机申请只在新波抽样。|
|D 终局|取消保留申请，活动队列为空，无再次申请。终局快照保留未花费资源，标记声明 pending 为 true，在请求排空后按 finalWave 移除并触发清理。|

每个用例都导出 Replay 并比较完整回放历史。执行 `pnpm exec vitest run tests/unit/dsl-waves.test.ts tests/unit/dsl-evaluate.test.ts` 可同时检查纯求值和场景。本轮通过 16 项。另有资格撤销样本，确保同一事件的后续监听改变实例变量时，待执行申请能读取新值。后续迁移仍须逐来源决定重试条件与消费时点，不默认所有追击跨波恢复。

## F · 随机决策与搜索分支

[搜索与观察模式用例](../../../../tests/unit/dsl-solver.test.ts) 使用独立的合成 Profile。运行 `pnpm exec vitest run tests/unit/dsl-solver.test.ts` 可复验以下三项。

- 相同种子下，在随机二选一和 50% 判定前加入空集、单候选、0% 与 100% 判定。比较后两次的选项、抽样值及结果，确认随机流未前移。
- 观察模式只为两个非确定结果开启输入窗。指定敌人和概率判定结果后核对 HP、战技点与 Replay 完整历史。
- 仅在测试中替换 `assemble` 提供合成战斗，调用实际的 `solveBattle`。搜索优先尝试战技，写入计数并额外随机一次后战败。以单分支预算导出的前缀重现失败，完整搜索从候选队列回到普攻并获胜。用 Portable Replay 独立还原后核对未污染的实体计数、随机记录及从头执行的完整历史。
