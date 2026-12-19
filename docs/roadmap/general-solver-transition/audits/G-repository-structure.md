# G · 文件职责审计

[逐文件表](repository-inventory.tsv) 由 git ls-tree -rz --name-only 15fc7e0 生成，每路径一行，职责按目录、文件后缀和特殊入口分组。831 项不含本轮新文档。src 120（battle 73、app 33、cli 2、damage 7、stat 4、公共入口 1），public 231，tests 80，e2e 1，scripts 44，scenarios 20，docs 310，examples 8，recap 1，余 16 为根配置等。未跟踪的 .video-evidence 有逐帧证据和旧工作树，禁止纳入通用测试发现、自动清理或公开夹具。dist、test-results、包缓存由工具管理。

## G-01 · 已确认文档漂移

README.md 首段重点列三组配置，scene.ts:63–127 已有六项。docs/design/battle-runtime.md:150 的两个场景描述不能覆盖五个生成包。docs/architecture.md 的历史操作叙述及旧 P3-16 与当前控制器不一致，见 F-02。旧资料中的验收端点只对其版本有效。Phase 3 先补一张由注册表核对的能力表，首页只链接该表与使用步骤，版本化证据保留原文。

## G-02 · 已确认工具交叉依赖

- scripts/audit/graph.mjs 和 graph.test.mjs 进入 check:architecture，不能整目录归档。脚本解析 Svelte 和 TypeScript，覆盖源图，脚本、文档、锁文件的运行时路径仍须独立核对。
- package.json 的 test 先构建 Headless，再运行 observed-frontier.test.mjs 和 Vitest。observed-frontier.mjs 引用 search-checkpoint.mjs。verify-scenario.mjs 还导入 dist/headless/battle/presentation.js 与 cli/verification-exit.js。迁移前明确这些内部适配器的入口，不把所有研究依赖提升到公共 API。
- verify-elation-{accepted,envoy,prefix,resumed,salvo,wave-one} 与 diagnose-elation-* 共用 recorded-opening 和 search-checkpoint。提取共同的版本检查、前缀加载、终点断言和诊断格式，保留各自的情景参数。verify-elation-prefix 还依赖 search-verified-prefix，不能凭相似文件名删除。
- extract-video-frames 的 mjs、py 和 macos.swift 具有不同平台入口。统一清单和时间基输入，先用同一观测锚点核对解码差异。check-ui-replays.mjs 直接引用历史调查 JSON，必须随证据索引检查。recap/recap-hyacine-ica.json 和 scenarios 下 observations、operations、checks、report、video-evidence 均保留原件。
- UI 文字与资产生成继续归正式工具。把合法输入枚举、同版本重建和行动摘要作为产品能力，保留观察匹配、随机见证、摘要迁移和私有录像处理的研究身份。

对 scripts 顶层 mjs 文件名在其他跟踪的 md、ts、mjs 和 package.json 中做文本反查，均至少有一处提及。提及不能证明仍在执行。暂未找到可直接删除的文件。待确认退出正式路径的候选是旧版摘要核对、单次第二轮齐射诊断和手写场景分派，先保留研究入口及命令样例。Phase 3 的具体步骤见[布局](../design/repository-layout.md)。
