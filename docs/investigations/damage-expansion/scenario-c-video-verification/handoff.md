# 恢复位置

2026-12-14，完成至 PTS 25741467 片尾。工作留在本地，未提交、未推送，原 .gitignore 改动保留。使用 Node 24、pnpm，在模拟器根目录运行。导出文件必须不存在。

~~~powershell
pnpm build:headless
node --experimental-transform-types scripts/extract-wave-one.mjs --scenario break --input static/enka-character-config.json --check --check-equivalent
node scripts/verify-scenario.mjs break-moc --functional
node scripts/verify-scenario.mjs break-moc --mode observed --json
$witness = Join-Path ([System.IO.Path]::GetTempPath()) ([System.IO.Path]::GetRandomFileName())
node scripts/verify-scenario.mjs break-moc --mode observed --branches 271 --out-witness $witness --json
node scripts/verify-scenario.mjs break-moc --replay $witness --json
node scenarios/break-moc/diagnose-opening.mjs
pnpm typecheck
pnpm exec vitest run --maxWorkers=3
pnpm lint
~~~

- 不带候选时只有开场两次非暴击，退出 2。联合验证预算 271，用尽 271，完成 1 条，另有 2 个未搜索入口，阻塞 0，非法操作 0。仅本场景把 CLI 上限调整至 512 以容纳全片输入。--strict 仍会因未知能量退出 2。diagnose-opening.mjs 已扩展到全片，可传一个新路径另行导出，并额外报告取消整数容差的结果。
- 两条导出途径生成的文件 SHA-256 均为 1c9db4a96fb044766f9b3cb60574fce8c441aaf394ca24a88ebd08c312c31773。重放 383 个输入，AV 476.84050272069044，cycle 2。完整历史及终局快照相同。196 条证据、秘技、操作与条长记录逐个命中原始 PTS。未随仓库保存录像、账号、缓存或原件。
- 无秘技合成路线更新了选技与目标策略，124 输入、261 检查点、598.4970437874206 AV，双波胜利。归一化等价、构建、类型检查、lint、git diff --check 通过。完整测试 41 个文件、423 项通过。Windows 临时目录联接需在沙箱外测试。
- 恢复时以 repair-report.md 和 repair-matrix.tsv 为准。下一次独立验证可选择共舞者顺序不同的队伍、全敌同时死亡、击破来源提前离场等样本。

## 修复前记录 · break-2


2026-12-14，基线与本轮输入见 [manifest](input-manifest.md)。原有 .gitignore 修改保持不变。工作留在本地工作区，未提交或推送。无生产机制修复。

## 复跑

在模拟器根目录使用 Node 24、pnpm 和带 OpenCV/Pillow 的 Python。原片、原始快照与缓存仅本地使用。以下两项上游检查需要相邻的数据仓库和已生成的锁定产物。已有输出文件不会覆盖。

~~~powershell
pnpm build:headless
node --experimental-transform-types scripts/extract-wave-one.mjs --scenario break --input static/enka-character-config.json --check --check-equivalent
node scripts/extract-video-frames.mjs ../GameVideo/MoC-Firefly.mp4 --out .video-evidence/scv-review --pts 1004919,1021542,1080001,1152011,1186441,1211920,1981412,4487912 --sheet
node scripts/verify-scenario.mjs break-moc --functional --json
node scripts/verify-scenario.mjs break-moc --mode observed --json
node scripts/verify-scenario.mjs break-moc --mode observed --out-replay .video-evidence/scv-review/prefix.json
node scripts/verify-scenario.mjs break-moc --replay .video-evidence/scv-review/prefix.json --json
node scripts/verify-scenario.mjs break-moc --branches 24 --json
node scenarios/break-moc/diagnose-opening.mjs
pnpm typecheck
pnpm lint
pnpm test
~~~

- 等价检查通过。功能路线双波胜利，119 输入，246 检查点，585.2137878519201 AV。功能报告的 video 字段仅描述该合成路线。
- 实机验证返回 1 是预期发现差异。已导出并重读前缀，逐条结果相同，诊断还断言重放历史一致。没有联合见证。诊断前半为纯计算，后半为分开的追加候选。
- 类型检查、lint 通过。首次全套测试遇到 Windows 沙箱临时 junction 权限及旧场景并发超时。获准在沙箱外执行 pnpm exec vitest run --maxWorkers=3，41 文件、419 项通过。更新证据后独立重跑 break-moc 集成测试 3 项通过。未更改超时或比较容差。

## 下一步

- 前缀停在 Trace 120 / window:42，大丽花追加第一段随机选敌。两段非暴击已提交。候选延伸至忘归人首次选技，缺少应在此前发生的狂徒左扫弦与再次行动。切勿将候选当作连续回放。
- 已浏览全片到 286 秒结算，密采开场及首个强化战技。下次先审阅 SCV-001、002，再从 12.65–17.8 秒核对追击和敌方窗口。17.8–281 秒尚需逐动作对齐，重点为 49.25–50、101–113、157–164、198–215、235–238 秒。未读清的能量、弹射、精确虚拟条和状态剩余时长保持未知。
- 审阅后若另行授权修复，保留旧回放身份，更新版本及集成测试中锁定的首处分叉。记录新分叉并重生成比较矩阵。未经裁定不实施机制修改。
