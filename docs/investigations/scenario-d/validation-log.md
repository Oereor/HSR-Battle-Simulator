# 验证记录

基线 Node 24.21.0，pnpm 11.9.0。pnpm test 包含 build:headless，47 文件 460 项通过。未完成新场景验收。

初版 node scripts/verify-scenario.mjs acheron-moc --functional 种子 1，163 输入，584.438079 AV，两波胜利，完整轨迹和状态可回放。初轮 pnpm install --frozen-lockfile、typecheck、lint 通过。pnpm test 497/499，两个旧测试需要补 D 操作和更新注册人数。

## 最终验收 · 2026-12-15

|本地验证|结果|
|---|---|
|pnpm install --frozen-lockfile、pnpm typecheck、pnpm lint|通过。Svelte 0 错误、0 警告|
|数据再生成 --scenario acheron --check|通过。Database 固定为 7c14aacf，见提取锁|
|pnpm test --maxWorkers=2|55 文件、529 项全部通过，含 Headless 构建、功能回放、分支中断恢复、严格重放与篡改拒绝|
|pnpm build|Headless、UI 通过。Vite 提示分块大于 500 kB|
|三个 pnpm damage 示例|basic-damage、additional-damage、bleed 均退出 0|
|pnpm check:assets|14 角色、16 敌人、9 光锥、134 技能、7 属性、9 命途、27 属性图标。原生状态图标 0，使用回退|
|node scripts/check-ui-replays.mjs|既有三场 320 输入、25680 事件、697 检查点与迁移后基线一致|
|pnpm test:browser|Chromium 8 项通过，用时 2 分钟，最终截图见 [UI](mechanics/ui.md)|
|git diff --check|通过。Windows 行尾转换有提示。见证和搜索脚本固定 LF|
|新场景 --branches 7 --strict --out-witness 与独立 --replay --strict|均通过。完整 history 和最终 snapshot 哈希相同，325 项检查、4 轮、victory|

最初两项旧测试因注册数量与新操作映射失败，已补齐。末次数据提取补录蓄力技能 DelayRatio 后，更新了 D 的两种输入指纹。重跑时旧波次回放 18.263 秒、24 种站位测试 6.011 秒，分别超过 15 秒和 5 秒。仅将这两项运行时限调整到 60 秒、30 秒。保留全部伤害、历史、顺序、快照和精度断言。上述为本机执行记录，未触发远程 CI。

## 四场景

|场景|功能检查|既有或新增录像验收|
|---|---|---|
|archer-moc|78 输入，waveCleared|--steer-enemies --branches 40，90 一致、26 仅单项相容、1 旧差异 a-ica-first-skill-total。未签发全局见证|
|remembrance-moc|118 输入，scenarioCompleted|remembrance-v32-opening-schema3，194 一致、1 证据不足|
|break-moc|124 输入，两波胜利，598.497044 AV|break-v3-opening-schema3，98 一致、1 证据不足|
|acheron-moc|207 输入，两波胜利，733.589573 AV|1236 输入的同一条见证，566.761688 AV，两波胜利。见 [报告](video-verification/report.json)|

前三场回放变更有单独的 [基线调查](mechanics/regression.md)。录像与 UI 种子回放使用不同输入，旧弓队差异没有通过重写观察或放宽容差消除。
