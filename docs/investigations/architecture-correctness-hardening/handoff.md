# 交接

工作在 HSR-Battle-Simulator 的 main。代码与工具 HEAD 8177b11，随后为本交付文档提交。用 git status -sb、git rev-parse HEAD 和 git log --oneline 8a664ec..HEAD 查看当前实际状态。阶段 0–9 可实施工作已收尾。先读 [报告](report.md) 和 [未决问题](unresolved-questions.md)。无 push。静态数据和历史材料清单见 README、validation-log。仅重跑回归无需上游或录像。

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
pnpm lint
pnpm check:architecture
pnpm test
pnpm test:explore
pnpm check:assets
pnpm test:browser
node scripts/verify-scenario.mjs acheron-moc --functional
node scripts/verify-scenario.mjs acheron-moc --strict --branches 7
node scripts/verify-scenario.mjs acheron-moc --strict --replay docs/investigations/architecture-correctness-hardening/verification/acheron-3-witness.json --json
node scripts/verify-scenario.mjs archer-moc --steer-enemies --branches 256 --json
node scripts/verify-scenario.mjs remembrance-moc --steer-enemies --branches 256 --json --out-witness .video-evidence/new-b.json
node scripts/verify-scenario.mjs break-moc --branches 271 --json --out-witness .video-evidence/new-c.json
```

Mac 浏览器指定 CHROMIUM_PATH 到已有 headless shell。联网先设 HTTP_PROXY 和 HTTPS_PROXY 为 http://127.0.0.1:7890。输出见证须为新文件，先保证 .video-evidence 目录存在。B/C 用 --replay 替换分支和输出选项。A 退出 1 为已知差异。D 搜索可用 --resume 新路径保留前沿，版本改变后不要复用旧前沿。性质失败的 seed、path、最小序列和初始状态见 test-results；用 HSR_SEED、HSR_PATH 同预算复现。四队 CLI 逐一运行 node examples/wave-one.mjs --scenario ID --auto --out DIR/ID.json，再 node scripts/audit/replay-digests.mjs DIR 对照 verification/final.txt。

下一步在获得原帧后追查小伊卡，获得幻身及叠影优先级证据后再更新对应规格。不要用本轮模拟输出覆盖实测。
