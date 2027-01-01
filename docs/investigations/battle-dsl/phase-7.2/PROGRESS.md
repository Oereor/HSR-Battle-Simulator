# 进度

- 7.2.0 基线 acdd6ac，工作树干净。Node 24.21.0 / pnpm 11.9.0。复核既有证据、调度、状态、装配、回放边界。
- 7.2.1 完成 AST、构造器、校验、冻结、纯求值、局部和持久变量。
- 7.2.2 完成解释器、实体和附加行为装配、Modifier 生命周期和两类事件响应。
- 7.2.3 完成请求扩展、跨波恢复、原目标回退、合成 A–G、重放和搜索对照。专项测试已执行。
- 7.2.4 完成终局标记、事件上下文、计数初值与资格撤销的回归。编译后通过包入口调用最小声明成功。

## 验收

|检查|结果|
|---|---|
|pnpm typecheck、pnpm lint|通过，Svelte 检查 0 错误 0 警告|
|pnpm check:architecture|通过，未发现值依赖循环、违规或未解析引用|
|pnpm data:check、pnpm check:assets|通过。4.7.0 与 4.8.0 数据校验成功|
|pnpm exec vitest run tests/unit/dsl|6 个文件 42 项通过|
|pnpm build|Headless 与 UI 构建均通过。最终版分别通过 pnpm test 的 build:headless 及 pnpm build:ui。Vite 有大于 500 kB 的分块提示|
|pnpm test:browser:smoke|8 项通过。首次运行无法访问 Playwright 缓存，释放端口后重跑成功|
|pnpm damage|basic-damage、additional-damage 和 bleed 三个示例通过|

首轮 pnpm test 通过 1,536 项。增加四个边界回归后，第二轮与其他检查并行，8 项旧测试超时，其余 1,532 项通过。未修改原测试、超时或断言。

最终代码独立运行 pnpm test 时有 6 项超时。使用 pnpm exec vitest run --maxWorkers=6 和 --maxWorkers=3 分别运行 120 个文件，两次均通过 1,539 / 1,540 项，仅 tests/integration/playback.test.ts 的 F-01 自动行动回放超过 30 秒。该文件单独运行一次 7 项全部通过，F-01 用时 4.433 秒，再次单跑 F-01 用时 30.557 秒并超时。尚未确认波动原因。所有用例均有通过记录，最终版未取得单次全绿的全量结果。
