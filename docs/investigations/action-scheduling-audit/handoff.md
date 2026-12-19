# Recovery

## Current implementation

AS-007 fixes the phase owner's event eligibility. Hearse releases surviving conquest units at phase depletion, before the next input or independent action. D uses `acheron-7`, F uses `remembrance-echo-6`, and the versioned F functional fixture is regenerated. The accepted private Replay prefixes remain paused at their recorded stops. The later rule identities do not imply renewed manual acceptance. [Report](report.md#as-007-and-ci-acceptance) · [Rule identities](audits/rule-versions.md#as-007-active-identities)

The current checkout lacks the private E/F files at the audit's recorded `.video-evidence` paths. The recorded paths and hashes below are retained for recovery from the original local archives. The tracked synthetic Replay covers F functional acceptance.

## 历史研究入口

先在与证据对应的规则版本下构建 Headless，输入或导出使用单独的档案路径。Scenario D 严格搜索在重新解释第 12990 帧之前可能报告分歧，该结果供研究使用。

```sh
node scripts/verify-scenario.mjs acheron-moc --strict --branches 7 --json
node scripts/verify-scenario.mjs break-moc --strict --json
node scenarios/break-moc/diagnose-opening.mjs
node scripts/check-ui-replays.mjs <目录>
node scripts/verify-profile-prefix.mjs
node scripts/verify-profile-prefix.mjs --manual-f
```

D 原始读数、操作、旧回放和见证保存在 `scenarios/acheron-moc/` 与 `docs/investigations/scenario-d/video-verification/`。`--resume <新搜索文件>` 可保存当前研究的搜索进度。搜索键绑定规则、代码和观测，沿用旧记录时使用生成它的提交。历史迁移摘要保存在 `game-inspired-ui/baseline.json` 和 `profile-semantic-audit/remembrance-33-ui.json`。前缀工具所需的存档版本和本地证据位置见 [Profile 审计交接](../profile-semantic-audit/handoff.md)。

## Scenario F accepted stop

Scenario F's input acceptance is closed at the maintainer-approved Replay stop. The byte-identical 79-input payload is preserved locally and ignored by Git at `.video-evidence/action-scheduling-audit/F-user-accepted-79-inputs.json`, SHA-256 `26c202acbdd23eddd170e690c1598cbaa773e6306816cabf89c8e450bdcc117c`. Its rule identity is `remembrance-echo-4:df756082862a34d9:inputs-1-dde66d178667d2a7`; it stops at tick 30328, revision 3331, trace 10258, during `netherwing:7`'s target choice. This is a paused accepted input prefix, not a completed victory. Do not continue F acceptance in this follow-up. Scenario E remains paused at its prior saved prefix. Archer's historical scenario is out of scope.

The current branch was `main`, based on `cd74e2d2d84b1bc9d2c6cf3b9cedd705ab3f2696`, one commit ahead of `origin/main` before these documentation edits. The tree was clean at inspection before the edits. No changes have been pushed.

## AS-006 implementation

On phase entry and alternating owner slots, Timeline creates a distinct one-shot follower with the same exact due time and an owner-before-follower edge. The follower uses the owner's scheduling speed, without modifying panel stats. Armor delays and weakness breaks publish separate action IDs in one batch. At owner start the due follower detaches and stays at zero. The new owner slot cannot carry it away. Later advances precede pending zero slots. Hearse uses natural selection for skills 1 and 4 and retains inserted continuations 2 and 3. This implements the maintained encounter cadence, without generalizing to consecutive or nested links.

D uses acheron-6 and F uses remembrance-echo-5. The accepted F v4 archive stays intact. The ignored .video-evidence/action-scheduling-audit/F-AS006-v5.json replays all 79 decisions through matching actor, window kind and option sets. Batches 49 and 54 move natural:30 and natural:31 together by 1000 and 2500 AG. After Nikadory starts, batch 64 advances only netherwing:7. Turn 27 starts with natural:46 before Hearse. Inspector stops at tick 28270, revision 3100, trace 9591, window:4378 (continue/end). E remains paused.

The maintainer resolved the AS-006 action-order question by reviewing the original video. Keep the original frame 12990 reading and witness as research under their original rules. [Maintainer ruling](decisions.md#as-006-evidence-closure)
