# 本地验证记录

基线 15fc7e0，Windows，Node v24.21.0，pnpm 11.9.0。复用已安装依赖与 Chromium，未升级依赖、未重新安装或运行远程 CI。工作流使用 Ubuntu 与 Node 22，此处仅复现其检查命令。耗时为本地墙钟近似值，多进程负载不同。

|命令|秒|结果|
|---|---:|---|
|pnpm typecheck|30.8|通过，Svelte 0 错误、0 警告|
|pnpm lint|26.5|通过|
|pnpm check:architecture|9.4|通过，violations 与 unresolved 均为空|
|pnpm test|155.6|失败。Headless 构建与 Node 测试通过，Vitest 71/74 文件，683/687 用例。当前项目失败缓存对应 cyrene-profile、opening、verification-cli，首轮只保留尾部，不能逐项判因|
|pnpm build:ui|8.0|通过，有分块大小及插件耗时提示|
|pnpm damage examples/basic-damage.json|2.3|通过，6480|
|pnpm damage examples/additional-damage.json|2.3|通过，220|
|pnpm damage examples/bleed.json|2.5|通过，676|
|pnpm check:assets|2.3|通过，18 角色、22 敌方、172 技能等|
|pnpm test:browser|291.7|8/11，通过以外三项均在读取回放时超时|

## 故障边界

- pnpm exec vitest run --maxWorkers=3 用时 132.2 秒，74 文件、687 测试全通过，未改断言或单测超时。再次执行默认 pnpm test 用时 125.1 秒，684/687 通过。opening.test.ts 的全注册开场、verification-cli.test.ts 的 CLI 重导出和 ui-catalog.test.ts 的激活参数投影均触发 5000 ms 超时。另跑 node --test scripts/observed-frontier.test.mjs 为 1/1。结果对并发敏感，不能认定默认 CI 通过，也未确认具体资源瓶颈。
- 再跑 pnpm test:browser 用时 275.1 秒，仍为 8/11。e2e/battle.spec.ts:182、351、407 的多代召唤、欢愉两波和漆黑残响回放均在 227、378、437 的读取回放超时。定位器已解析按钮并开始点击。复制临时诊断用例，仅将第 48 行 page.setDefaultTimeout 从 7000 改为 30000，以 Playwright 按三个起始行筛选运行，约 2 分钟，3/3 通过，临时副本已清理。该结果仅说明放宽时间预算后原断言可满足。Phase 4 分段测量解析、重演和视图更新，保留原门槛作为性能信号。

## 定向核对

- A 逐档装配覆盖 20 × 7 个候选，另验升格参数、关闭行迹、双实例首窗和 8006 技能等级。B 用四个本地样本做静态解析与上游差分，C 对照六预设和 22 个敌方条目。方法及复核位置见各报告。
- D–F 使用 F 当前合成回放，核对随机证据、兄弟分支和检查点完成顺序。未进行新实机录像或重跑全部历史见证。性能样本与限制见 E-02。
- 使用 TypeScript Compiler API 将 interfaces.md 四个 ts 代码块拼为虚拟 src/battle/phase-zero.ts，在 strict、NodeNext、ESNext、noEmit 下检查，该模块零诊断。只验证声明与现有类型可对接，不证明接口已经实现。

- 交付检查覆盖 31 个 Markdown/TSV 文件。相对文件链接可达，六表数据行分别为角色 18、敌方 22、装备 73、发现 22、文件 831、预设 6。逐表列数一致，文件清单以基线树为准。
