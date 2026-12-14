# 恢复位置 · 2026-12-14

> 录像已到。最新结果见 [Scenario C 独立验收](scenario-c-video-verification/README.md) 和 [恢复位置](scenario-c-video-verification/handoff.md)。下文保留录像到达前的基线。

当前在 HSR-Battle-Simulator 的 main，代码检查点 b23d6fe，规则 wave-one-16 / remembrance-31 / break-2，Schema 2。仅本地提交，未 push。先看 [阶段报告](progress.md) 和 [验证记录](validation-log.md)。工作区与最新文档提交以以下命令为准。

```sh
git status -sb
git log --oneline ffcc8be..HEAD
pnpm build:headless
node scripts/verify-scenario.mjs break-moc --functional
```

下一步为 M5 P13。维护者尚未提供 C 录像，已批准无秘技、默认资源功能测试。收到原片后先锁定哈希、PTS 和观察范围，复用 scripts/extract-video-frames 工具链。重新核对队伍顺序、秘技、初始资源、首个操作窗口及天敌选择。在 scenarios/break-moc 新建独立 video-evidence、operations、observations JSON，更新缺证据测试。不得将 functional.mjs 的策略当成实际操作。按第一处分叉调查，优先看 [未决实验](unresolved-questions.md)。A/B 历史候选与 C 功能输入位于本地 .video-evidence，勿覆盖。原始账号及视频不得提交。

## 基线后实现与研究提交（按时间顺序）

```text
dbcd075 docs: establish damage expansion milestones and nine maintainer rulings
504edc3 feat(data): lock and extract the break team and both Black Echoes waves
390c46e feat(verification): export a jointly compatible replay without overwriting evidence
acde34f feat(damage): classify break families and calculate super break and elation
83fb2fe feat(progression): verify break builds and reject stale eidolon skill levels
abd7d2b feat(battle): settle and inspect native elation hits with resolved punchline
a86ff4b docs(research): trace shared super break, exo-toughness and fixed reduction
a23809d fix(verification): count only enemy hits in the recorded Aha shield total
282d3c6 feat(field): replace Aha calibration with elation hits and target vulnerabilities
4921120 feat(battle): separate weakness state, implanted weaknesses and layered toughness losses
3ae8b62 docs(research): trace all four Aha totals to punchlines and target vulnerabilities
03ebb8b docs: record confirmed overflow, second break and enemy-only damage rulings
27bf993 feat(battle): settle independent hit and attack conversions after eligible reductions
0c2fc31 feat(equipment): compose break cones, cavalry, forge and watchmaker
2dbdbc9 feat(profile): model Harmony Trailblazer and attack-scoped Backup Dancer
5b36a87 feat(profile): compose enhanced Firefly and her combustion countdown
85f399b feat(battle): scope successful weakness implants and target claims to the originating attack
d631bd1 feat(field): apply recorded basic attack turbulence and rank-scaled true damage
95cd2ca feat(profile): implement Fugue, Foxian Prayer and exo-toughness
f7e7e5f feat(battle): allow profiles to disable critical rolls per target before resolution
3cf390d feat(profile): compose Dahlia and register the four break builds
ac46679 refactor(battle): share break eligibility and expose conversion metrics to the verifier
6aad63d feat(profile): model swarm replication, natural enemy selection and sting death reactions
745e497 fix(battle): distinguish status instances when one hit breaks both toughness layers
f6cd895 feat(profile): run the first wave and restore Rally HP and next-attack renewal from V2 callbacks
f6056df feat(scene): register break-1 and verify a complete seeded two-wave replay separately from video evidence
de5062e fix(inspector): map registered scenarios to persisted replay identities and label delayed break hits
bcdbf39 fix(profile): restore swarm rally HP before the barrage hits
b23d6fe feat(cli): expose the break team functional run and display extra toughness
```
