# Phase 7.3.1 验收

从模拟器仓库根目录执行。基线 `a9071e0`。最终默认时限下全仓有一项超时，未改动测试预算、断言或历史回放。

|命令或入口|实际结果|
|---|---|
|pnpm typecheck、pnpm lint、pnpm check:architecture|通过。Svelte 零错误、零警告。架构零违规，无未解析依赖。首次 lint 发现 break.ts 未使用的局部变量，清理后复跑通过|
|pnpm data:check、pnpm check:assets|通过。验证了 4.7.0 和 4.8.0 数据及资源|
|pnpm build|Headless 与 UI 构建通过。Vite 提示部分分块超过 500 kB|
|node node_modules/vitest/vitest.mjs run --maxWorkers=3|最后一次 124/125 文件、1712/1713 项通过，228.22 秒。三次整套唯一失败均为 F-01|
|pnpm test:browser:smoke|8/8，14.4 秒。首次系统临时目录缓存写入 EPERM，获准在沙箱外使用构建后的本地 Vite 预览和 PLAYWRIGHT_REUSE_SERVER=1 重跑通过，预览已停止|
|pnpm damage examples/<文件>.json|basic-damage、additional-damage、bleed 均退出 0|
|git diff --check|通过，工作区有 Git 行尾转换提示|

专项结果有重叠，不相加。属性 7 文件 56 项、护盾相关 17 文件 256 项、装备 9 文件 437 项通过。伤害聚合合成测试覆盖条件过滤、独立易伤、减防、非法声明、身份和严格回放。全套包含角色、DSL、属性测试、合法性、CLI 和 Solver。invariants.test.ts 遍历 battleScenarios，从开场逐窗检查至终局，覆盖 archer-moc、remembrance-moc、break-moc、acheron-moc、remembrance-black-echo-moc 和 elation-moc。

## Replay 与 Solver

只读取 Phase 7.3 归档的 configuration，用当前 assemble 构建运行时。连续四个窗口各选首个合法选项，再 advance 并导出到 dist/731-new-replay.json。执行

```sh
node scripts/verification/verify-memory-prefix.mjs dist/phase73-final/reapplied-replay.json dist/731-new-replay.json
```

旧身份拒绝，当前 endgame-node-10/stable-av-1/portable-1 严格还原并重新导出相等。首次搜索 12 分支，保存 7 个前缀。逐一重放、校验上下文和合法候选、执行替代动作后原 Replay 不变。以序列化前缀恢复后搜索到 18 分支，前缀原件不变。两轮均因分支预算结束，unsupported 为 0。未尝试修复历史 0T 轴。

## F-01 计时与对照

三次整套分别耗时 36.622、37.287、36.245 秒的 F-01 均超过 30 秒。单独执行 `node node_modules/vitest/vitest.mjs run tests/integration/playback.test.ts --maxWorkers=1` 仍超时，单文件 6/7。线程池和沙箱外复跑也超时。命令行全局 testTimeout 不覆盖用例自身的显式时限。

另用 git archive 提取 a9071e0 的 src、package.json 和两个 tsconfig 至 dist/731-baseline，独立编译。诊断脚本从 tests/fixtures/black-echo-phase.ts 与 tests/integration/playback.test.ts 提取 reachBlackEchoPhase 和 F-01 完整断言体，经 TypeScript 转译后用 Vitest expect 在两套 Headless 构建依次执行。未写回源测试。

|构建|断言体耗时|播放节点|独立伤害 ID|总伤害|
|---|---:|---:|---:|---:|
|a9071e0|34.407 秒|115|1611|31245803.38610205|
|当前|33.253 秒|115|1611|31245803.38610205|

两次所有断言通过，包含倒序读取检查点后 Replay 不变。基线在本机同样超过时限，未观察到异常循环或该用例结果差异。诊断不代替原时限下的 Vitest 通过记录。
