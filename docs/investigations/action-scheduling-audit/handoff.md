# Recovery

## Current stop

Scenario F's input acceptance is closed at the maintainer-approved Replay stop. The byte-identical 79-input payload is preserved locally and ignored by Git at `.video-evidence/action-scheduling-audit/F-user-accepted-79-inputs.json`, SHA-256 `26c202acbdd23eddd170e690c1598cbaa773e6306816cabf89c8e450bdcc117c`. Its rule identity is `remembrance-echo-4:df756082862a34d9:inputs-1-dde66d178667d2a7`; it stops at tick 30328, revision 3331, trace 10258, during `netherwing:7`'s target choice. This is a paused accepted input prefix, not a completed victory. Do not continue F acceptance in this follow-up. Scenario E remains paused at its prior saved prefix. Archer's historical scenario is out of scope.

The current branch was `main`, based on `cd74e2d2d84b1bc9d2c6cf3b9cedd705ab3f2696`, one commit ahead of `origin/main` before these documentation edits. The tree was clean at inspection before the edits. No changes have been pushed.

## AS-006 continuation

Read `audits/upstream.md`, `audits/runtime.md`, `audits/profiles.md`, `unresolved-questions.md`, and the AS-006 sections in `progress.md` and `validation-log.md`.

Confirmed configuration and maintainer semantics: the locked `TurnBasedGameData` source at `957e082a26122ad5a9f41d7b7746a363c7fcef25` establishes a Nikadory-owner / Hearse-follower `SetupActionDelayLink` with `OrderInLink=1` at summon and several turn/phase callbacks. A qualifying Nikadory action and the linked Hearse action are pre-generated at the same AV, Nikadory first and Hearse second. Hearse's AV does not change. If a later batch advances Netherwing to zero AV, Netherwing goes before all already-zero actions, including both linked actions. The configuration also uses `ForceSyncActionDelayLink` at a phase transition.

Confirmed current defect: `src/battle/profiles/hearse.ts` has no Hearse timeline slot. Its `turnEnded` listener creates a Hearse action-end request after Nikadory's natural turn. Replay history for accepted F shows Netherwing spawned and timeline-adjusted during Nikadory turn 26, then Nikadory `turnEnded`, Hearse request enqueue/start, and later Netherwing natural turn 27. This differs from the clarified semantics because the separate linked Hearse action and its fixed same-AV relation are absent.

No code change was made in this documentation correction. Next, add generic Timeline slot identity that can represent distinct linked actions at one AV, preserving the same-AV Nikadory-before-Hearse relation and later-batch Netherwing-before-both order. Start with a failing synthetic test. Avoid actor-ID, summon-order, entity-ID, or scenario-specific sorting rules. Preserve current multi-stage attack and insertion scheduling behavior.

AS-003 about Tribbie request generation versus queue display remains unresolved and non-blocking. The older AS-005 validation record is historical and is not a fresh full-CI result for this follow-up.
