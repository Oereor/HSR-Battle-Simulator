# Runtime audit

## Request lifecycle

`BattleRuntime.apply()` commits enqueue effects, producing a `RequestRecord` with a stable ID, sequence, phase, priority, and `queued` stage (`src/battle/state.ts`, `case 'enqueue'`). `queueUltimate()` records the accepted intent and enqueues a request in the same input transaction (`src/battle/runtime.ts`, `queueUltimate`). `requestCandidates()` selects the current phase's candidates. `readyRequests()` filters candidates through `canStart()` before sorting by priority and enqueue sequence. `request()` starts a ready request or cancels the oldest eligible-boundary candidate when none can start. Start, finish, cancellation, preparation, targeting, and action boundary events retain request IDs.

## Attack lifecycle and reproduced defect

- A split attack with `completion: 'action'` retains its `AttackFrame` in the owning `AbilityFrame.deferredAttack`, then pops the physical frame at the segment boundary (`runtime.ts`, attack instruction and `hit()`). A subsequent `chainEnd` segment removes the retained reference and completes using the same attack ID.
- `finishFrame()` closes a remaining deferred attack before popping the AbilityFrame. `closeDeferredAttack()` performs outstanding defeat/conversion settlement and callbacks. `finishAttack()` emits `attackEnded` and establishes the attack-end insertion point. The remaining AbilityFrame then closes and the parent action boundary proceeds.
- `finishSkill()` closes a pending deferred attack before `skillEnded` when the last enemy is defeated. Wave clearing waits for frames and attack callbacks. Battle errors transition to `blocked`; they do not silently resume a partially settled chain.
- Before this audit, both `open()` and `readyRequests()` protected only active `AttackFrame` or `exclusive` frames. Between segments, neither existed, although `deferredAttack` still represented the active logical attack.
- A synthetic request action now enqueues an independent follow-up, executes a segment with `completion: 'action'`, opens an interrupt-capable reservation choice, and continues into a `chainEnd` segment. The original implementation starts the follow-up before `attackEnded` after an Ultimate is accepted. The test fails before the fix with follow-up start trace index 27 and attack end index 51.
- The generic `executionProtected()` check includes active attack frames, exclusive frames, and AbilityFrames holding a deferred attack. Input acceptance remains available. Independent requests wait until the logical attack is closed.

## Boundaries and continuations

- Attached `afterAttack` work remains eligible at the matching attack-end boundary. It is separate from unrelated ordinary requests.
- Exclusive calls and compound actions preserve their existing protection behavior.
- Archer's `ultimateWindow: 'interrupt'` is an action-input opportunity between distinct skill uses. It remains eligible because the profile does not retain a deferred attack across those independent shots.
- Silver Wolf's `completion: 'action'` group segments and Castorice's deferred attacks retain the shared attack guard until their chain completion. Natural action and compound boundaries remain distinct.
- `actionOrder()` reuses the same readiness computation. It places eligible requests first, marks a logical-protection wait explicitly, and retains `RequestStage` values for queued, preparing, targeting, executing, completed, and cancelled.

## Lifecycle cases and remaining limits

Normal completion and active termination release the guard by completing or dropping the deferred attack in the owning AbilityFrame. Last-enemy defeat closes callbacks before `skillEnded`; phase entry is deferred until execution frames drain; wave transitions run after frame completion. An attack whose targets disappear still walks its configured hits and reaches completion. A thrown rule error blocks the battle and preserves only committed state, as specified by the existing Runtime contract.

The synthetic regression covers accepted Ultimate reservation, queued independent work, missing physical AttackFrame, attack identity across two segments, final `attackEnded`, and exactly one later request start. Existing Castorice, Silver Wolf, Archer, break turbulence, Acheron, and Cyrene tests provide profile-specific continuation and insertion regression. See validation log for the executed subsets and full CI outcome.

## AS-006 implementation

On phase entry and alternating owner slots, Timeline creates a distinct one-shot follower with the same exact due time and an owner-before-follower edge. The follower uses the owner's scheduling speed, without modifying panel stats. Armor delays and weakness breaks publish separate action IDs in one batch. At owner start the due follower detaches and stays at zero. The new owner slot cannot carry it away. Later advances precede pending zero slots. Hearse uses natural selection for skills 1 and 4 and retains inserted continuations 2 and 3. This implements the maintained encounter cadence, without generalizing to consecutive or nested links.

See handoff.md for D strict verification and F recovery.
