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
