Darwin arm64，Node 26.5.0，pnpm 11.9.0。日志位于 .video-evidence/hardening。

## 0
pnpm install --frozen-lockfile、typecheck、lint、build、build:headless、build:ui、check:assets、test 全通过（55 文件 529 项）。test:browser 沙箱端口 EPERM，授权后默认缺 Chromium 1234，改用 CHROMIUM_PATH 指定已有 1243。
四队 examples/wave-one.mjs --scenario ID --auto --out 导出，再用 BattleRuntime.replay 计算 verification/base.txt，依次为终局、输入和轨迹条数、Replay、history、完整检查点数组、终局 JSON SHA256。
scripts/check-ui-replays.mjs 通过。verify-scenario.mjs --functional C/D 通过，D --strict --branches 7 和 --strict --replay 历史见证通过。初探 --json --branches 7 的 A/B/C 分别退出 1/2/2，另按历史预算验证。pnpm damage 五个伤害样例通过，observation-template 是观测模板，作为伤害请求正确拒绝。

CHROMIUM_PATH 1243 重跑基线 8/8。pnpm exec vitest run tests/mortenax-blade.test.ts 初次发现额外战技测试也依赖回满，显式补 5 后 16/16。D --functional seed 1 从 207 输入 AV 733.59 变为 193 输入 AV 688.23，均两波胜利。--strict --branches 7 首次差异 2731 帧，--resume 再搜 64 分支未解决。追踪旧输入，首大后不再生成仅因刃满能出现的窗口，浮元随机提示与状态检查偏移。未改观测。
D 严格搜索 --branches 7 首条路径成功，--strict --replay 独立复核同 SHA。55 个继续映射至行动检查点，1182 输入，1183 次随机裁定，325 约束，282 战斗帧，4 轮 AV 566.761688。观测含充能，无直接普通能量或储能，后者依赖裁定和合成反例。
tests/acheron.test.ts 修复前 2 失败，修复后 9 通过。清理插入行动锁改变提交 revision，重新生成本轮临时见证，仍匹配 325 项。
全量首次 535/536，历史提示太早命中使前沿恢复测试失去反例。改为仅在首次消失窗口之后参考旧随机排序。--strict --branches 7 重得同一见证，保留前六条剪枝路径。
3 定向四文件 36/36。4 pnpm build:headless 后四队逐条重放，diff pre-refactor.txt 与重构后四组哈希无差异。
D seed 1 每次优先首个终结技、否则首项，177 输入后曾 blocked Inactive modifier holder lingsha。修复后 185 输入正常 defeat。hearse 5/5。重新生成最终 D 见证，新增 compute 改变 tick，终局哈希不变。
pnpm test:properties 6/6，矩阵 15/15，完整场景 4/4。初次控制反例未等开场提交，现等待显式窗口；遐蝶和长夜月均为零费。
8–9 浏览器新增刃首开结界后按钮不可用断言，CHROMIUM_PATH 1243，8/8。四队终点与最终哈希见 verification/final.txt。
P1-20 runtime.random 的 seeded 和单候选不经过 open，重复或空 ID 可产生含混轨迹。已统一入口校验并拒绝无效概率；两个模式均在记录前停机，battle-runtime 27/27。
复现四组 SHA256 可用 node scripts/audit/replay-digests.mjs DIR。已对最终导出执行，diff 无差异。

## 最终复核

- pnpm install --frozen-lockfile、typecheck、lint、build、build:headless、build:ui、check:assets 成功。Vite 仍给出大分块提示。最终 pnpm test 59 文件 567/567，pnpm test:browser 8/8。浏览器系手动指定本机已装的 Chromium headless shell 1243。
- pnpm audit:architecture、check:architecture（含 3 个故意违规/解析用例）、test:invariants（19）、test:properties（6）、test:explore（6）通过。seed 150703，常规每队 5 条、最多 32 步，本地每队 20 条、最多 100 步，另含固定前缀与独立支付模型。无未归档的性质失败。
- pnpm damage examples 下 basic-damage、additional-damage、bleed、super-break、elation 五个 JSON 成功。四场景 auto 导出成功，check-ui-replays.mjs 旧三队全轨迹与检查点校验通过。C/D --functional 均成功。verify-scenario.mjs 使用 --json --branches 7 的 A/B/C 探索仍分别退出 1/2/2，D 成功。详细口径见 report.md。
- Node 26.5.0 不接受 --experimental-transform-types，strip-only 也不支持参数属性。改用本地 Node 24.19.0。TurnBasedGameData 957e082a 与 Database 对象 7c14aacf 在场。D 原件 LF SHA 607e6b06… 和原 CRLF 锁 cb781737… 不同，严格字节 --check 如期拒绝。仅在内存恢复 CRLF 后 SHA 相同。采用下列等价验证，两份均通过，未改输入、锁或生成数据。

```sh
node --experimental-transform-types scripts/extract-wave-one.mjs --scenario acheron --input static/acheron-team-config.json --check --check-equivalent
node --experimental-transform-types scripts/extract-wave-one.mjs --scenario break --input ../Codex-Prompt/Battle-Simulator-Character-Config/Enka-2026-12-14.json --check --check-equivalent
```

旧 A v15/v16、B v30/v31（含 verified）、C v2 本地文件均为 Schema 2，直接导入按既有契约拒绝。D 旧 Schema 3 在基线通过，当前按版本拒绝。历史源码与原始见证仍在。未使用原始录像重新读帧。
