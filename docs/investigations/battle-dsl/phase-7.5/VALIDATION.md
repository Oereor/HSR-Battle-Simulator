# Phase 7.5 验收报告

迁移前在干净的 cc0a9661dc9ade5511e6060c910db8381b4e601d 上用 Node 24.21.0、pnpm 11.9.0 构建独立基线。阶段内保留锁定数据、历史 Replay、原始选择和所有既有超时。

## 检查结果

|检查|结果|
|---|---|
|pnpm typecheck、pnpm lint、pnpm check:architecture|通过，Svelte 零错误零警告，架构无违规或未解析依赖|
|pnpm data:check、pnpm check:assets|通过，4.7.0 的 4 个关卡 22 个敌方定义、4.8.0 的 3 个关卡 9 个敌方定义|
|pnpm build|Headless 和 UI 通过。Vite 提示部分分块大于 500 kB，最终主分块约 2.57 MB|
|node node_modules/vitest/vitest.mjs run --maxWorkers=3|134 文件、1897 项全部通过，73.02 秒。含六场景逐窗不变量、输入合法性、CLI、UI、Replay 和 Solver|
|Playwright test --grep @smoke|复用最终构建的本地预览，单 worker，8/8，14.5 秒。已停止预览|
|node dist/headless/cli/damage.js examples/ 下的 basic-damage、additional-damage、bleed 三个 JSON|均退出 0|

分批口径见 [矩阵](MIGRATION-MATRIX.md)。筛选测试互有重叠，不累加。首轮 7 文件 55 项。首次站位联测发现释放列表类型不匹配，修复后跨组 12 文件 136 项通过。统一决策状态转移及二动顺序后 13 文件 150 项通过。最终增加通用记录、事件目录和准备状态专项，dsl-enemy、enemy-dsl-catalog、hearse 合计 42 项通过。护盾联测 3 文件 30 项，新增 4 个增量组合和 1 个封顶回归。

## 六场景逐项比较

seed 1，checkpoints false。沿用 [Phase 7.4 输入策略](../phase-7.4/DIFFERENTIAL.md)，两端独立装配。比较逐窗合法选项、终结技、AI 推荐、队列、行动关系、资源、生命周期、HP、韧性、阶段、计数和 Modifier，按序对照实际输入、行动、事件、逐段伤害及随机决策。内部帧、任务路径和展示 ID 不要求跨版相同。以下为新版实际结果，AV 仅展示时舍入。记账伤害为 actionHistory.damage 合计。

|场景|窗口|行动|伤害段|决策|事件|记账伤害|终局 AV|终局|
|---|---:|---:|---:|---:|---:|---:|---:|---|
|archer-moc|78|87|168|215|1843|8136285.41|235.259793|waveCleared|
|remembrance-moc|119|173|1770|1893|8605|26374237.16|316.059175|scenarioCompleted|
|acheron-moc|190|261|928|1176|6069|51210401.58|671.014500|victory|
|break-moc|124|150|663|543|3332|36228871.19|598.497044|victory|
|elation-moc|55|101|1207|2260|5776|55944333.60|206.832504|victory|
|remembrance-black-echo-moc|120|161|2412|2497|12348|53888053.36|235.368026|victory|

- Archer、原记忆、击破、黑厄记忆四场无差异。Archer 的目标是首波清除，原记忆的目标是第二阶段入场。没有将这两场计作完整关卡通关。
- 黄泉的首个差异为 states/137/entities/13/counters/chargingAction 从 1 改为 0，转阶段不再残留上阶段准备标志。行动、输入、伤害、事件、决策和终局逐项一致。
- 欢愉首次状态变化为 states/7/entities/5/counters/extraActionTurn。events/420 新增二动入队，actions/25 改为 extraAction，hits/170 和 random/317 开始分流，choices/32 首次不同。旧版 53 窗、96 行动、1182 伤害段、2234 决策、5682 事件、记账伤害 56517685.66、终局 AV 195.232608。两版都在第 0 周期结束两波。原因见 [双动修正](BEHAVIOR-DIFFS.md)。
- 两版分别导出 JSON 并严格回放，再导出内容、完整历史及最终快照共 12/12 一致。向新版提交原身份 Replay 6/6 被拒绝。[原始摘要](DIFFERENTIAL.json) 保留身份、统计和每类首次差异。

## Portable Replay 与 Solver

每队从 acceptancePreset 的 configuration 取 seed 1，连续 4 次首个合法输入，JSON 往返、还原、重导出、拒绝旧身份。首次搜索 12 个分支，序列化恢复到 18，六组均因预算停止，unsupported 均为 0。按表中顺序验证前缀 6、7、6、7、7、5 个。Archer 与原记忆完整节点 30126122 如期报告亚婆离 STAGE_MECHANISM，只有 Solver 探针改用 30127122。常规六场保持原始关卡。

## 复核方法和环境记录

1. 在独立的基线目录用 node node_modules/typescript/bin/tsc -p tsconfig.build.json --outDir dist/75-baseline/headless 构建，将该 headless 目录置于候选项目的同一路径。候选先 pnpm build。
2. 对上表每个场景执行 node --jitless scripts/verification/compare-enemy-dsl.mjs 场景ID。输出 dist/75-场景ID-diff.json。比较器对任意差异都返回 1，黄泉与欢愉有预期差异，须阅读结果。未为这些差异添加跳过逻辑。
3. 执行 node scripts/verification/verify-enemy-prefixes.mjs，可选单个场景 ID。逐项调用既有 verify-memory-prefix.mjs。
4. Windows 上 Node 的独立差分进程曾无 JS 异常退出，返回 -1073741819 或 -1073741795，原因未定。受影响场景单独使用 --jitless 复核。pnpm 的联网更新检查有非阻断提示，本地依赖及锁定数据验证成功。浏览器最初因同步启动导致预览无响应，改为异步后又遇临时缓存 EPERM。最终将临时目录设在项目 dist，复用端口 4198 的 Vite 预览执行冒烟套件。没有放宽测试断言或超时。
