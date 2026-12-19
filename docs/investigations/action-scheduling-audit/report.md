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

The maintainer later confirmed the corrected AS-006 order in the original Scenario D footage. The older Frame 12990 joint witness and its 347533 reading are preserved. The strict comparison now belongs to historical research under its original rules. [Maintainer ruling](decisions.md#as-006-evidence-closure)

## AS-007 and CI acceptance

The baseline was `bf0f023efa21a678ebfdb2434fe10b1b4fc9bf61`. BattleState published `phaseDepleted` after reducing the shared owner to zero HP, but Runtime skipped the owner's Profile at dispatch. That left live conquest units available while an action-completion window could offer an Ultimate before phase entry. Both synthetic cases reproduced the surviving retinue before the fix.

Runtime now checks the latest pending-phase state when dispatching the owner's `phaseDepleted`; all unrelated Profile listeners still require normal eligibility. The existing event drain handles departure and linked modifier cleanup before input and scheduler selection. Hearse no longer delays this cleanup to its phase-entry callback. The synthetic regression covers shared life, concurrent ordinary death, exactly one departure, related callbacks, unaffected independent targets, stale requests, and deterministic Replay. The Hearse test verifies actual conquest marks and departure before the phase change. [Runtime contract](../../design/battle-runtime.md#清波生命周期) · [Upstream evidence](audits/upstream.md#as-007-phase-depletion)

`depart(released)` triggers the conquest departure callback and linked modifier cleanup. Ordinary `entityDied` can grant kill energy and trigger the Profile's shared HP loss. Absorption preserves the marks for the consuming skill. Upstream flags boss-driven destruction before forcing death, bypassing the ordinary callback's score and shared HP operations. Generic live-game death observers and resource gains in that path still require the controlled test described in the audit. [Open observation](unresolved-questions.md#as-007-and-psa-2013)

| Check | Before | Current gate |
| --- | --- | --- |
| Quality and architecture | Separate type, lint and architecture checks | Same three checks |
| Builds and browser | `pnpm test` built Headless again in `pnpm build`; asset and Playwright checks | Headless in `pnpm test`, UI in `pnpm build:ui`, assets and core Playwright kept |
| Functional routes | Six-scene invariants plus dedicated C/D/F workflow runs | Six-scene invariants plus C/D functional CLI tests and F committed functional Replay in `pnpm test` |
| CLI and Replay | Three damage samples and CLI exports compared to historical UI migration digests | Same samples, current CLI load/export, and same-rules Replay, Trace, checkpoints and final state |
| Observed search | D full historical witness in Vitest and workflow, plus C historical CLI tests | Small synthetic frontier budget, resume and witness verification. Full D/C routes remain manual |
| Historical prefix | Profile prefix validator in workflow | Manual evidence verification and recovery |

The [handoff](handoff.md#历史研究入口) lists manual commands. The [validation log](validation-log.md#as-007-local-validation) records the actual local runs. [Rule versions](audits/rule-versions.md#as-007-active-identities)

### P0 follow-up on formation and scheduling

After the first fix, the shared pool's zero HP no longer suppressed the depletion callback, so conquest units left on time. The same value still excluded Nikadory from formation, excluded the group from ordinary action and target queries, and served as the clear condition in some attack flows. The Runtime then advanced the phase as a system operation after draining the stack. With an independent enemy, the old post-action window could appear while the phase operation was still pending. The regression reproduced an empty enemy formation at the depleting action checkpoint after every conquest departure.

The lifecycle audit covered state writes, shared-pool synchronization, programmatic hits, defeat and revival, target queries, formation capacity, skill eligibility, event subscriptions, natural slots, insertions, wave completion and UI/inspection. Resource bounds, HP loss, lethal-hit detection, overkill accounting and profile-specific HP thresholds still use numeric HP. Existing deathrattle and protected-attack exceptions remain on their individual operations. Healing, payment, energy reception and ordinary targeting use live eligibility. Field positions and verification presence read lifecycle separately.

The shared pool now enters explicit Limbo after defeat settlement and retains the proxy in its field position. The callback still immediately releases surviving conquest units. The Runtime creates a phase-bound request and uses the ordinary inserted-action pipeline, including an action checkpoint after recovery callbacks. Profile and effect masks express optional Limbo eligibility independently from ordinary targeting. Wave clearing uses unsettled encounter participation. The runtime selects phase recovery before competing independent requests at the same supported boundary, which remains a simulator ordering choice pending the live observations. [Runtime contract](../../design/battle-runtime.md#清波生命周期) · [Configuration and evidence limits](audits/upstream.md#lifecycle-and-phase-recovery-follow-up) · [Live acceptance](unresolved-questions.md#as-007-and-psa-2013)
