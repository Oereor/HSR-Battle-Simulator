# F · 展示为何跳过自动行动

基准 `15fc7e0c39e2391ac948a3d9ab67b19aef04c0a6`。运行时实测结合 Svelte 数据流静态复核。没有逐帧录屏或声称浏览器已渲染以下每一个节点。

## F-01 · 已确认展示限制

1. `src/battle/runtime.ts:378–385,1834–1884` 的 step 只尝试推进一个底层节点，advance 循环至不再 running。两者都没有“恰好一条完整行动”的保证。
2. `src/app/controller.svelte.ts:60,135–139,178–201` 默认 auto。submit 后在同一个 execute 中 advance，再统一 refresh。queue 仅在带窗口且入队后窗口消失时自动推进。控制器只发布最终 live。
3. `src/battle/runtime.ts:307–314,1738–1762` 在行动结束后保存 action 或 phase，再判断是否能打开 postAction，存在检查点不意味着存在输入。订阅回调、波次和恢复顺序仍由 Runtime 管理。
4. `src/battle/presentation.ts:67–120` 按 context.action 聚合，记录首条 Trace、暂停/恢复、伤害、资源和目标，行顺序反映首次出现。父行动可晚于子行动完成，首条顺序不适合作为结算完成顺序。

### 合成反例

按 [E-02](E-solver-readiness.md) 运行，查看 b.inspectionCheckpoints()，以 action 关联 b.actionHistory()，对照 exportReplay().inputs 的 trace 和 window.id。不要把输入序号当作窗口序号，同一个窗口可以提交多条输入。

| Trace 序号 | 运行时事实 | 自动推进展示差距 |
| --- | --- | --- |
| 74、146、149、152 | 开场，evernight:evey:1 的 natural:7，回合结束，window:61 | 首个输入之前已有忆灵行动 |
| 275、278、406、488、542、543 | window:78 内先排风堇终结技再 continue，insertedAction:3 终结技、:4 小伊卡「牵起晴空的手」、:5 小伊卡额外回合，随后 window:130 | 一次 continue 推进三条行动，追击为 hyacine.ts:199 的 reaction 请求 |
| 4802、4806、4808、4817 | netherwing:3 行动、回合结束、清波、第二波入场 | 两次 wave 检查点各有独立身份 |
| 12510、12513 → 13300 | window:5440 排风堇终结技再 continue，到 window:5599 | 中间有 9 个 action、1 个 phase、2 个 turnEnd 检查点 |
| 13384、13443、13460 | insertedAction:81、:82、:80 依次落下检查点 | 按数字 ID 递增排序会逆转完成顺序 |

长链中小伊卡、风堇、小伊卡、小伊卡分别在 12558、12681、12753、12822 完成；12837 为 hearse 的 insertedAction:75 第二阶段恢复。12970、13039、13133、13210、13299 又依次完成 nikadory 自然行动、小伊卡、nikadory 额外行动、小伊卡和 hearse 自然行动。阶段检查点与独立自动行动可直接从现有记录读取。

## F-02 · 已有保护与文档漂移

- `src/app/controller.svelte.ts:64–89,127–139` 已区分 live、checkpoint 与实际展示 snapshot。Timeline.svelte:7 读 actionOrder，Field.svelte:19–26 和 Inspector.svelte:33–50 从展示态读取实体及历史详情。Controls.svelte:8–15,33–66 使用 live，但历史时禁用输入、手动推进及重启，execute:179 再拒绝执行。docs/architecture.md 的“独立操作区可继续推进实时战斗”与当前控制器不符。保留只读保护，Phase 3 校正文案。
- `src/app/research/Research.svelte:11–22` 完整行动保留后续回调，显式检查点只看不超过该 trace 的事件。按历史节点播放时若直接使用最终聚合数值，会提前显示后续信息。这个风险需在 Phase 4 增量投影时防止。
- `src/battle/runtime.ts:273–287,316–318` actionHistory、checkpoint、history 返回克隆，检查点摘要按需构造。一次推进后读取摘要即可，不必为每一帧复制全部历史。实现建议与验收见[展示设计](../design/ui-playback.md)。
