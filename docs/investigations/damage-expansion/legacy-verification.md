# 旧场景录像基线与联合候选恢复

2026-12-14 以 `ffcc8be` 战斗规则、锁定的 4.7.0 数据和现有录像观测复查。沿用 Replay Schema 2、Observed 模式和录像指定的敌方技能。未重新抽帧，未修改操作、观测、容差或场地阿哈规则。

## 恢复命令

```sh
pnpm build:headless
mkdir -p .video-evidence
node scripts/verify-scenario.mjs archer-moc --steer-enemies --branches 40 --out-replay .video-evidence/archer-v15-prefix.json
node scripts/verify-scenario.mjs remembrance-moc --steer-enemies --branches 256 --out-witness .video-evidence/remembrance-v30-candidate.json
node scripts/verify-scenario.mjs remembrance-moc --steer-enemies --replay .video-evidence/remembrance-v30-candidate.json --strict
```

逐条运行。两种输出均排他创建，已有文件时省略输出参数或另选新路径。原有 `--out-replay` 保留主路径（可能只到随机窗口）。新增 `--out-witness` 从联合交集选首条操作未中断、运行未阻塞的合法回放，主路径优先。证据不足不约束候选。无可导出见证时该选项报错且不创建文件。文件只存在本地忽略目录。重放需沿用原场景和敌方选择模式。

## 实测

| 场景与命令 | 直接一致 | 联合随机相容 | 仅单项相容 | 差异 | 证据不足 | 未支持或未对齐 | 退出码 |
|---|---:|---:|---:|---:|---:|---:|---:|
| A wave-one-15 分支 40 | 90 | 0 | 26 | 1 | 0 | 0 | 1 |
| B remembrance-30 分支 256 | 31 | 163 | 0 | 0 | 1 | 0 | 0 |
| B 同一候选严格回放 | 194 | 0 | 0 | 0 | 1 | 0 | 2 |

- A 直接一致含精确 16、显示精度 71、存在性 3。70.90080 秒小伊卡首次战技总伤 `a-ica-first-skill-total`，trace 968 实算 129093.24781212742，截断后比画面 129094 少 1。完成 1 条、待查 2 条，联合结果 incomplete。第一波清除只获单项相容。主路径 SHA256 为 `d196faa7d4c024b1e7dbadfe344fb80336f6244cd58afb47bd9e0eb7b3e9b1e3`。
- B 完成 13 条、待查 3 条、后续操作不相容 4 条，已找到 1 条共同候选。SHA256 为 `ce5f88cfcc64864d991be73bcc7fa5fca75692f182dfeb2834d92f311a8c210f`，与上轮记录相同。严格回放精确 47、显示精度 85、存在性 32、区间 27、部分顺序 3。15.00104 秒首次可控窗口能量仅有图标，严格模式因此退出 2。373.00037 秒第二波亚婆离第二阶段入场，trace 15890。
- 为核对比较类型，对 A 分支和 B 严格回放另加 `--json`（省略输出参数），按 `results[].outcome` 和 `comparison.kind` 分组。联合候选只能说明与已知观测相容，不能据此确认场地阿哈的公式。
- `pnpm exec vitest run tests/integration/verification-cli.test.ts` 通过。使用独立临时目录和 B 的首次弹射后观测，覆盖缺少见证、导出分支、严格重放、主路径导出及拒绝覆盖。针对性 ESLint、`pnpm typecheck` 通过。
