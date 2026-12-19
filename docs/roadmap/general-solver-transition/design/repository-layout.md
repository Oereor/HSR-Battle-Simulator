# Phase 3 布局与迁移

|区域|归属与允许依赖|
|---|---|
|src/damage、stat、battle 核心|纯计算、状态、调度、合法性、回放。不得反向导入具体角色、网页或研究预设|
|src/battle/profiles|allies、enemies、equipment、环境按领域组织。依赖只读查询、行为契约、共享技能构造，不直接写状态|
|src/battle 下的解析与组合|加载锁定目录、工厂和配置，输出 BattleDefinition。配置模型不导入 UI|
|src/app、cli、未来求解模块|依赖同一 Headless 契约，UI 独有 Svelte 和图片映射。src/index 仅向外导出|
|scripts/data、scripts/verification|数据生成与资源检查、功能验证，各有独立入口。运行时只读产物|
|scripts/research、scenarios、recap|专项研究和历史证据。预设适配器调用正式配置接口，正式入口不依赖研究脚本|
|tests、e2e|按机制、实例、集成、浏览器分类，版本化功能夹具与私有录像隔离|

1. 在重排前记录 git 路径、导入边、CLI 帮助、工作目录假设及证据 SHA-256。标出动态读取、研究文档链接、锁文件内路径与第三方授权。不要覆盖同名历史输入。
2. 先补 graph 的违规样例，禁止 Headless 到 app、研究脚本和预设的值边，分开报告类型环。保留 app 复用 examples/basic-damage.json 的明确例外。沿用 pnpm check:architecture、test、check:assets、test:browser。资源生成仍走 ui:text、ui:assets。
3. 先抽共用数据生成，锁文件跟随生成工具。再按 G-02 归组研究脚本，旧命令用薄转发保留参数和退出码。建议新增 pnpm data:check、verify:scenario、research:prefix，后者不进日常 CI。将场景 functional 夹具与原始观测分开。迁移测试时确认 Vitest、Node、Playwright 均能发现原有用例。
4. 根 README 提供安装、离线导入、开始模拟、导出及已知限制。docs/architecture.md 作为开发入口，链接设计规格、规则身份、测试、维护手册和本路线。调查索引标明适用 revision、取代关系、证据位置和仍待裁定的问题。旧文档只加状态索引。
5. 每批单独提交。用 git diff --summary 核对重命名，比较哈希、引用与工作目录，检查链接和 CLI 示例，执行六场景同版回放及常规 CI。任一证据失配就停止该批迁移，保留旧入口。
