# Recovery

## Current stop

Scenario F's input acceptance is closed at the maintainer-approved Replay stop. The byte-identical 79-input payload is preserved locally and ignored by Git at `.video-evidence/action-scheduling-audit/F-user-accepted-79-inputs.json`, SHA-256 `26c202acbdd23eddd170e690c1598cbaa773e6306816cabf89c8e450bdcc117c`. Its rule identity is `remembrance-echo-4:df756082862a34d9:inputs-1-dde66d178667d2a7`; it stops at tick 30328, revision 3331, trace 10258, during `netherwing:7`'s target choice. This is a paused accepted input prefix, not a completed victory. Do not continue F acceptance in this follow-up. Scenario E remains paused at its prior saved prefix. Archer's historical scenario is out of scope.

The current branch was `main`, based on `cd74e2d2d84b1bc9d2c6cf3b9cedd705ab3f2696`, one commit ahead of `origin/main` before these documentation edits. The tree was clean at inspection before the edits. No changes have been pushed.

## AS-006 continuation

Read `audits/upstream.md`, `audits/runtime.md`, `audits/profiles.md`, `unresolved-questions.md`, and the AS-006 sections in `progress.md` and `validation-log.md`.

Confirmed configuration: the locked `TurnBasedGameData` source at `957e082a26122ad5a9f41d7b7746a363c7fcef25` establishes a Nikadory-owner / Hearse-follower `SetupActionDelayLink` with `OrderInLink=1` at summon and several turn/phase callbacks. It also uses `ForceSyncActionDelayLink` at a phase transition.

Confirmed current model: `src/battle/profiles/hearse.ts` has no natural Hearse timeline slot. Its `turnEnded` listener enqueues a Hearse action-end request after Nikadory's natural turn. Replay history for the accepted F route has Netherwing spawned and timeline-adjusted during Nikadory turn 26, then Nikadory `turnEnded`, Hearse request enqueue/start, and later Netherwing natural turn 27. The maintainer reports Netherwing first in the comparable live case.

No code change was made. Establish the semantics of the link and determine whether existing timeline relations can represent a separate linked action before adding any generic primitive. Build a synthetic failing test before a fix. Avoid actor-ID, summon-order, entity-ID, or scenario-specific sorting rules. Preserve current multi-stage attack and insertion scheduling behavior. Do not infer a universal order from this one observation.

AS-003 about Tribbie request generation versus queue display remains unresolved and non-blocking. The older AS-005 validation record is historical and is not a fresh full-CI result for this follow-up.
