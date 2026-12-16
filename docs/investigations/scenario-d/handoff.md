# 恢复入口

在 HSR-Battle-Simulator 执行 git status -sb，先读 progress、decisions 和 unresolved-questions。仅在本仓库写入，不 push。原始数据来自同级目录。由 scripts/extract-wave-one.mjs 和 scripts/verify-scenario.mjs 追踪提取与回放。已交付 [两波见证](video-verification/witness.json) 和 [报告](video-verification/report.json)。旧见证需在 8a664ec 使用。以下命令使用修正后的新见证。

## 在模拟器根目录运行

```powershell
pnpm install --frozen-lockfile
pnpm build:headless
node scripts/verify-scenario.mjs acheron-moc --functional
node scripts/verify-scenario.mjs acheron-moc --strict --replay docs/investigations/architecture-correctness-hardening/verification/acheron-3-witness.json --json
```

直接回放检查 325 项约束以及操作、随机结果、两波胜利和重放一致性。直接回放不会重做已经排除的六条分支，搜索统计以 report.json 为准。若需要重新生成搜索前沿，使用新的本地文件名。

```powershell
New-Item -ItemType Directory -Force .video-evidence
node scripts/verify-scenario.mjs acheron-moc --branches 1 --resume .video-evidence/research.json
node scripts/verify-scenario.mjs acheron-moc --branches 6 --resume .video-evidence/research.json --strict --out-witness .video-evidence/recovered.json
node scripts/verify-scenario.mjs acheron-moc --strict --branches 7 --json
```

首条搜索因预算耗尽退出 2。第二条从保存的前沿继续，输出文件使用独占创建。第三条从头验证。已找到解的缓存再次打开时将验证解与原记录，未实现从已命中解继续枚举全部其他解。输入变更后使用新缓存，不跨版本修改已有回放。

## 重新生成

同级目录需要 4.7.0 游戏数据、匹配的 Database Git 对象与静态数据，原始 Enka 位于 static/acheron-team-config.json。锁见 scripts/acheron.lock.json。

```powershell
node --experimental-transform-types scripts/extract-wave-one.mjs --scenario acheron
node --experimental-transform-types scripts/extract-wave-one.mjs --scenario acheron --check
```

录像时间表与抽帧见 [录像说明](video-verification/README.md)，资源和浏览器图见 [UI](mechanics/ui.md)。无需原始视频即可验证已提交到工作区的观察矩阵。不要把 .video-evidence 或 static 原始输入加入版本控制。
