# B/C 交叉审查

C 复读 [B-001 至 B-003 的前六个坐标](../evidence/B.tsv)，与 [C-002、006](../domains/C-event-timing.md) 对照。GlobalModifier_Monster.json 的 /ModifierMap/MCommon_FastAction 同时出现 Replace 与 OnCreate、OnDestroy、OnStack；Refresh 样例也有 OnStack。认可 B 对替换和刷新保持 Hypothesis。毒的 OnPhase1 与 ModifierPhase1End 分属回调和时钟，OneMore 有时钟却没有回调，支持分开记录。C-006 的外部监听还可能衍生增益，不能用单个图标变化判定回调次数。

处理结果：无结构冲突，不调整评级。注册生效时点、同一次重施时自身与外部通知先后、销毁与移除是否成对仍 Unknown。沿用 B-002 的重施实验，并增加旁观者计数与驱散对照。当前引擎 tests/unit/battle-runtime.test.ts:57–80 只约束自研分发。
