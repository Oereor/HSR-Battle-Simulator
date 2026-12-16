Darwin arm64，Node 26.5.0，pnpm 11.9.0。日志位于 .video-evidence/hardening。

## 0
pnpm install --frozen-lockfile、typecheck、lint、build、build:headless、build:ui、check:assets、test 全通过（55 文件 529 项）。test:browser 沙箱端口 EPERM，授权后默认缺 Chromium 1234，改用 CHROMIUM_PATH 指定已有 1243。
四队 examples/wave-one.mjs --scenario ID --auto --out 导出，再用 BattleRuntime.replay 计算 verification/base.txt，依次为终局、输入和轨迹条数、Replay、history、完整检查点数组、终局 JSON SHA256。
scripts/check-ui-replays.mjs 通过。verify-scenario.mjs --functional C/D 通过，D --strict --branches 7 和 --strict --replay 历史见证通过。初探 --json --branches 7 的 A/B/C 分别退出 1/2/2，另按历史预算验证。pnpm damage 五个伤害样例通过，observation-template 是观测模板，作为伤害请求正确拒绝。
