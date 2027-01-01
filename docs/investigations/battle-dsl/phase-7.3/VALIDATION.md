# Phase 7.3 验收

基线 9225f455，Node 24.21.0，pnpm 11.9.0。最终运行版本为 DSL v2，dsl-runtime-2，常规 endgame-node-9，仲裁 arbitration-node-3。测试、构建与 CLI 从模拟器仓库根目录运行。

## 自动检查

|命令|结果|
|---|---|
|pnpm typecheck、pnpm lint、pnpm check:architecture|通过。Svelte 0 错误 0 警告，架构无违规或未解析依赖。新增验证脚本另跑 ESLint 通过|
|pnpm data:check、pnpm check:assets|通过。4.7.0、4.8.0 的生成数据均与各自来源相符|
|pnpm build|Headless 和 UI 构建通过。Vite 提示大分块|
|node node_modules/vitest/vitest.mjs run --maxWorkers=3|最终独立整套 **122 文件，1595/1595 通过**，78.03 秒。包含 DSL、角色与装备矩阵、六场景、合法性、不变量、属性测试、混装、Replay 和求解器|
|pnpm test:browser:smoke|8/8。首次测试结果已出但预览服务退出慢。最终使用当前构建的独立 Vite preview 和 PLAYWRIGHT_REUSE_SERVER=1，23.8 秒通过并关闭预览|
|pnpm damage examples/<文件>.json|basic-damage、additional-damage、bleed 分别退出 0。直接运行无参命令仅显示用法|

性能波动仍存在。中间版本并发整套有一次 F-01 超时。最终代码与其他工作并行时，两个 worker 下 1593/1595 通过，playback 的 F-01 和 verification-cli 的合法回放导出分别为 38.584 秒和 35.215 秒。两个文件以单 worker 串行复测 10/10，14.70 秒。最终独立整套通过。未放宽超时或删减断言。

## 双版本差分

预先用基线源代码执行 `node node_modules/typescript/bin/tsc -p tsconfig.build.json --outDir dist/phase73-base`。在新代码完成构建后运行 `node scripts/verification/compare-memory-dsl.mjs`。同一状态驱动策略，种子 1。两套构建各自重新装配并对新导出的 Replay 做严格复现。

|场景|结果|累计 AV|输入|对照事件|逐击|新规则指纹尾段|
|---|---|---:|---:|---:|---:|---|
|remembrance-moc|第二波 scenarioCompleted|316.05917501495423|119|3541|1771|e517b5704f4383c1|
|remembrance-black-echo-moc|第二波 victory|235.3680261126706|120|5054|2412|c41f4c493f3512d1|

原始对象比较均为 equivalent=false。旧版天空诗从技能表读取的 0.72 在新版本显式进入 Modifier.values。仅将基线同一实例补上对应技能行的值后，所有状态、事件和逐击比较均为 sameFacts=true，四次严格回放均通过。保留原始差异报告于 dist/compare73.log。

## 维护者实机轴与 Solver

```sh
node scripts/verification/compare-phase-five-rules.mjs dist/phase5-2/phase5-1-headless dist/phase5-1/final-boundaries/replay.json dist/phase73-final
node scripts/verification/verify-memory-prefix.mjs
```

迁移前用同一重投脚本加载独立基线构建，输出 dist/phase73-before。原规则严格复现两波 0T。新规则及基线均接受 51 条映射操作，新版生成的便携 Replay 含 52 条输入，含窗口推进。对两份 comparison.json 的 reapplied.divergence 整体深比较通过，详见 [行为差异](BEHAVIOR-DIFFS.md)。新规则在原轴第 55 条停止，未找到或宣称新的 0T。

验证脚本确认拒绝旧身份、严格重建本次前缀并逐字段核对重新导出的便携回放。使用该队伍的原配置做 frontier 搜索，深度 12、首轮 12 分支，7 条保存前缀逐条重建，核对决策上下文、执行备选操作并检查原会话未改变。再从序列化种子恢复至 18 分支，因预算正常结束。该验证检查回溯和分支隔离，不是全局最优性证明。
