# Progress

## AS0 — baseline recorded

- Simulator baseline: `9cf03a78babd84b68d20728b806974ddcbc5f353`, branch `main`, initially clean.
- Upstream `TurnBasedGameData`: `957e082a26122ad5a9f41d7b7746a363c7fcef25`, OSPROD Win 4.7.0 (`D17377843_A17211182_L17175930`).
- Engine investigation: `HSR-Battle-Engine-Audit` revision `f94da7eecc63deff048f51f92fe8029df119812d`.
- Runtime environment: Node `v26.5.0`, pnpm `11.9.0`.
- Profile audit validation recorded 73 files and 658 tests at its baseline. Current scripts include `typecheck`, `lint`, `test`, invariant/property tests, architecture checks, UI build, browser tests, and scenario verification scripts.
- Six active rules are recorded in `profile-semantic-audit/current.txt`. Scenario F handoff points to the 38-input `F-new.json` prefix. Per maintainer direction, this audit will not attempt to locate or replace newer manual acceptance material. Scenario E remains paused with its 449-input prefix.
- Runtime inspection confirms `readyRequests()` checks active attack or exclusive frames. An unfinished attack can also reside in `AbilityFrame.deferredAttack`, which that check does not inspect. Focused tests and full source trace remain pending.

## AS1 — Runtime audit and correction

- Added a failing synthetic counterexample showing an independent follow-up starting before `attackEnded` after a deferred attack's physical frame has exited.
- Added `executionProtected()` to include active AttackFrames, exclusive frames, and AbilityFrames holding `deferredAttack`. Ultimate intent remains accepted during the reservation window. The logical attack finishes before independent requests start.
- Priority now filters by current request/skill eligibility before ordering. The action projection marks protected waiters and lists eligible candidates first.
- Synthetic test now checks a two-segment shared attack ID, exactly one `attackEnded`, accepted Ultimate intent, protected wait state, and exactly one later follow-up start. A second test proves an ineligible reaction is not prioritized ahead of an eligible standard request.
- Focused regression run passed 125 tests across 9 files covering scheduler, action order, Castorice, Cyrene, ally profiles, break, Acheron, Mortenax, and wave behavior.

## AS2 — Upstream evidence

- Traced the locked Cyrene servant ready paths, Cyrene post-skill request, Tribbie's `OnListenAfterSkillUse` request, unused-insert precheck, action-bar flag, and abort retry. See `audits/upstream.md` for exact JSON Pointers and limits.
- Confirmed the simulator has no Tribbie Profile. The maintainer confirmed that a Tribbie Profile is out of scope. OBS-AS-002 remains a configuration/runtime/render-timing uncertainty and does not justify changing global priority.

## AS3–AS5 — Contract, profiles, and tests

- Updated all three scheduling Design SPEC files. Added the seven scheduling dimensions, reservation/boundary separation, eligible-only priority, and logical attack guard.
- Existing profile regression is green in the focused 125-test run. The broader validation matrix is pending.
- Advanced all six scenario rule prefixes because the generic scheduler contract changed. Prior identities remain in the old baseline and repository history.
- Revalidated the Scenario E 449-input and Scenario F 38-input prefixes through the current legal windows. Both new Replay exports re-execute deterministically and stop at the expected action positions. The ignored originals were not modified.
- Regenerated the tracked Scenario F functional fixture at `remembrance-echo-3`. It still completes both waves deterministically.

## AS6 — validation and known gaps

- Typecheck, UI typecheck, lint, architecture, headless build, UI build, property tests, focused scheduler/action-order tests, and remembrance echo replay tests passed.
- Full unit/integration suite last reported two failures and 675 passing tests. The initial three failures were two invalid selections in legacy `remembrance-moc` and Scenario F input fixtures, plus a trace-kind assertion in the remembrance echo test. The trace assertion is fixed. Scenario F's static invariant input path is now regenerated from its current-version functional Replay and its focused invariant test passes. The `remembrance-moc` fixture still needs a current-version route. Scenario F manual acceptance remains paused.
- Browser tests could not launch because the configured Playwright Chromium binary is missing. The local web server started after sandbox escalation. No browser download was attempted.
- See `validation-log.md` for exact commands and outcomes. Do not describe the six-scenario suite as fully passing.

## AS-005 follow-up

- At current pushed baseline `4de71eaf5435dfd8945869c1980ceac8eed2886d`, the working continuation contained a Castorice profile correction and synthetic timeline assertions. Audited these changes against the locked configuration before retaining them.
- Upstream evidence confirms separate creation and delay-adjustment operations. Castorice's AbilityList 8 OnStart entries 3 and 10 create the servant and then apply `ModifyActionDelay(-1)`. The alternate AbilityList 10 entries 4 and 8 repeat the sequence. See `audits/upstream.md` for exact references and uncertainty boundaries.
- Castorice now spawns with its ordinary future slot and applies the existing `advanceBatch` ratio 1. No Runtime scheduler special case or new timeline primitive was added. A profile regression checks the `timelineAdjusted` event; synthetic tests cover cross-batch order, swapped batches, same-batch order, new versus existing slots, true direct-zero ties, and replacement action identity after departure.
- Focused suite passed 42 tests across timeline, Castorice profile, scheduler, and action-order tests.
- Full `pnpm typecheck`, `pnpm lint`, and `pnpm check:architecture` passed. The earlier full run failed four tests before regenerating Scenario F. Since then, Scenario F's synthetic functional Replay was regenerated at `remembrance-echo-4` (117 inputs, deterministic victory); its Replay integration test and its per-window invariant pass. The current remaining route failures are Archer and `remembrance-moc`. The legal-input guards were not relaxed.
- The exact 44-input F Replay is not available as a local raw file. `.video-evidence/action-scheduling-audit/F-AS005-observation.json` records only its reported position metadata and is explicitly not the original Replay. The revalidated 38-input recovery is separately saved as `.video-evidence/action-scheduling-audit/F-v4-38-prefix.json`. Scenario E/F manual acceptance remains paused.
- Scenario B invariant route regenerated from the deterministic wave-one functional Replay and full invariant suite passes. Available E/F prefixes pass, including the 38-input F prefix. Playwright passes 11/11. All CI stages passed except historical UI Replay comparison, which reports an Archer Replay-digest difference while trace/checkpoint/final-state summaries match. See the validation log. Exact 44-input F boundary verification and migration of that historical digest comparison remain outstanding.
- Local continuation committed as the current AS-005 commit. Working tree was clean after commit. No push was performed. This is a partial audit closeout because the exact new F Replay and historical digest migration remain outstanding.

## Follow-up — AS-006 Hearse/Nikadory linked action

- Maintainer clarified that Scenario F input review is accepted and may be closed. The supplied attachment was preserved byte-for-byte as ignored `.video-evidence/action-scheduling-audit/F-user-accepted-79-inputs.json` (SHA-256 `26c202acbdd23eddd170e690c1598cbaa773e6306816cabf89c8e450bdcc117c`). It contains 79 inputs, despite the earlier 44-input description, and deterministically replays at its accepted stop. Scenario E remains paused. Archer's historical scenario is out of scope for this follow-up.
- Audited the existing Hearse profile, locked source configuration, and the accepted F trace. The source repeatedly sets up a Nikadory-owner / Hearse-follower ActionDelayLink with `OrderInLink=1`; the profile models Hearse's ordinary command as a request enqueued on Nikadory `turnEnded` and executed at `actionEnd`.
- In the relevant Replay, Castorice is accepted at input 76 while natural turn 26 belongs to Nikadory. Netherwing is spawned and adjusted before Nikadory turn end. The Runtime then emits `turnEnded`, enqueues and starts Hearse, and only after Hearse plus a subsequent inserted ica request does natural turn 27 start for Netherwing. This verifies the current simulator trace. The maintainer's live observation reports Netherwing first in the comparable battle state.
- Recorded this as AS-006 in the findings matrix and updated upstream/runtime/profile audits. No code change was made because the exact engine meaning of `OrderInLink=1` and its arbitration against an externally advanced new actor remain uncertain. A generic action-link/timeline representation is the investigation target. Do not infer ordering from IDs or spawn order.
- Next step is to inspect whether Timeline's existing action-order relation can represent a linked Hearse action identity without giving it a natural turn, then build a synthetic red/green counterexample before changing Runtime/Profile behavior. Keep the maintainer's live observation and F recovery separate from deterministic simulator evidence.

### Maintainer correction to AS-006 interpretation

- The previous AS-006 interpretation was wrong about Hearse's AV and the point at which its action is generated. Per maintainer clarification, Hearse's distinct action is pre-generated together with a qualifying Nikadory action, at the same AV, and always after Nikadory. Hearse receives no AV change.
- Netherwing's subsequent action-advance batch makes its action the first among all zero-AV slots, ahead of both members of the already-generated Nikadory/Hearse sequence. The current `turnEnded` insertion model loses this linked slot and incorrectly starts Hearse before Netherwing.
- Updated AS-006 from investigating to confirmed defect. Remaining implementation work is generic Timeline support for multiple distinct action slots at the same AV while preserving batch order. No code change has been made yet.


## AS-006 implementation

On phase entry and alternating owner slots, Timeline creates a distinct one-shot follower with the same exact due time and an owner-before-follower edge. The follower uses the owner's scheduling speed, without modifying panel stats. Armor delays and weakness breaks publish separate action IDs in one batch. At owner start the due follower detaches and stays at zero. The new owner slot cannot carry it away. Later advances precede pending zero slots. Hearse uses natural selection for skills 1 and 4 and retains inserted continuations 2 and 3. This implements the maintained encounter cadence, without generalizing to consecutive or nested links.

See handoff.md for D strict verification and F recovery.

## AS-007 and current acceptance

AS-007 reproduced in a synthetic Runtime fixture before the eligibility fix and now passes in both the retinue-only and independent-enemy cases. Hearse integration and six-scene invariants pass. The AS-006 order is closed by the maintainer's original-video review. [Decisions](decisions.md#as-006-evidence-closure) · [Report](report.md#as-007-and-ci-acceptance)
