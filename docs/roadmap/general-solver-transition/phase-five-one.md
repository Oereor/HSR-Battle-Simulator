# Phase 5.1 · 战斗正确性及求解

## 验收通过 · 2026-12-20

维护者已在游戏内成功复现交付流程，确认取得 0T，并明确本次工作验收通过。实机伤害受 RNG 等因素影响存在差异，维护者确认流程总体正确。Phase 5.1 完成，Phase 5 的 0T 实机验收目标闭合。

按上游配置追踪两波事件和四组忆师／忆灵，再修复可证偏差并验证新旧规则。审计和实机裁定见 [战斗语义报告](../../investigations/phase-five-one-battle-semantics.md)。历史 Phase 5 结果见 [原跑分](phase-five-experiments.md)。

|工作项|进度与入口|
|---|---|
|上游证据、养成与两波|已定位初始授予、定量减伤、回能、敌方继承、共血及主要跨实体分支，余项见审计报告。|
|运行时与 Profiles|连携、溢出、荣耀、资源及伤害归属、天谴之矛受击对象已修复并有运行时回归。|
|历史对照|旧候选已用 `dist/phase5-1/old-headless` 严格重建。原文件在 `dist/phase5-benchmark-fixed/rollout`。|
|新版验证与实验|独立求解找到 0T，已通过 Runtime、CLI、浏览器复验和维护者实机验收。|

## 执行入口

```sh
pnpm build
node scripts/verification/prepare-solver-benchmark.mjs dist/phase5-1
pnpm battle solve dist/phase5-1/configuration.json --options dist/phase5-1/boundaries.options.json --out dist/phase5-1/final-boundaries
node scripts/verification/compare-phase-five-rules.mjs dist/phase5-1/old-headless dist/phase5-benchmark-fixed/rollout/replay.json dist/phase5-1/compare dist/phase5-1/final-boundaries/replay.json
```

旧构建从 `e463148` 生成至独立目录。当前版本只接受同身份的严格回放和搜索恢复。首次对照固定种子 `1`，重投旧主动输入按波次、来源、技能、时点及目标匹配，自动机会按当前规则合法推进。检查点给出各行动后的状态，Trace 给出具体破甲和阶段事件。独立搜索允许探索本地配置支持的秘技和开战方式。

## 修复前后对照

|实验|第一波 AV|首领二阶段累计 AV|首破泰坦累计 AV|第二波 AV / 结果|
|---|---:|---:|---:|---|
|旧规则严格重演|84.8971|189.7628|235.3680，遐蝶战技|157.2987 · 1T 胜利 · 累计 242.1957 AV|
|新规则按原操作重投|84.8971|189.7628|停止时盾余 3 层|匹配前 85 条操作，累计 221.0552 AV 停在昔涟强化普攻选目标|
|新规则独立搜索|93.2401|198.1059|242.0233，遐蝶战技|148.7832 · 0T 胜利 · 累计 242.0233 AV|

重投旧轴时，风堇战技后小伊卡由旧轴的 1 层改为与风堇同为 2 层。随后新召死龙继承遐蝶的 2 层。至累计 197.7503 AV 的同一检查点，旧盾余 7 层，新盾余 3 层。弹射第 1947 个随机决策的抽样值仍相同，合法目标池从 5 个缩至 4 个。到下一次昔涟强化普攻，旧轴的魂魄目标已消失，无法再合法提交。重投停止时第二阶段主生命池剩 6,739,996.85 HP，另有一只魂魄剩 169,197.02 HP，减伤仍在。对照明细为 `dist/phase5-1/compare/comparison.json`。

独立搜索旧轴未参与。战斗种子 `1`，搜索种子 `931567`，开启秘技搜索，混合策略与边界采样。墙钟预算 600 秒，设置 50,000 节点、100,000 分支、深度 340、前沿 48、前缀 16 MB、32 次初始试跑。实际 269.70 秒，3,508 节点、3,527 分支、617 次剪枝，诊断中的不支持分支为 0，保留 47 个当前规则前缀。首次破甲发生在胜利同一 AV，前后对照说明效果和状态有变化，独立路线的首破时点也受不同操作影响。

## 实机操作交付

文件位于 `dist/phase5-1/final-boundaries`。

- `replay.json` 是可直接导入的 Schema 4 Replay，包含 92 个玩家输入。浏览器已打开 150 个只读观察节点，末节点为第二波二阶段、0 轮、累计 AV 242.02。
- `operation-axis.txt` 逐步列出中文操作、选中目标和终结技排入时机。队伍顺序为遐蝶、长夜月、风堇、昔涟。秘技顺序为长夜月 → 昔涟 → 风堇 → 遐蝶，最后用遐蝶普通场景攻击开战。
- `actual-targets.md` 列出技能主目标与实际命中，包含自动伤害和逐段弹射。对实机抄轴，优先按波次、当前角色、技能和动作先后定位。
- `report.json`、`independent-verification.json`、`cli-verified.json`、`browser-verification.json` 和 `stability.json` 保存预算与复验证据。

第二波距 150 AV 边界仅 **1.2168 AV**。种子 2、3、5 都重演完第一波，在累计 184.0122 AV 的第二波操作序列分歧。原轴要求在风堇战技中排入风堇终结技，三次重投推进到昔涟技能窗口时该终结技才成为可用选项。当前轴具有随机敏感性，维护者已在实机完成 0T 复现。

## CI 和手动工作流

- Node 24.21.0、pnpm 11.9.0。冻结安装、类型检查、ESLint、架构、生成数据、资产、Headless 与 Web 构建、三份伤害 CLI 示例通过。Vitest 90 文件、847 项通过。
- Chromium 上的 7 项 CI smoke 和 4 项追加浏览器用例通过，涵盖手动完整推进、自动行动、目标与伤害、历史节点、资源及 Replay 交换。Windows 沙箱内系统 Edge 启动被拒，使用本地 Playwright Chromium 在获准的本机环境完成测试。新 0T Replay 也单独导入并走至终点。
- 原始 Phase 5 Replay 和历史实机夹具完整保留。跨版本拒绝与同版本严格重建均测试通过。
