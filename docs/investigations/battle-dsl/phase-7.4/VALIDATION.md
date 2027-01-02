# Phase 7.4 最终验收

基线 3e17059，Node 24.21.0、pnpm 11.9.0。未更改上游锁定数据、历史 Replay、原测试超时或正确性标准。

## 仓库检查

|命令|结果|
|---|---|
|pnpm typecheck、pnpm lint、pnpm check:architecture|通过。Svelte 零错误零警告，架构无违规或未解析依赖|
|pnpm data:check、pnpm check:assets|通过。保留 4.7.0 与 4.8.0 数据|
|pnpm build|Headless 与 UI 通过。Vite 仍有大于 500 kB 的分块提示|
|node node_modules/vitest/vitest.mjs run --maxWorkers=3|131 文件、1852 项全部通过，77.75 秒。含六场景逐窗不变量、合法性、Phase 6、CLI、Replay、Solver 和 [F-01](F-01.md)|
|pnpm test:browser:smoke|8/8，23.3 秒。自动拉起预览的进程未正常结束，使用 PLAYWRIGHT_REUSE_SERVER=1 复用最终构建的本地预览独立重跑，通过后停止预览|
|pnpm damage examples/下的 basic-damage、additional-damage、bleed 三个 JSON|均退出 0|

## 分批验收

|批次|新增角色机制 / 注册项|新增光锥 / 动态档|批次筛选通过项数|关键集成|
|---|---|---|---|---|
|[7.4.1](7.4.1.md)|4 / 5|4 / 5|118|Archer、记忆主与昔涟|
|[7.4.2](7.4.2.md)|4 / 4|4 / 2|136|黄泉、浮元、额外星魂|
|[7.4.3](7.4.3.md)|4 / 4|4 / 3|94|击破与超击破|
|[7.4.4](7.4.4.md)|4 / 4|4 / 0|67|Phase 6.4 混沌与仲裁，另有大地之诗 4 项|
|[7.4.5](7.4.5.md)|4 / 4|4 / 4|73|欢愉队与中立阿哈|
|[7.4.6](7.4.6.md)|1 / 1|1 / 0|143|希儿、Phase 6.1 与 6.2、全注册表|

筛选项目互有重叠。加上原记忆队后共 26 个注册项、25 套角色机制、25 张光锥、20 个动态档和 30 个静态档。具体范围见 [矩阵](MIGRATION-MATRIX.md)。

- player-dsl-catalog 校验两套锁定养成表、正式角色目录和 JSON 声明逐项一致，检查关联实体和中立阿哈的输入身份。
- phase-six-two 检查所有注册形态的 E0–E6 装配。phase-seven-four-progression 52 项包含满级技能增级行和 E6 分别禁用三项行迹后的行动。专项覆盖黄泉 130801 和 [大地之诗](7.4.4-AUDIT.md)。未穷举所有队伍与养成组合。
- [装备](EQUIPMENT.md) 最终专项 485 项通过，包含 S1–S5、命途资格、输入身份、门槛及静态去重。
- dsl-rules、dsl-player-records、dsl-v2-extensions 共 43 项覆盖通用表达式、记录和装配。

## 差分与搜索

[固定六场景差分](DIFFERENTIAL.md) 按 seed 1 对照 3e17059。校验同版本严格还原和跨版本拒绝，旧版输入身份保持不变。

另取每队 acceptancePreset 的 configuration，seed 1，每窗选首个合法项，提交 4 次后导出 Portable Replay。Archer 和原记忆队的 30126122 在完整装配时返回 STAGE_MECHANISM，原因是亚婆离第二阶段未支持。这两队仅在 Solver 探针中改用 30127122，原验收场景仍按既定范围差分。其他四队保持原预设关卡。

用 scripts/verification/verify-memory-prefix.mjs 对照旧身份与新 Replay。六队均严格还原并重导出一致。首次 frontier 各 12 分支，序列化后分别恢复至 18 分支，均因预算停止，unsupported 为 0。逐一还原前缀并检查下一次决策上下文与替代操作，分支执行后原 Replay 和前缀不变。

|队伍|保存及校验的前缀数|
|---|---:|
|Archer|6|
|记忆|7|
|黄泉|6|
|击破|7|
|欢愉|7|
|黑厄记忆|5|
