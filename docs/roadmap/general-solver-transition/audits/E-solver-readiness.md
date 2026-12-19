# E · 自动求解基础设施

基准 `15fc7e0c39e2391ac948a3d9ab67b19aef04c0a6`。以下 runtime.ts、types.ts 均位于 src/battle。

## E-01 · 已确认限制，窗口合法性不能证明玩家有控制权

| 入口 | 证据 | 求解含义 |
| --- | --- | --- |
| skill、enemy | runtime.ts:759–794 先筛选合法技能，再用 enemyAi 过滤。enemySteering 可扩大自然敌人选项。autoSelectSkill 只在单候选且 Profile 声明时跳过窗口 | 即使关闭 steering，archer-moc 默认开场 seed 1 第一个 advance 仍得到 window:41、enemy、griffin、唯一选项 402301001。由环境提交 |
| target | runtime.ts:729–756,1016–1023 的目标既可来自技能也可来自链内选择。types.ts:595–608 有 origin、actor 和 context，没有独立控制权字段 | 按定义和主体判定。连发的 continue/end 也属于选项，不按实体存活表过滤 |
| 终结技 | runtime.ts:320–356,553–575,1757–1761 在 running 或 waiting 时查询，检查预留、阶段与窗口。可暂停准备步骤或在相同 postAction ID 内连续排队 | 支持无窗入队、保留继续、恢复时重查，禁止在入队时预选未来目标 |
| decision、avTie | runtime.ts:578–609,1694–1697 多项观测依赖外部选择，精确同 AV 时提供自然行动 ID 并禁止终结技 | seeded 消化随机。未裁定的同 AV 分支不接受任意有利顺序 |
| 停止 | runtime.ts:1749–1755,1875–1879 与 scene.ts:272 区分首波清除、指定阶段到达、最终清除和战败 | 不继承 examples/wave-one.mjs:59 的成功退出集合。缺完整关卡目标时只能报告研究进度 |

`scripts/observed-frontier.mjs:5–18` 的前缀队列、分支预算和恢复键有复用价值。`scripts/search-observed.mjs:145–185,261–322,355–364` 固定操作并搜索观测匹配，涉及随机与同 AV 选择。直接移作产品求解会混淆控制权。脚本保留研究用途。`scripts/explore.mjs:4` 运行性质测试，不产生关卡胜利证明。

## E-02 · 已确认限制，检查点能读，不能直接恢复执行

runtime.ts:179–223,273–317,553–575 保存的检查点是 snapshot 和 view。挂起选择回调、帧栈、随机状态、通知、序号仍由 Runtime 持有。克隆公开快照没有这些私有执行信息。runtime.ts:396–432 的新实例重放是现有可复用恢复路径。对整份 Replay 直接截短 inputs 会留下原结束定位。

### 合成样本与测量

使用 Node v24.21.0、已构建 dist/headless/index.js，默认 `createScenarioDefinition('remembrance-black-echo-moc')`，seed 1、seeded、关闭敌方操控。调用 `scenarios/remembrance-black-echo-moc/functional.mjs:4–19` 的 play，未读私有录像。规则为 `remembrance-echo-7:df756082862a34d9:inputs-1-42a2fbdf47e10f7e`。117 条输入（skill 34、postAction 36、target 47，按输入关联窗口统计），61799 tick、20393 Trace、260 个检查点、164 条行动聚合，终态 victory。该脚本运行只说明合成配置有候选见证，机制覆盖和正式关卡条件需另验。

复现前缀可在仓库根以 Node ESM 运行以下内存脚本。第九次 advance 后尚未提交第九个输入。

```js
import { BattleRuntime as B, createScenarioDefinition as make } from './dist/headless/index.js'
import { play } from './scenarios/remembrance-black-echo-moc/functional.mjs'
import { deepStrictEqual } from 'node:assert'
const d = make('remembrance-black-echo-moc')
const b = new B(d, { seed: 1 })
let n = 0, p
play({
  advance() {
    const s = b.advance()
    if (n++ === 8) p = b.exportReplay()
    return s
  },
  ultimateOptions: () => b.ultimateOptions(),
  queueUltimate: (...args) => b.queueUltimate(...args),
  submit: (...args) => b.submit(...args)
})
const a = B.replay(d, p)
for (let i = 0; i < 5; i++) {
  const start = performance.now()
  const sibling = B.replay(d, p)
  console.log(performance.now() - start)
  deepStrictEqual(a.history(), sibling.history())
  deepStrictEqual(a.snapshot(), sibling.snapshot())
}
const sibling = B.replay(d, p)
const w = sibling.snapshot().window
sibling.submit(w.id, w.options[0].id)
sibling.advance()
deepStrictEqual(a.exportReplay(), p)
```

- 前缀停在 window:343、target、continue/end，tick 2482、Trace 921、检查点 16，JSON UTF-8 长度 3773 字节。
- 另一个进程以相同配置串行执行六轮，performance.now 分段计时，首轮预热。其余五轮各段中位数分别为 make(name) 32.515 ms、构造 B 9.332 ms、首次 advance 119.884 ms、actionHistory 0.788 ms、history 4.182 ms、inspectionCheckpoints 0.061 ms。均停在 window:61，含 4 个聚合行、152 条 Trace、4 个检查点。此处测得历史读取成本，未单独测出写入成本。
- 预热一次，复用同一已组装定义，仅计 B.replay。五次分别为 678.9、673.7、679.2、680.8、542.8 ms，中位数 678.9 ms。五次 Trace 和快照均一致，另一个兄弟提交首项并推进后，原分支导出仍与 p 一致。
- 同机有其他任务，样本未测全路径重建、峰值堆、跨配置共享和不同机器吞吐。单例未观察到污染不证明所有闭包安全。若实际预算仅数秒，按此样本反复回放每个兄弟会很快耗尽预算。Phase 5 先比较整条游走与窄束搜索，再决定是否需要专用执行检查点。

验收与预算建议见[求解设计](../design/solver-runtime.md)。
