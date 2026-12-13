# 审计基线 · 2026-12-13

起点 main，HEAD f7c1246eed707de4508af48da97362248d9ab21d，git status -sb 无本地改动。git diff aed4384..HEAD -- src 为空。git log 6abde574..HEAD 共 34 条。Windows，Node 24.21.0，pnpm 11.9.0。原片均在相邻 GameVideo 内。上一轮本地会话 01a26315-5ebc 可按 ordinal 核查用户消息，不分发会话或原图。

两套 4.7.0 数据锁定于 HSR-Database 7c14aacf、上游 957e082a，snapshot 7363a288、playerRuntime 56a22f8a、moc bc252956，完整 SHA 见 src/battle/data 下各自 provenance。A wave-one-11 截至首波清除，B remembrance-25 截至第二波首领第二阶段入场，Schema 2。下列为本次复跑。

|验证|结果|
|---|---|
|pnpm install --frozen-lockfile、typecheck、lint、test、build:headless、build:ui|全部退出 0，28 文件 273 项|
|pnpm damage examples/ 下 basic-damage.json、additional-damage.json、bleed.json|逐个退出 0|
|A、B --auto，种子 1，各自 --load 再 --out|均与首次导出逐字节相同|
|A 默认|86 一致、1 差异、30 未对齐，退出 1|
|A 指定敌技 40|90 一致、1 差异、26 随机相容，退出 1|
|B 指定敌技 256|31 一致、163 随机相容、1 证据不足，退出 0|
|B 原候选 strict|194 一致、0 差异、首次窗口能量证据不足，退出 2|

按[验收命令](../composable-runtime/acceptance-matrix.md)复现。B 候选使用 verify-scenario 的 --steer-enemies --replay .video-evidence/remembrance-v25-candidate.json --strict 加 --out-replay 和新路径，导出与原件 SHA256 均为 9a860ed0b60407d941c956a40057b11162ac758b561c0711fc73fc00b9a23。examples 的普通 --load 拒绝此候选，因其没有 enemy-steer-1。

## BUILD-001 · 两套再生成检查失败

分别执行下列命令，第二组将 archer 换为 remembrance。

```sh
node --experimental-transform-types scripts/extract-wave-one.mjs --scenario archer --check
node --experimental-transform-types scripts/audit/fixture.mjs --scenario archer --check
```

原命令均退出 1。独立诊断在内存执行同一生成器并比较全部路径，两套各仅 /provenance/databaseCommit 不同。相邻库 HEAD 已为 a577af4478d053fa1b71134076ffb5e4345e5b92。仅在内存替换该字段后字节一致，不能据此宣称原检查通过。保留完整校验，后续在锁定依赖环境运行，附路径级差异诊断。

## 证据约定

Confirmed 维护者明确答复，Observed 实机观测，Configured 配置事实，Derived 可复核推导，External 外部研究，Hypothesis 候选解释，Unknown 未知。代码位置依据起点提交。结论状态与证据等级分开。Critical 需广泛错误或状态损坏，High 需重要契约违背或显著合法路径影响，Medium 为具体局限或风险，Low 为局部成本。
