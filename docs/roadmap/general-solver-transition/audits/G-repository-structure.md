# G · 文件职责审计

## Phase 3 基线

[899 条逐路径清单](repository-inventory.tsv) 冻结在 Phase 2 交付提交 `a3e2e15`。使用 `git ls-tree -rz a3e2e15` 读取路径及 Git blob 标识，以 `git cat-file --batch` 读取相同对象的原始字节并计算 SHA-256。按 Git 树顺序保存一行一项，包含原基线的旧审计表本身。要复核内容迁移，按新路径重新计算原始字节摘要，并将内容修改与只移动路径分开核对。目录中的工作区换行转换与临时文件不进入取样。

| 类别 | 文件数 | 判定依据 |
| --- | ---: | --- |
| 1 · 正式工程 | 364 | 引擎、数值、单元与装备行为、配置装配、应用、发布入口、运行时产物和资源 |
| 2 · 开发与维护 | 169 | 数据工具、锁定配置、工程检查、验收、测试夹具、说明与规范 |
| 3 · 研究与证据 | 347 | 现有调查、实机记录、专项诊断、旧功能回放与历史研究 |
| 4 · 历史兼容 | 16 | 运行中的历史预设适配、版本化静态数据与有调用方的旧回放 |
| 5 · 已替代 | 3 | 已进入新阶段的交付说明，保留原版本范围 |
| 6 · 可移除 | 0 | 没有确认可直接删除的整个基线文件。明确的项目内合并候选见下表 |

基线有 `src` 136 项、`public` 231 项、`tests` 90 项、`e2e` 1 项、`scripts` 50 项、`scenarios` 21 项、`docs` 345 项、`examples` 8 项、`recap` 1 项，以及根配置和 CI 16 项。899 个 Git blob 标识均不同。分类先识别有特定入口约束的文件，再按目录及内容职责分配主用途。`src/app/research` 参与正式 UI，历史预设数据由兼容入口消费。`scenarios` 中仍运行的功能验证工具和由测试直接读取的历史 Replay 单列。逐帧私有证据及旧工作树位于 Git 忽略的 `.video-evidence`，本清单不读取其中的内容。`dist`、`test-results` 与包缓存由工具维护。

### 依赖与清理决定

| 审计面 | 当前证据 | 实施决定及验证 |
| --- | --- | --- |
| 通用组装与旧预设 | `src/battle/assemble.ts:7` 通过 `scene.ts` 取得验收预设。旧 Scene 的历史终态报告与 Replay 输入指纹的职责分开。 | 让验收预设调用通用组装。保留针对旧定义的 Replay 适配器及命令入口。用依赖反例、打包导出和固定回放校验边界。 |
| 专用敌方迁移桥 | `git grep -n legacyEnemyOccurrences a3e2e15 -- src tests` 只有定义与单测两处调用。`stage-battle.ts` 根据已提供的 occurrence 与显式关系绑定，旧预设还用自身版本化工厂。 | 单测使用显式 fixture 并继续断言代理池、阶段和召唤关系后，可移除生产中的旧关系推断。保留仍由历史预设调用的工厂。 |
| 执行顺序、生命周期及组合 | `scripts/audit/graph.mjs --check` 在基线记录 136 模块、692 条边、零值依赖环、零违规与零无法解析项。类型环独立报告。`tests/unit` 与 `tests/integration` 对行动序列、插入行动、阶段、关联、装备、实例和组装有直接断言。 | 保留这些行为断言，补通用装配向历史预设反向导入的反例。不要凭现有检查成功推断文件有调用者。 |
| 浏览器和完整功能路径 | `tests/integration/invariants.test.ts` 逐窗检查六个预设及终态。`acheron-moc.test.ts` 与 `break-moc.test.ts` 有跨进程整场重建，其中 Break 的 providers 断言独立验证 CLI 输出。`e2e/battle.spec.ts` 再走完整 UI 路径。 | 日常保留六预设 Headless 验收、CLI/Replay 专项检查和代表性交互 smoke。高成本的跨进程全检查点与全程浏览器验证可转到独立命令，继续保留独立断言。 |
| 临时目录的 CLI 负例 | `tests/integration/verification-cli.test.ts:35–44` 单独复制脚本、开战辅助和场景证据，并链接 `dist`。无共同见证、严格回放、输出冲突和 null 导入均有独立测试。 | 调整脚本路径时同步处理临时树中的真实依赖。研究搜索与正式失败语义分开验收，验证退出码和不会覆盖文件。 |
| 历史 Replay 原件 | `scenarios/remembrance-black-echo-moc/functional-stable-av-1.json` 由浏览器和 `tests/integration/remembrance-echo.test.ts` 动态读取，另一个 `functional.json` 是历史研究参照。 | 保留原件和摘要，测试同版回放与跨版本拒绝。保持 `dist/headless` CLI、内部验证模块路径、公共类型与导出以及 `dist/ui` 的使用契约。 |
| 研究与维护工具 | `search-observed.mjs` 与 `verify-elation-prefix.mjs` 把脚本及构建文件纳入研究缓存身份。`check-ui-replays` 对照历史迁移摘要，`ui-text-report` 检查全场景的模板覆盖和缺口，`check-elation-pam-ai` 核验锁定上游。 | 保留独立的研究用途。移动时区分研究缓存键和 Replay 指纹变化。`observed-frontier.test.mjs` 保护恢复与回放等价，不能只因专用搜索退出默认 CI 而丢弃。 |
| 数据生成、CI 和环境 | `generate:player` 与 `generate:stage` 的完整生成读取本地锁定的相邻仓库。常规 CI 的 checkout 只包含本仓库。`ui-assets --check` 可在本仓库运行。 | CI 对提交的静态产物和来源身份做离线一致性检查，完整生成在本地交付和上游更新时按 lock 重验。保持资产检查并验证第三方许可路径。 |
| 当前规范与历史资料 | README 开头只列部分历史场景。`docs/architecture.md`、早期设计稿与现行通用组装和 Replay 边界有时间差。 | 统一当前定位、开发命令、架构与机制规范，保留早期报告与原始观察，由历史索引注明版本、修正及覆盖范围。 |

## Phase 0 历史基线

旧逐文件审计以 `15fc7e0` 的 831 项为对象，可通过 `git show a3e2e15:docs/roadmap/general-solver-transition/audits/repository-inventory.tsv` 读取。以下为当时记录的发现。

## G-01 · 已确认文档漂移

README.md 首段重点列三组配置，scene.ts:63–127 已有六项。docs/design/battle-runtime.md:150 的两个场景描述不能覆盖五个生成包。docs/architecture.md 的历史操作叙述及旧 P3-16 与当前控制器不一致，见 F-02。旧资料中的验收端点只对其版本有效。Phase 3 先补一张由注册表核对的能力表，首页只链接该表与使用步骤，版本化证据保留原文。

## G-02 · 已确认工具交叉依赖

- scripts/audit/graph.mjs 和 graph.test.mjs 进入 check:architecture，不能整目录归档。脚本解析 Svelte 和 TypeScript，覆盖源图，脚本、文档、锁文件的运行时路径仍须独立核对。
- package.json 的 test 先构建 Headless，再运行 observed-frontier.test.mjs 和 Vitest。observed-frontier.mjs 引用 search-checkpoint.mjs。verify-scenario.mjs 还导入 dist/headless/battle/presentation.js 与 cli/verification-exit.js。迁移前明确这些内部适配器的入口，不把所有研究依赖提升到公共 API。
- verify-elation-{accepted,envoy,prefix,resumed,salvo,wave-one} 与 diagnose-elation-* 共用 recorded-opening 和 search-checkpoint。提取共同的版本检查、前缀加载、终点断言和诊断格式，保留各自的情景参数。verify-elation-prefix 还依赖 search-verified-prefix，不能凭相似文件名删除。
- extract-video-frames 的 mjs、py 和 macos.swift 具有不同平台入口。统一清单和时间基输入，先用同一观测锚点核对解码差异。check-ui-replays.mjs 直接引用历史调查 JSON，必须随证据索引检查。recap/recap-hyacine-ica.json 和 scenarios 下 observations、operations、checks、report、video-evidence 均保留原件。
- UI 文字与资产生成继续归正式工具。把合法输入枚举、同版本重建和行动摘要作为产品能力，保留观察匹配、随机见证、摘要迁移和私有录像处理的研究身份。

对 scripts 顶层 mjs 文件名在其他跟踪的 md、ts、mjs 和 package.json 中做文本反查，均至少有一处提及。提及不能证明仍在执行。暂未找到可直接删除的文件。待确认退出正式路径的候选是旧版摘要核对、单次第二轮齐射诊断和手写场景分派，先保留研究入口及命令样例。Phase 3 的具体步骤见[布局](../design/repository-layout.md)。
