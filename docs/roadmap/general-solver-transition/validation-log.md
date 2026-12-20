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

## Phase 1 · 本地验证

Windows，Node 24.21.0、pnpm 11.9.0，复用已安装的 Chromium。生产代码至 bba0866。依次执行工作流中的本地命令，未推送且未运行 Ubuntu/Node 22 的远程 CI。耗时受机器负载影响，不能直接从两轮耗时推断性能提升。

|项目|秒|结果|
|---|---:|---|
|pnpm typecheck|12.3|通过，含 Svelte|
|pnpm lint|4.8|通过|
|pnpm check:architecture|1.8|通过，无值循环、违规或未解析边|
|pnpm test|27.3|默认并发通过。Headless 构建、Node 1/1、Vitest 79 文件 752/752，含六场景、同版确定性、Replay、合法性、CLI|
|pnpm build:ui|1.6|通过|
|pnpm damage 三示例|各约 0.5|6480、220、676|
|pnpm check:assets|0.5|通过|
|pnpm test:browser 中间复跑|143.5|9/11。多代召唤失败于旧窗口号，欢愉失败于读取回放 7000 ms。漆黑残响长回放本次通过|
|pnpm test:browser 最终全量|约 162|10/11。多代召唤与欢愉均通过，F 的读取回放点击超时。默认 CI 未全通过|

### 诊断与修订

- 开发中首次默认测试 722/732。七项因误将独立运行名称与历史定义 ID 比较而失败，已将比较限定为养成与派生数据。欢愉门控调整后旧目标不合法，更新功能输入并复演。另两项为 opening、verification-cli 超时，最终默认并发复跑通过。中途未用导入和接口语法错误已修复。
- 首次浏览器 5/11，使用了门控迁移中间版本的 UI，出现已删除的 alliedUnits 引用及前后版本不一致。重新构建后这些问题消失。新规则旧路径中的 natural 选择已移除。F 保留原件，另存 functional-stable-av-1，同版严格重放。Q4 追击与恢复同时就绪的用例通过。Q5 调度与相关回放分批专项 90/90。
- 9/11 后两个浏览器用例按原设置单独复跑，欢愉通过。多代召唤在旧的 checkpoint:window:4544 处超时，改用同版回放的实际四忆灵、第二代与韧性锁定状态选检查点，保留全部 UI 断言。随后该用例曾在读取回放时触发基线已有的 7000 ms 超时。

### 长回放复核

- a438313 按当前规则从 Headless Replay 定位三个历史窗口，独立复核得到 3000、861、4312，不将这些数字写入测试。多代召唤临时诊断一次遇到整例 90 秒上限，最终原门槛全量运行通过。变更后的 e2e 文件通过 tsc --noEmit 和 ESLint。
- 最终全量仅 e2e/battle.spec.ts:448 的 F 用例读取回放超出 7000 ms，原设置单独重试亦超时。临时副本仅调整该按钮的诊断预算。1 个输入的观测包约 329 ms，117 输入的长包点击在 30000 ms 仍超时，失败快照已显示战斗胜利。该次未执行最后的重导出相等断言，不能算通过。临时副本已删除。此前 9/11 轮次的 F 在默认门槛通过，Headless 同版重放与不变量通过。
- 耗时随运行轮次明显波动。与 Phase 0 同属读取长回放超时，不能排除性能回退，也没有证据将其归因于特定模块。后续按原计划分开测量解析、同步 BattleRuntime.replay、视图重建与浏览器事件响应。不得降低合法性、同版验证或放宽正式超时。

### 数据生成与差分

按 [基线](baseline.md) 版本生成后再次生成并逐文件核对，最终再执行 node scripts/generate-player.mjs --check。技能 ae2924ad、属性 17dac5ae、差分向量 0f1a69ea、manifest abc7bde3（SHA-256 前八位）。完整产物摘要见 src/battle/data/player-manifest.json。两组独立合成向量对照 DB collectPropertyContributions、aggregatePropertyContributions、finalizePlayerStats，贡献明细、白值及汇总一致。五包 20 个配置使用原始养成字段重算贡献一致。未提交任何个人响应。

|本地样本序号|导入|解析|独立装配 full|阻断条目|
|---|---:|---:|---:|---|
|1|7|1|0|6 缺 Profile，1 缺光锥行为|
|2|1|0|0|1 缺 Profile|
|3|6|6|5|1 缺套装行为|
|4|8|6|5|2 缺 Profile，1 同时缺光锥及套装行为|
|共计|22|13|10|9 缺 Profile，3 缺生效装备行为|

序号按文件名排序，命令见[使用说明](phase-one.md)。full 反映该配置的单人装配检查；成队还需另查互斥、专属联动与环境。未做实机通关推断。

## Phase 2 本地验收

本地使用 Node 24.21.0、pnpm 11.9.0 和 Chromium。GitHub Actions 的 Node 22 作业未触发。

| 检查 | 结果 |
| --- | --- |
| `pnpm generate:stage --check` | 两次产物逐字节一致，SHA-256 `6b54dadc6256e7ffa4b8bc5f6bbd34ed091bedc81dc1941720f55de97da386fb` |
| `pnpm test` | Headless 构建、前沿回归 1/1、Vitest 83 文件 775/775 |
| `pnpm typecheck`、`pnpm lint` | 通过，Svelte 检查无错误或警告 |
| `pnpm check:architecture`、`pnpm check:assets` | 通过，无运行时循环、违规边或未解析依赖 |
| `pnpm build:ui`、三个 `pnpm damage` 示例 | 通过，Vite 报告大包体警告 |
| `pnpm test:browser` | 最后一轮 11/11，约 1.3 分钟。Scenario F 长 Replay 导入通过，Phase 1 的历史超时记录保留 |

新增用例覆盖同队换关、同关换队时敌方参数一致、Runtime 隔离、正常入波、共享宿主、独立活动等级、同种重复及多召唤源、阶段恢复和清波义务、单节点胜负与三类时限。六个配置都通过通用入口组装，固定种子与首个合法选项的冒烟运行抵达正常战败终态。该运行用于核对入口和结算，两个研究停止点另有定向覆盖。实际 StageID 的正式胜利能力按 [Phase 2 交付](phase-two.md) 所列证据边界判定。

### 普通 MoC 胜负裁定复验

- 节点目标、通用组装和六个历史场景的定向测试 24/24。流萤、黄泉和遐蝶的三场完整功能回归均返回 `won` 并清完两波。其他三个历史预设没有返回 `won`。
- 新增超过 30 轮后仍可胜利、最终清波与团灭同结算、未完成全部波次时团灭以及仅召唤物存活的回归。旧 Replay 的执行规则与版本身份保持兼容。
- 类型检查、lint、架构、UI 构建、产物生成和 Windows 检出字节检查通过。Chromium 11/11，长 Replay 导入通过。
- 首轮 Vitest 与 Chromium 并行运行时有三项 Vitest 超时。随后单独执行 `pnpm test --maxWorkers=2`，Headless 构建、前沿回归和 Vitest 83 文件 777/777 通过。测试时限保持原值。

## Phase 3 本地验收

在 Windows 使用 Node 24.21.0、pnpm 11.9.0 和 Chromium 执行工作流等价流程。GitHub Actions 使用 Node 22 和 Linux，本轮未启动该远程作业。

| 检查 | 结果 |
| --- | --- |
| `pnpm install --offline --frozen-lockfile` | 通过，锁文件及已安装依赖可用 |
| `pnpm typecheck`、`pnpm lint` | 通过，Svelte 检查无错误或警告 |
| `pnpm check:architecture` | 架构测试 4/4，无值循环、违规依赖或未解析路径 |
| `pnpm data:check`、`pnpm check:assets` | 通过，4 个节点、22 条敌方定义及生成资源一致。独立目录探针可拒绝损坏数据和无效 occurrence 引用 |
| `pnpm test --maxWorkers=2` | Headless 构建通过，Vitest 83 文件 778/778 |
| `pnpm build:ui`、三个 `pnpm damage` 示例 | 通过，Vite 仍报告大包体提示 |
| Chromium 安装检查及 `pnpm test:browser:smoke` | 通过，4/4 |
| `pnpm test:browser` | 完整套件首轮 9/11。遐蝶队四代忆灵及漆黑残响遐蝶队用例在点击「读取回放」时均触及 7 秒动作时限，首次定向复跑仍超时，最终定向复跑 2/2 |
| `pnpm test:research` | 合成见证搜索恢复 1/1 |
| `pnpm generate:player --check`、`pnpm generate:stage --check` | 读取锁定兄弟仓库数据复验，产物逐字节一致 |
| 文档与入口 | 检查 223 个 Markdown 文件的本地路径及 package 中的 Node 脚本入口。开发文档新增链接、锚点和 23 项项目命令已核对 |

语义定向回归 28/28。模块、角色目录及敌方显式关联定向回归 36/36。六个 Schema 3 Replay 版本指纹与 `a3e2e15` 构建逐字相同，保留场景仍验证同版重放及跨版本拒绝。899 个基线路径的职责与 Git 对象已核对，原始场景和研究证据清单的 SHA‑256 复算一致。

首次运行组合类型检查时，Windows 上的子进程以 `3221225477` 异常退出。拆分复跑 TypeScript 和 Svelte 均通过，随后原 `pnpm typecheck` 命令也通过。工具迁移中发现验证 CLI 的一个动态相对导入仍指向旧位置，修正后定向及全量测试通过。

历史浏览器对照使用临时目录从 `a3e2e15` 分别构建 UI 和 Headless，使用同一 Chromium 与原用例设置。漆黑残响遐蝶队用例在基线复现同一导入点击超时。四代忆灵用例在基线对照运行中通过，耗时 24.8 秒。随后当前版本两项定向复跑均通过，共 32.4 秒。两项用例均保留原断言和时限。
