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

## Next

Regenerate the two invalid legacy scenario paths under current legal windows, install/enable the configured Playwright browser in the normal development environment, then rerun full CI and six-scenario Replay checks. Do not modify Scenario E/F paused manual acceptance state.
