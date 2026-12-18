# Validation log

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
