# Action scheduling audit report

## Outcome

The Runtime audit confirmed one general scheduling defect. A logically continuing attack could temporarily have no physical `AttackFrame` while its `deferredAttack` remained on the owning ability frame. During that gap, ordinary independent work could pass checks that only inspected physical attack and exclusive frames.

`executionProtected()` now includes that deferred logical attack. Input windows remain available for legal reservations, while independent requests wait for an eligible boundary after attack completion. Request qualification is evaluated before priority ordering. The action-order projection reports execution protection explicitly. No character, skill, or scenario identifiers were added to Runtime scheduling logic.

The minimal synthetic test failed before the guard change and passes after it. It verifies shared attack identity across segments, one attack completion, accepted Ultimate intent during the reservation window, and exactly one independent request start after completion. Archer's distinct-shot insertion tests remain green.

## Upstream findings and observations

The locked upstream source is `TurnBasedGameData` commit `957e082a26122ad5a9f41d7b7746a363c7fcef25`. Exact source pointers and callback details are in `audits/upstream.md`.

OBS-AS-001 is consistent with a separation between accepted Ultimate reservation and independent action start. Existing execution protection now spans deferred attack segments without suppressing internal settlement or synchronous callbacks.

OBS-AS-002 does not establish global priority. Upstream Tribbie configuration exposes `OnListenAfterSkillUse`, qualifying predicates, `TurnInsertAbility`, `ShowInActionBar`, and abort retry behavior. Those fields establish a potential request path and configured visibility, but do not prove the callback dispatch instant or UI paint timing. The simulator has no Tribbie Profile. Per maintainer direction, none was added. A continuous capture spanning Demiurge's turn entry, the first skill-choice frame, and Tribbie's first visible portrait remains the smallest distinguishing experiment.

## Specification and scope

Updated `docs/design/action-order.md`, `docs/design/battle-runtime.md`, and `docs/design/runtime-decisions.md` with distinct scheduling dimensions, reservation-window and execution-boundary separation, eligible-only priority comparison, and deferred logical attack protection. Root `AGENTS.md` records the upstream-configuration-first research standard.

The Profile Semantic Audit is preserved. Scenario E remains paused. Scenario F remains paused. The ignored `.video-evidence/` artifacts were not changed. E and F prefixes were revalidated and the Scenario F functional Replay was regenerated at the new identity.

## Validation status

Typecheck, lint, architecture checks, headless/UI builds, property tests, focused scheduler tests, and the Scenario F functional Replay tests pass. The Scenario F legal-input invariant fixture was refreshed from the current functional Replay and passes in isolation. The legacy unversioned `remembrance-moc` invariant fixture still submits a selection from an obsolete window. The remembrance echo trace assertion was corrected and its focused tests pass. Browser tests did not reach page execution because Playwright Chromium is absent. Exact results are in `validation-log.md`.

This audit is persisted for continuation, but the final CI and six-scenario functional acceptance conditions are not yet complete. Follow `handoff.md` and `progress.md` before resuming.

## AS-005 follow-up status

The confirmed implementation defect is in Castorice's summon model. The locked ability configuration creates the servant and then applies a full `ModifyActionDelay(-1)`. Direct zero-AG initialization represented only the final numeric gauge and discarded the subsequent adjustment event. The profile now uses a normal spawn seed followed by generic `advanceBatch` ratio 1. Timeline logic was not changed. New timeline and profile regressions pass, including a genuine direct-zero tie case. Zero-ratio Evernight creation is classified separately and remains unchanged pending stronger evidence.

The focused AS-005 tests pass. The Scenario B functional route was regenerated from the current `wave-one --auto` path with per-input invariant checks preserved, and the complete six-scenario invariant suite passes. Scenario F synthetic functional Replay and the 38-input manual prefix both pass deterministically under `remembrance-echo-4`. Scenario E's 449-input prefix passes unchanged.

Typecheck, lint, architecture checks, all 74 test files / 682 tests, UI build, assets, properties, Playwright (11/11), CLI examples, three CLI scenario Replay comparisons, functional Break/Acheron/Black Echo verification, Acheron strict verification, and E/F available prefix validation passed. One additional `check-ui-replays.mjs` comparison against the historical migration baseline still fails on the `archer-moc` serialized Replay digest. Its event trace, checkpoints, full checkpoints, final state, and count match the historical values. The replay digest changes with the current rules identity, so remote/CI status should not be called fully green until this baseline comparison is migrated in a way that preserves its historical evidence.

At the earlier AS-005 checkpoint, the reported 44-input F Replay had not been archived, and only the 38-input prefix was available. This status was superseded when the maintainer provided the attached 79-input Replay and confirmed F input acceptance. The later evidence and current stop are recorded below.

## Follow-up record — Scenario F acceptance and AS-006

The maintainer later provided the F Replay attachment and confirmed that F input review is accepted and may be closed. The attachment has been retained unchanged in ignored `.video-evidence/action-scheduling-audit/F-user-accepted-79-inputs.json` (SHA-256 `26c202acbdd23eddd170e690c1598cbaa773e6306816cabf89c8e450bdcc117c`). Its actual payload has 79 inputs, ending at tick 30328 / revision 3331 / trace 10258, in the `netherwing:7` target window. It deterministically replays. This is an accepted paused input position, not a claim that the battle ended in victory. Scenario E remains paused. Archer's historical scenario is excluded from this follow-up.

## AS-006 implementation

On phase entry and alternating owner slots, Timeline creates a distinct one-shot follower with the same exact due time and an owner-before-follower edge. The follower uses the owner's scheduling speed, without modifying panel stats. Armor delays and weakness breaks publish separate action IDs in one batch. At owner start the due follower detaches and stays at zero. The new owner slot cannot carry it away. Later advances precede pending zero slots. Hearse uses natural selection for skills 1 and 4 and retains inserted continuations 2 and 3. This implements the maintained encounter cadence, without generalizing to consecutive or nested links.

D uses acheron-6 and F uses remembrance-echo-5. The accepted F v4 archive stays intact. The ignored .video-evidence/action-scheduling-audit/F-AS006-v5.json replays all 79 decisions through matching actor, window kind and option sets. Batches 49 and 54 move natural:30 and natural:31 together by 1000 and 2500 AG. After Nikadory starts, batch 64 advances only netherwing:7. Turn 27 starts with natural:46 before Hearse. Inspector stops at tick 28270, revision 3100, trace 9591, window:4378 (continue/end). E remains paused.

D functional victory passes, but the observed search diverges at frame 12990 (347533 recorded). After operation 110 Lingsha advances Fuyuan during Nikadory's turn. Fuyuan now acts before conquest spawns. The historical witness hits the spawned units. Verify whether the footage shows Fuyuan before or after Hearse and whether its action-bar slot is already at zero during the second attack. Preserve all strict assertions pending evidence.
