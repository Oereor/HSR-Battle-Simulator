# Validation log

## AS-005 follow-up at baseline `4de71eaf5435dfd8945869c1980ceac8eed2886d`

- `pnpm vitest run tests/unit/timeline.test.ts tests/unit/castorice-profile.test.ts tests/unit/battle-scheduler.test.ts tests/unit/action-order.test.ts` — passed, 4 files / 42 tests.
- `pnpm typecheck` — passed, including Svelte check with zero errors or warnings.
- `pnpm lint` — passed.
- `pnpm check:architecture` — passed, 3 graph tests and zero graph violations/unresolved imports.
- `pnpm test` — headless build passed, then 72/74 files passed and 678/682 tests passed. Remaining failures are 3 invalid current-window inputs in `tests/integration/invariants.test.ts` (Archer, `remembrance-moc`, and `remembrance-black-echo-moc`) and 1 Replay position-context mismatch in `tests/integration/remembrance-echo.test.ts`. This suite is not green. Do not weaken `BattleRuntime.submit` legality.
- The maintainer's 44-input F Replay was not present as a local file, so the exact prefix has not been replayed or archived by this pass. Existing 38-input recovery evidence was not overwritten. AS-005 does not yet have an end-to-end Scenario F Replay proof.

### After the AS-005 follow-up edits

- Updated remembrance rule identities to `remembrance-35` and `remembrance-echo-4` because the Castorice Profile event sequence changes action scheduling.
- `node scripts/verify-scenario.mjs remembrance-black-echo-moc --functional --out-replay .video-evidence/action-scheduling-audit/remembrance-black-echo-functional-v4.json` — passed, deterministic victory at wave 2, 117 inputs. This is a synthetic functional Replay, separate from the manual 44-input evidence.
- Replaced the tracked Scenario F synthetic functional Replay with the v4 Replay. `pnpm vitest run tests/integration/remembrance-echo.test.ts` — passed 3 tests. Focused `remembrance-black-echo-moc` per-window invariant plus functional Replay test — passed 2 tests.
- Scenario B (`remembrance-moc`) route work remains incomplete. Its current invariant fixture has not passed after the current-rule action/window changes. No legal-input check was relaxed. Archer invariant route also remains failing in the earlier full-suite run.
- Latest `pnpm test` after regenerating F v4 — 73/74 files and 680/682 tests passed. Only Archer and `remembrance-moc` invariant routes remain failing with illegal current-window selections.
- `pnpm build:ui` — passed with the existing large-chunk advisory. `pnpm check:assets` — passed. `pnpm test:properties` — passed, 8 tests.
- Playwright Chromium was installed with maintainer-authorized escalation. `pnpm test:browser` — 10/11 passed. One `four generations, separate HP...` UI assertion expects `evernight:evey:2` after the third input in `remembrance-moc`, but the updated route no longer reaches that state at that prefix. This requires updating that checkpoint assertion against the current route, not skipping the test.

### Final AS-005 regression and CI pass

- `pnpm test` — passed, 74 test files / 682 tests.
- `pnpm test:browser` — passed, 11/11 after updating the Evey-generation loop and historical checkpoint IDs to current Replay windows. The test still verifies second-generation spawn, historical states, live completion, and exported Replay equality.
- `pnpm build:ui`, `pnpm check:assets`, `pnpm test:properties` — passed. UI build retains the pre-existing large-chunk warning. Assets passed with 18 avatars, 22 enemies, 172 skills, and remaining asset inventories as reported by the checker. Properties passed 8 tests.
- `pnpm typecheck`, `pnpm lint`, `pnpm check:architecture` — passed. `pnpm build:headless` passed.
- CLI damage examples `basic-damage.json`, `additional-damage.json`, and `bleed.json` completed. CLI auto Replay generation succeeded for Archer, Remembrance, and Break. `scripts/check-ui-replays.mjs /tmp` still fails only at Archer's serialized Replay digest (`892b...` current vs `c08f...` historical), while its trace, checkpoint, full-checkpoint, final-state, and count hashes match exactly. Historical migration baseline was preserved. This is the remaining known CI comparison failure.
- `node scripts/verify-scenario.mjs break-moc --functional` — passed, wave 2 victory, 124 inputs. Acheron functional passed, 193 inputs. Acheron strict `--branches 7` passed with a complete witness. Black Echo functional passed at `remembrance-echo-4`, 117 inputs, deterministic victory.
- Scenario E 449-input prefix revalidation passed and deterministically stops at `window:2917`, postAction. Scenario F original 38-input prefix revalidation passed at `remembrance-echo-4` and was saved separately at ignored `.video-evidence/action-scheduling-audit/F-v4-38-prefix.json`, stopping at `window:1806` before Hyacine skill selection.
- The exact 44-input user-supplied F Replay was not present as a local raw file. A metadata-only note is saved at ignored `.video-evidence/action-scheduling-audit/F-AS005-observation.json`; it does not claim to preserve the Replay. The AS-005 position `natural:27`/`natural:28` is therefore not yet directly replay-tested.
- Scenario B invariant fixture now mirrors current `wave-one --auto` route choices, including immediate Ultimate marker semantics. Full invariant suite passed as part of `pnpm test`.
- Local commit the current AS-005 commit contains the AS-005 fix, rule identities, regression coverage, Scenario B route, UI checkpoint updates, and audit records. No push was performed.

## AS0

- Source and repository identity inspected. The simulator was clean at baseline `9cf03a78babd84b68d20728b806974ddcbc5f353`.
- Upstream data is clean at `957e082a26122ad5a9f41d7b7746a363c7fcef25`, OSPROD Win 4.7.0.
- Engine audit is clean at `f94da7eecc63deff048f51f92fe8029df119812d`.
- Node `v26.5.0`; pnpm `11.9.0`.
- Prior profile-audit baseline reports 73 test files and 658 tests. Current baseline run is pending.

## AS1 focused red/green

- Before correction, `pnpm exec vitest run tests/unit/battle-scheduler.test.ts -t 'logically continuing'` failed. The trace showed `Independent follow-up` at entry 27 and `attackEnded` at entry 51.
- After correction, `pnpm exec vitest run tests/unit/battle-scheduler.test.ts tests/unit/action-order.test.ts tests/unit/castorice-profile.test.ts tests/unit/cyrene-profile.test.ts tests/unit/ally-profiles.test.ts tests/unit/weakness-break.test.ts tests/acheron.test.ts tests/acheron-wave.test.ts tests/mortenax-blade.test.ts` passed 9 files and 125 tests.
- A subsequent focused scheduler/action-order run passed 2 files and 10 tests after adding attack identity and execution-protection projection assertions.
- `pnpm build:headless` passed after the Runtime correction and rule-prefix changes.

## Rule-prefix revalidation

- New script: `node scripts/revalidate-prefix.mjs --input <old-exchange.json> --output <new-exchange.json>`. It verifies old-version rejection, resubmits every decision through current option IDs and checks actor/skill/action context, then replays the new export for deterministic equality.
- Scenario E: all 449 inputs accepted. Output SHA-256 `1f1155045fe939b65c6f8acef05cb9a71a7eafe6e8ddf7b52e6ad91ea77bce52`, identity `elation-30150-3:957e082a26122ad5:ec9a83803df11f64:2f7f4bcfe6b95b69:e29cd8e6b8b66196:inputs-1-f5cf5fc2b95a88f3`. Stop at tick 9068, revision 1422, trace 5432, post-action window after Silver Wolf's technique. Scenario E remains paused.
- Scenario F: all 38 inputs accepted. Output SHA-256 `e24ef460dc90c855f4abfb8f72c1ebadb259880adb7baaa16adf29356fd9dcc0`, identity `remembrance-echo-3:df756082862a34d9:inputs-1-dde66d178667d2a7`. Stop at tick 10122, revision 1145, trace 3510, before Hyacine skill selection. Scenario F manual acceptance remains paused.
- Scenario F synthetic functional fixture regenerated at rule prefix `remembrance-echo-3`. Verification reported victory, wave 2, 122 inputs, deterministic replay.

## Full validation attempt

- `pnpm typecheck` passed, including TypeScript and Svelte checks with zero diagnostics.
- `pnpm lint` passed.
- `pnpm check:architecture` passed its three graph tests and reported zero violations or unresolved imports.
- `pnpm build:headless` passed. `pnpm build:ui` passed with the existing large-chunk advisory.
- `pnpm test:properties` passed all 8 tests.
- `pnpm exec vitest run tests/integration/remembrance-echo.test.ts` passed all 3 tests after correcting its assertion to inspect trace labels and the explicit victory kind.
- `pnpm exec vitest run tests/unit/battle-scheduler.test.ts tests/unit/action-order.test.ts` passed all 10 tests.
- Full `pnpm test` initially built headless successfully, then failed three tests. The `remembrance-moc` and Scenario F per-input invariant fixtures used obsolete selections after legal windows diverged under the new rules. The Scenario F sequence has since been regenerated from the current-version `functional.json` Replay and its invariant test passes. The remembrance echo assertion checked `actionResumed` as a trace kind although the trace model records event labels as `kind: 'event'`; its corrected focused test passes.
- `pnpm test:browser` initially could not bind the local preview port in the sandbox. The approved rerun started the preview server, but all 11 Playwright tests stopped before page execution because the configured Chromium headless executable is absent. Browser binaries were not downloaded.
- After refreshing Scenario F, `pnpm test` built headless and ran 74 test files. Result: 73 files passed, one file had a single failure, and 676 tests passed out of 677. The remaining failure is the `remembrance-moc` per-input invariant fixture, which submits an obsolete selection after the current legal window diverges. Do not claim six scenarios passed. The E/F decision prefixes and F functional fixture have independent deterministic validations recorded above.
- A temporary legal-option fallback experiment did not produce a valid `remembrance-moc` completion route and was discarded. The old route requires deliberate decision revalidation. Its fixture remains untouched to preserve the original evidence.

## AS-006 follow-up verification

- Confirmed `TurnBasedGameData` remains at `957e082a26122ad5a9f41d7b7746a363c7fcef25`.
- Preserved the user attachment unchanged at ignored `.video-evidence/action-scheduling-audit/F-user-accepted-79-inputs.json`. SHA-256 matches the source attachment: `26c202acbdd23eddd170e690c1598cbaa773e6306816cabf89c8e450bdcc117c`. Parsed metadata is 79 inputs, rule identity `remembrance-echo-4:df756082862a34d9:inputs-1-dde66d178667d2a7`, tick 30328, revision 3331, trace 10258, paused in a `target` window for `netherwing:7`.
- `BattleRuntime.replay(createScenarioDefinition(...), replay)` passed and produced 10,258 history entries with the same accepted stop.
- The relevant trace confirms current Runtime order: Castorice inserted action in Nikadory turn 26; `netherwing:7` spawn and `timelineAdjusted`; Nikadory `turnEnded`; Hearse request enqueued and action started; after the Hearse and ica inserted actions, `netherwing:7` natural turn 27 started. This is a deterministic Runtime observation only.
- Static configuration review confirmed the repeated `SetupActionDelayLink` owner/follower/order fields and `ForceSyncActionDelayLink` phase path. No AS-006 code test or behavior change was made because official link arbitration remains underdetermined. Existing validation outcomes above are historical AS-005 results, not a fresh full-CI run for this follow-up.

## Maintainer correction

- The earlier AS-006 interpretation that Hearse was simply generated after Nikadory's turn ended was incorrect. The maintainer clarified that the linked Hearse action is pre-generated alongside a qualifying Nikadory action, at the same AV, ordered immediately after Nikadory. Hearse's AV never changes. Netherwing's later advance batch orders its action before all the already-zero slots, including Nikadory and Hearse.
- This changes the defect classification from an uncertain link-order question to a confirmed missing linked action slot in the profile model. `Timeline` is currently keyed by entity and supports only one slot per entity. The implementation design and tests remain outstanding. No fresh code test or full CI was run after this clarification.

## AS-006 revalidation

D uses acheron-6 and F uses remembrance-echo-5. The accepted F v4 archive stays intact. The ignored .video-evidence/action-scheduling-audit/F-AS006-v5.json replays all 79 decisions through matching actor, window kind and option sets. Batches 49 and 54 move natural:30 and natural:31 together by 1000 and 2500 AG. After Nikadory starts, batch 64 advances only netherwing:7. Turn 27 starts with natural:46 before Hearse. Inspector stops at tick 28270, revision 3100, trace 9591, window:4378 (continue/end). E remains paused.

D functional victory passes, but the observed search diverges at frame 12990 (347533 recorded). After operation 110 Lingsha advances Fuyuan during Nikadory's turn. Fuyuan now acts before conquest spawns. The historical witness hits the spawned units. Verify whether the footage shows Fuyuan before or after Hearse and whether its action-bar slot is already at zero during the second attack. Preserve all strict assertions pending evidence.

## AS-007 local validation

The two phase-depletion cases in `tests/unit/battle-scheduler.test.ts` failed before the Runtime fix, with the related unit at 1000 HP. The corrected cases and existing scheduling and energy checks passed. The focused Hearse, legality, and six-scene invariant run passed 32 tests. The F functional route was regenerated with `node scripts/verify-scenario.mjs remembrance-black-echo-moc --functional --out-replay <new-file>` and verified at two-wave victory with 117 inputs. The old fixture remains in the baseline commit.

The workflow was checked locally on Windows with Node 24.21.0 and pnpm 11.9.0. GitHub CI uses Ubuntu and Node 22. Wall-clock measurements include the command startup and any pnpm dependency verification.

| Command | Result | Elapsed |
| --- | --- | ---: |
| `pnpm install --frozen-lockfile` | Passed | 3.89 s |
| `pnpm typecheck` | Passed on rerun after correcting a test callback's return type. Svelte reported zero errors and warnings | 75.88 s |
| `pnpm lint` | Passed | 26.05 s |
| `pnpm check:architecture` | Passed, 3 rule tests, zero violations | 9.22 s |
| `pnpm test` | Passed, Headless build, 1 synthetic frontier test and 687 Vitest tests in 74 files | 50.77 s |
| `pnpm build:ui` | Passed, Vite reported a chunk above 500 kB | 9.47 s |
| `pnpm damage examples/basic-damage.json` | Passed | 2.95 s |
| `pnpm damage examples/additional-damage.json` | Passed | 2.58 s |
| `pnpm damage examples/bleed.json` | Passed | 2.96 s |
| `pnpm check:assets` | Passed | 2.75 s |
| `pnpm exec playwright install --list` | Confirmed matching cached Playwright 1.62.1 Chromium Headless Shell v1234 | 7.84 s |
| `PLAYWRIGHT_REUSE_SERVER=1 pnpm test:browser --reporter=list` | Passed, all 11 browser tests | 81.74 s |

The explicit local Playwright install stalled and was interrupted. The browser run used matching cached Chromium. The first browser invocation did not exit with Playwright managing its local preview. The successful rerun used `pnpm preview --host 127.0.0.1 --port 4198 --strictPort` and enabled preview reuse. The Linux system-dependency install is specific to the Ubuntu workflow.

The manual Scenario D command with `--strict --branches 1 --resume <temp-file> --json` resumed from 1 to 2 explored trials across two invocations, reporting an incomplete witness and exit 2 both times. The synthetic frontier test separately verifies successful witness replay and rejects a tampered trace. The historical strict route is outside routine acceptance. Tracked Scenario D footage-derived checks and data, its witnesses, and the Migration Baseline files have no diff against `bf0f023`. Private E/F files at the recorded paths were unavailable locally, so their archive contents were not rechecked or migrated.

Local commits include `c578629` for the engine and regressions, `39b238a` for the audit rulings, and the CI and documentation commit containing this log. No changes were pushed.

Typecheck, lint, architecture and D/F functional verification passed. Full pnpm test results follow.

- FAIL  |headless| tests/integration/acheron-moc.test.ts > resumes a bounded observed frontier, replays the two-wave witness and rejects tampering
- Test Files  1 failed | 73 passed (74)
- Tests  1 failed | 684 passed (685)

## P0 lifecycle follow-up validation

The added Hearse regression first failed on the previous implementation. At the depleting action checkpoint the conquest marks were gone, but the enemy formation was empty. It now contains the original Limbo Nikadory without an ordinary attack target. The engine test samples the queued stage and verifies one recovery request start and completion, with and without an independent enemy. The maintained Scenario F Replay verifies in-progress and recovered checkpoints, completes both waves with 117 inputs, and replays deterministically. The previous synthetic F Replay remains available at `b1330e5716f4d0cd660c82e2442ac953e0982c29`.

Local workflow used Windows, Node 24.21.0 and pnpm 11.9.0. Frozen install, typecheck, lint, architecture, headless and UI builds, all three damage examples and asset validation passed. Architecture reported three passing rule tests and no violations. `pnpm test` passed the synthetic frontier test and all 687 Vitest tests across 74 files, including the six maintained scenes. Vite reported the existing chunk-size warning.

The Playwright install command completed with the matching Chromium v1234 in a writable task cache. The Windows dependency probe reported WMI access denied. The browser suite reused the local preview and passed all 11 tests. Ubuntu's system-dependency installation was outside this Windows run. No historical witness or manual observation was rerun for this validation.
