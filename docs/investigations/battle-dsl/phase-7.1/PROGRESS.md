# Phase 7.1 进度

基线 71a93f8，锁定上游 dde48a7，启动时两仓干净。沿用 Phase 7.0 索引。已保存 OBS-701 至 704，取消重复实测。A/B/C 分别维护 progress 下的记录。

## 集成验证

- 已保存 OBS-705/706 与 OBS-707，更新跨角色和赐福结论。A2 新增 10 项，B 新增 5 项，C 新增 5 项，真我之诗新增 2 项。A/B/C 独立复现见 [A](progress/A.md)、[B](progress/B.md)、[C](progress/C.md)。
- SIM-W1 首次以合成 skillUse 代替实际行动完成，没有发布 skillEnded，计数停在 2，两组均未排队。改用直接设置故事阈值与真实入场回调隔离待验证变量，2/2 通过。C 路径集成后追加挂起追击重选，单文件 5/5 通过。
- Node v24.21.0，Vitest 4.1.12。计划期七文件 99 项通过。本轮以下命令顺序执行，类型检查、四文件 ESLint、构建均退出 0，最终 10 文件 121/121 通过。未运行完整 CI、历史私有路线或全部 UI 测试。

```powershell
node node_modules/typescript/bin/tsc --noEmit
node node_modules/eslint/bin/eslint.js tests/unit/phase-seven-one-*.test.ts tests/unit/cyrene-profile.test.ts
node node_modules/typescript/bin/tsc -p tsconfig.build.json
node node_modules/vitest/vitest.mjs run tests/unit/phase-seven-one-scheduling.test.ts tests/unit/phase-seven-one-modifier.test.ts tests/unit/phase-seven-one-random.test.ts tests/unit/cyrene-profile.test.ts tests/unit/battle-runtime.test.ts tests/unit/battle-scheduler.test.ts tests/unit/shield-stacking.test.ts tests/unit/solver-driver.test.ts tests/integration/portable-replay.test.ts tests/integration/phase-six-four.test.ts --maxWorkers=2
```

src/battle/assemble.ts:40–62 按场景选择 endgame-node-8 或 arbitration-node-2，按阵容附加 -profiles-6.4，后缀 /stable-av-1/portable-1。保留完整 BattleIdentity 与 lcg32-1664525-1013904223-1。Portable Schema 4 和内部合成 Replay Schema 3 分开验证。未改历史样本。
