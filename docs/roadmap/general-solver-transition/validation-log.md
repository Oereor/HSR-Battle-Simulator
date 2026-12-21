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

## Phase 4 本地验收

2026-12-20 在 Windows、Node 24.21.0、pnpm 11.9.0 和本地 Chromium 执行。GitHub Actions 的 Linux / Node 22 作业未触发。输入均为已提交或即时生成的合成配置，未将真实 Enka、UID 或原始文件加入仓库。

|检查|结果|
|---|---|
|`pnpm install --offline --frozen-lockfile`|通过，锁文件和依赖可恢复|
|`pnpm typecheck`、`pnpm lint`|通过，Svelte 0 errors / 0 warnings。第三方声明使用 skipLibCheck，源码保持严格检查|
|`pnpm check:architecture`|4/4，153 模块、784 边，无运行时循环、违规依赖或未解析路径|
|`pnpm data:check`、`pnpm check:assets`|通过，4 个节点、22 条敌方定义及既有资产一致|
|`pnpm test --maxWorkers=2`|最终沙箱外全量 88 文件 812/812，67.01 秒。历史终结技隔离及投影定向回归 12/12，Inspector 定向 9/9|
|`pnpm build:ui`|通过，保留 Vite 大包体提示。主入口 1,684.46kB，battle 439.89kB，均为未压缩产物|
|三个 `pnpm damage` 示例|通过，最终伤害依次为 6480、220、676|
|`pnpm test:research`|1/1，合成搜索见证恢复及新 Replay 复验通过|
|`pnpm generate:player --check`、`pnpm generate:stage --check`|读取锁定上游后逐字节一致，stage 摘要仍为 6b54dadc6256e7ffa4b8bc5f6bbd34ed091bedc81dc1941720f55de97da386fb|
|Chromium 安装检查|`pnpm exec playwright install chromium --only-shell` 通过|
|浏览器 smoke|最终 5/5，41.5 秒，包括通用角色库完整配置流程|
|完整浏览器套件|最终 15/15，7.4 分钟。原 90 秒总用例拆分，原 7 秒动作时限保持，配置/回放/取消/播放/窄屏全部通过|

定向回归包含 Schema 4 新进程重建、正式 CLI、自定义队伍与站位、开场、胜败与暂停前缀、同窗多终结技、无窗终结技、随机证据及规则篡改、旧 Schema 3、F-01 自动行动和阶段、父子伤害唯一区间、双方归属、共享 HP、多属性、真伤、弹射重复、固定与排除统计、无伤害节点和过期任务隔离。

首次全量为 808/810。新增伤害输出测试在运行期间落盘，既有测试进程仍使用旧版 presentation 模块，导致两条新用例只读取到 target/amount。稳定源码定向 16/16，随后完整重跑 811/811。扩展 PlaybackDamage 必填字段时，一份手工夹具漏填 creditedDamage 触发 TypeScript 错误，补齐后类型检查通过。最终审查还修正历史视图从实时 Runtime 读取终结技能力的问题，新增回归确认历史只读已捕获的窗口能力。

最终源码全量首轮为 811/812，286.80 秒。既有 Inspector 多终结技测试仍要求历史开场保留禁用的实时终结技按钮，实际历史窗口没有这些未来能力，断言收到 undefined。修正为历史无可用终结技且开场不显示未来按钮，保留返回实时后同窗排入两名成员终结技及 Replay 输入位置检查。

Inspector 定向复跑 9/9，80.92 秒。随后沙箱内全量为 811/812，297.95 秒，唯一失败是既有 CLI 研究测试创建临时目录 junction 时收到 EPERM，发生于运行测试脚本之前。按环境权限要求申请沙箱外重跑原完整命令，测试源码、断言和时限保持不变。

获准后沙箱外完整重跑通过，Headless 构建成功，88 文件 812/812，67.01 秒。沙箱内外运行环境不同，此耗时不用于 Phase 4 性能收益比较。最终测试变更仅更新历史能力断言，生产源码与已通过的完整浏览器验收一致。11 份修改或新增文档的本地链接无缺失，`git diff --check` 通过。

浏览器首轮 smoke 3/4，历史测试仍预期实时目标按钮保留在历史视图，按统一历史状态契约改为检查无可用操作。配置用例首轮 1/2，修正 Bits Select 的 combobox 定位和观察区域与选择器同名导致的严格定位冲突后，早期配置定向 2/2。扩展失败保留会话和清空流程后的 smoke 首轮 3/5，旧“返回实时”定位同时匹配两个入口，另一个用例在恢复已打开的 Replay 抽屉后将其关闭。均为定位或测试流程问题，保留原断言语义，修正为范围限定及可见性检查。最终复跑结果见下文。

完整浏览器首轮为 12/14。完整浏览器首轮长遐蝶用例触及 90 秒总时限，超时截图显示异步重建为 90%。该用例原本串行完成参考生成、完整 UI 路径、导入和第二次 Headless 重建。将参考及历史索引移入共享 beforeAll，把完整手动路径与导入/历史/取消拆为独立用例。7 秒动作时限与 90 秒单用例时限保持原值，原断言语义保留，并增加取消候选后原 Replay 不变的检查。历史窗口中的操作使用已捕获状态显示并禁用，相关旧断言由“没有按钮”更新为“没有可用按钮”。

## Phase 4 长 Replay 性能调查

2026-12-20 在 Windows 10.0.26300、Node 24.21.0、Intel Core i9-14900HX、32 个逻辑处理器上测量。独立命令为 `node scripts/verification/benchmark-replay.mjs --input <replay.json>`，先构建 Headless。每种执行方式使用全新的子进程，运行时保留全部输入、位置和结束状态校验。性能命令独立于常规 CI。

原基线来自 `node examples/wave-one.mjs --scenario remembrance-moc --auto --out <replay.json>`。浏览器测试清除了 `test-results` 中的临时文件后，用同一命令在 `dist/phase4-benchmark` 重建样本。重建文件仍为 77,434 字节、119 条输入、46,994 ticks、16,669 条 Trace、283 个检查点和 183 条行动，得到 166 个观察节点及 2,116 次随机决策。

| 阶段或指标 | 改造前同步基线 | 当前同步 | 当前异步 |
| --- | --- | --- | --- |
| JSON 解析 | 1.248 ms | 1.265 ms | 1.188 ms |
| 配置解析与场景组装 | 55.136 ms | 56.237 ms | 56.757 ms |
| Runtime 重演及内部合法性、位置、结束校验 | 27,291.138 ms | 27,222.741 ms | 40,130.746 ms |
| 重导出输入与终点的额外深比较 | 未单列 | 25.317 ms | 24.020 ms |
| 完整 Trace 读取与克隆 | 未单列 | 1,024.654 ms | 947.307 ms |
| 随机证据投影 | 未单列 | 7.997 ms | 7.763 ms |
| 检查点摘要读取 | 1.036 ms | 1.190 ms | 1.340 ms |
| 完整行动历史投影 | 116.656 ms | 107.290 ms | 108.486 ms |
| 全部观察节点及伤害投影 | 未提供该能力 | 1,108.262 ms | 1,003.324 ms |
| 无新增事实时重复收取 | 未提供该能力 | 0.198 ms | 0.181 ms |
| 5 ms 定时器观察到的最大间隔 | 未测量 | 27,223.280 ms | 54.313 ms |
| 重演期间定时器回调与进度更新 | 未提供进度 | 1 / 0 | 2,195 / 2,244 |
| 测量末尾 JavaScript heap | 155.717 MiB | 228.414 MiB | 227.778 MiB |
| 进程 RSS 高水位 | 未测量 | 378.145 MiB | 377.410 MiB |

同步与异步的重导出输入、终态、随机证据、检查点、完整行动投影、观察节点和节点结果的摘要全部一致。终态摘要为 `301382584b7087a26b29c278d3ce482d8aebc7e3f984be8942dae59e2580174d`，随机证据摘要为 `e31b28a66d0516fa741c6432ee6492de310cb4319addc3cbd4b8adcb2da341d9`。摘要使用 SHA-256 比较同一运行的功能产物。

重演是主要耗时来源。异步分批推进显著缩短定时器阻塞，Windows 定时调度与让出执行会增加总耗时，当前没有同步吞吐提升的证据。观察投影的一次性全量收取仍约需 1 秒，主要成本与完整 Trace 克隆相近。增量收取和空收取优化可避免交互期间反复支付这一成本，较长 Replay 的初次投影仍存在同步停顿风险。

表中 heap 为保留 Trace、完整行动、随机证据和新增观察投影之后的样本值，包含性能工具同时保留的多个研究结构。旧基线没有同等投影，不能将两者直接解释为应用内存回归，也不能将此数值称为峰值 JavaScript heap。RSS 高水位属于整个进程。浏览器测量单独记录，Node 定时器结果不代替浏览器实测。

另外测量已提交的漆黑残响遐蝶队合成完整路径，46,927 字节、117 条输入、61,799 ticks、260 个检查点和 164 条行动。同步与异步重演分别为 32,923.554 ms 和 41,119.864 ms，最大定时器间隔分别为 32,924.008 ms 和 53.066 ms，全部产物摘要一致。该样本与原基线不同，不用于前后吞吐对比。其空收取优化前耗时为 11.237 / 1.934 ms，后续已将无新增检查点的完整快照复制移除。

首次性能命令虽然正常结束，但输出重定向到被浏览器测试清理的 `test-results`，结果文件丢失。随后使用标准输出捕获并重新测量。另一次跨命令使用系统 TEMP 时，受管理沙箱为每个命令分配不同临时目录，读取遇到 ENOENT，最终改用现有忽略目录 `dist/phase4-benchmark`。以上失败均未改动战斗规则或放宽校验。

### 浏览器长 Replay 测量

拆分后的导入用例在同一 Chromium 页面以 5ms 定时器记录主线程间隔，导入前开始计时，等待进度状态退出后记录耗时，再等待两个 requestAnimationFrame。该指标包含 Playwright 轮询及导入后的状态投影，不等同于浏览器 profiler 的纯渲染 CPU 时间。读取 Chromium 的非标准 performance.memory 作为当时 heap 样本。

定向运行的相同 remembrance-moc Replay 导入至断言结束为 38,179.7ms，后续两帧为 53.4ms，定时器执行 3,653 次，最大间隔 1,155ms，heap 样本 110.626MiB。这说明引擎分批重建期间保持调度，初次全量 Trace/展示投影仍有约 1 秒的同步阶段。该次结果在后续测试辅助函数误关 Replay 抽屉之前采集，核心导入与历史断言已通过，取消后的导出断言需要修正辅助函数再复跑。

定向配置复跑曾使用尚未完成重建的旧 UI 产物，新增“通用会话标题”断言未找到内容。随后明确先完成生产构建再开始浏览器验收。该标题空白也已在生产源码修正，并展示规范 Stage 身份。

最终完整套件中的长 Replay 用例已通过，导入至断言结束为 39,658.5ms，后续两帧为 50.3ms，定时器运行 3,792 次，最大间隔为 1,077.3ms，heap 样本为 103.951MiB，观察节点 166 个。导入、历史状态隔离、取消重建及取消后原 Replay 不变均通过。没有改造前同条件的浏览器渲染或 heap 样本，因此不作前后收益或峰值内存结论。

最终复跑先完成生产构建，再串行执行 smoke 5/5 与完整浏览器 15/15。完整手动路径、长回放导入与取消、阶段与波次历史、配置持久恢复、失败候选不覆盖、只读按钮与快捷键、逐命中和无伤害节点、播放中返回配置及重开、窄屏与键盘弹窗均通过。两个浏览器测试文件保留单 worker，避免与长重演争用造成结论混淆。

## Phase 4R.4 本地验收

验证使用 `aaa97e649d972d99c8c6c76979c68b9b7a0ca16d` 的生产构建。CI 对应命令在 Windows、Node 24.21.0 和 pnpm 11.9.0 上完整执行。GitHub Actions 配置使用 Ubuntu 和 Node 22，本轮未触发远端工作流。

- 锁定依赖安装、类型检查、Lint、架构检查、数据检查、资源检查、生产构建及 Chromium 安装均通过。
- `pnpm test --maxWorkers=4` 通过 88 个文件的 815 项测试。限制 Windows 验证的 worker 数量以减少本机资源竞争。
- 基础伤害、附加伤害和裂伤三个 CLI 样例均通过。`pnpm battle verify` 独立重建浏览器实战导出的 Schema 4 文件，结果为 `won`。
- Chromium smoke 通过 6 项。另有 3 项回归用例通过，覆盖 390 像素的配置和战场、键盘可用的配装弹窗、配置诊断、秘技、目标预览及主动历史回看。
- 独立完整通关用例从合成 Enka 文件开始，经配置、三项秘技、两波实战、第二波首领换阶段及胜利，最终在空角色库的新浏览器会话导入同一个实际下载的 Replay。播放、暂停、跳转以及终局一致性断言通过。已审阅 7 张实际运行截图。[流程记录与文件](phase-four-remediation.md#4r4-正式用户流程)

生产构建保留 Vite 的包体积提示，战场 chunk 约 504 kB，入口 chunk 约 1,684 kB，均为压缩前大小。

## Phase 5 本地验证

- 定向覆盖合法窗口控制、同窗终结技排入、无窗行动、兄弟分支恢复、取消、预算，以及累计 200 AV 仍然为两波 0T 的回归。切换轻量记录模式的前缀、Trace 和终态一致。
- `pnpm exec vitest run --maxWorkers=3` 通过 90 个文件、828 项测试。正式求解测试以合成场景验证选择不同分支能获得真实胜利，覆盖预算后恢复、Schema 4 新旧规则与同轴重演。
- Lint、TypeScript、Svelte、依赖图、资源和锁表数据检查通过。生产构建通过，Chromium smoke 7/7，另有实际求解 Replay 在干净会话导入、跳转胜利及操作轴比对 1/1。Vite 保留包体提示，Worker 约 1.34 MB，开始搜索时加载。
- 新 CLI 严格重建旧规则盲测 Replay，以及新规则最佳路线与黄泉队对照胜利。单节点预算、检查点恢复和 Windows 控制台取消通过。超时停滞保留了原始文件，恢复实验按墙钟正常退出。
- 真实配装性能、搜索资源、独立复验及可恢复候选见 [Phase 5 实验记录](phase-five-experiments.md)。

## Phase 5.1 验证与实机验收

- 战斗规则为 `endgame-node-3/stable-av-1/portable-1`。完整本地 CI 对应命令通过，Vitest 90 文件、847 项，Chromium smoke 7 项、追加浏览器回归 4 项；独立 CLI 和浏览器均复验实际 0T Replay。[检查与实验明细](phase-five-one.md)
- 2026-12-20 维护者确认已在游戏内复现交付流程并取得 0T，流程总体正确。实机伤害因 RNG 等因素存在差异，本次工作验收通过，Phase 5 的实机验收目标闭合。

## Phase 5.2 · 2026-12-21 本地验收

- Win32、Node 24.21.0、pnpm 11.9.0。冻结安装使用本地包缓存。TypeScript、Svelte 和 ESLint 检查通过。架构测试 4 项通过，运行时依赖无值循环、解析失败或违规。锁定数据和资产校验通过，涵盖 4 个节点、22 个敌方定义及 18 个角色形态的资产。
- `pnpm test --maxWorkers=2` 构建 Headless 后通过 91 个文件、868 项测试，涵盖六个功能预设和 Replay。首次并行验证遇到长场景超时。记录旧版与新版同机耗时后，将该长场景的上限调整到 120 秒，保留原有回放和阶段断言。独立前沿恢复测试通过。
- Web 生产构建和三份伤害 CLI 示例通过。Windows 使用已安装的 Playwright Chromium，在本地预览服务上执行全部 7 项 smoke，覆盖手动选技、自动行动、自由编队选关、浏览器求解与 Replay 交换。最终补搜 Replay 另行导入、播放、跳到胜利节点。浏览器证据为 `dist/phase5-2/final/browser-verification.json`。
- Phase 5.1 原件的五个 SHA-256 一致。旧规则严格重建 0T。新规则重投在第一代死龙 25% HP 的爪痕资格处停止。150 秒补搜获得两波 1T，CLI 与浏览器复验通过。[产物位置、规则身份及对照明细](phase-five-two.md)
