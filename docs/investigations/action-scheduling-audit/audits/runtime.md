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

## AS-006 — Hearse and Nikadory action identity

`src/battle/profiles/hearse.ts` models the Hearse controller as `natural: false`, non-selectable, and non-occupying. Nikadory is a separate natural entity. Hearse's command skills are `insertOnly`. The profile's `linked` listener reacts to Nikadory `turnEnded` and enqueues a Hearse ability request at `phase: 'actionEnd'` (`hearse.ts:103-105,220-229`). Thus the simulator currently expresses Hearse's ordinary command as an action-end insertion after Nikadory's natural turn. It does not create a Hearse natural timeline slot or an explicit action-delay relation between the two entities.

This is materially different from the locked source configuration, which repeatedly names Nikadory as `LinkOwner`, Hearse as `Follower`, and `OrderInLink: 1` in `SetupActionDelayLink`. The configuration uses this in Hearse summon initialization, `OnListenTurnBegin`, phase-transition synchronization, and phase-two turn callbacks. `ForceSyncActionDelayLink` is also used at a phase transition. The maintainer clarified the intended behavior for this encounter: when an eligible Nikadory action is generated, the Hearse action is already represented in the action sequence at the same AV, ordered immediately after Nikadory. Hearse's AV does not change. Thus `OrderInLink: 1` is consistent with a paired sequence position, while the precise general engine semantics beyond this confirmed case remain outside the static decode.

The Runtime's `timeline()` ends the active natural turn and publishes `turnEnded`; queued `actionEnd` requests are then drained before the next natural timeline selection (`runtime.ts:1562-1582,1800-1826`). Since `hearse.ts` does not create a Hearse timeline slot, its current event-triggered insertion occurs at the end boundary rather than being pre-generated alongside Nikadory's eligible slot. In the accepted F Replay, Netherwing is spawned and advanced during Nikadory turn 26; after that turn ends, Hearse starts as an inserted request, and only after it completes does Netherwing's natural turn 27 start. The maintainer clarified that the intended ordering is explained by the normal timeline adjustment: Netherwing's later action-advance batch moves it ahead of all units already at zero AV, including the linked Nikadory/Hearse sequence. Hearse itself receives no AV adjustment.

The user's accepted F Replay is archived locally, ignored by Git, and includes 79 inputs. In the relevant later section, a Castorice Ultimate is accepted during `turn:26` / `naturalActor=nikadory`; `netherwing:7` is spawned and adjusted, then Nikadory's `turnEnded` callback enqueues Hearse, and the Hearse request starts before `turn:27` / `naturalActor=netherwing:7`. This proves what the current Runtime does for that Replay. It does not independently prove the official game's ordering.

Disposition: confirmed defect. The profile replaces a pre-generated linked timeline action with a request created at `turnEnded`. This loses the action's existing AV and its stable ordering relation to Nikadory. The remaining implementation question is how to represent a second distinct action slot at the same AV in the generic timeline while keeping its action identity separate and preserving `Nikadory before Hearse`; the current `Timeline` map has only one slot per entity. A later `advanceBatch` of Netherwing must place its slot ahead of both untouched linked slots, without changing Hearse AV. Do not use Hearse-specific Runtime sorting, request arrival order, or summon order to emulate this.
