# Recovery

## AS-005 continuation — current stop

The current pushed base for this follow-up was `4de71eaf5435dfd8945869c1980ceac8eed2886d`. The working tree contains uncommitted continuation edits. Read the AS-005 sections in `progress.md`, `validation-log.md`, `audits/upstream.md`, and `unresolved-questions.md` before changing files.

The Castorice correction is modeled as ordinary spawn followed by `advanceBatch` ratio 1. Focused scheduler tests (42 tests), typecheck, lint, and architecture checks pass. Full tests fail four cases. Preserve legal input checks and investigate these routes before committing.

The maintainer-provided 44-input F Replay was given in chat but its exact raw JSON has not been archived. `.video-evidence/action-scheduling-audit/F-AS005-observation.json` preserves only the reported location and semantics, and explicitly is not the raw Replay. The existing 38-input manual recovery file and Scenario E prefix remain intact. Archive the exact payload under ignored `.video-evidence/action-scheduling-audit/` before replaying it.

The Scenario B route and full invariant suite pass. Available E/F prefixes, synthetic functional replays, browser tests, and almost all CI checks pass. The full test matrix and Playwright suite are green. The historical CLI/UI Replay comparison still fails on an Archer serialization digest although trace/checkpoint/final state match. The exact 44-input F JSON remains unavailable locally, so the reported candidate boundary cannot yet be replayed. Do not mark the full audit closed until those two items are resolved and the reported F boundary selects Netherwing uniquely without `avTie`.

Ignored local F recovery file: `.video-evidence/action-scheduling-audit/F-v4-38-prefix.json`. It has 38 decisions and stops before Hyacine skill selection at tick 10126, revision 1145, trace 3514, `window:1806`. This is the revalidated prior prefix, not the newer 44-input Replay. The metadata-only position record is `.video-evidence/action-scheduling-audit/F-AS005-observation.json`.

Scenario E remains paused at its prior 449-input recovery state. No manual E/F route was continued.

Scenario E and F manual acceptance stay paused. AS-003 remains non-blocking and unresolved.

Work from `HSR-Battle-Simulator` on the current branch. Read this directory's `TASK.md`, `PLANS.md`, `progress.md`, `decisions.md`, `unresolved-questions.md`, and `validation-log.md` first. The locked data and source revisions are in `progress.md`.

Scenario F remains paused. The existing recovery reference is `docs/investigations/profile-semantic-audit/handoff.md`, which describes the 38-input prefix stopping before Hyacine's skill selection. Do not modify ignored `.video-evidence/` artifacts. Scenario E remains paused and its recovery reference is `docs/investigations/scenario-e/handoff.md`.

Latest audit implementation is persisted in commit `6fb17e1` for AS0 and the working tree changes in the current continuation commit. Runtime correction and synthetic regressions are implemented. Read `report.md` and `validation-log.md` for known incomplete validation.

The audit's current stop position is after core code/doc changes and partial AS6 validation. The Scenario F entry in `tests/fixtures/functional-inputs.json` has been refreshed from the current-version functional Replay and passes the focused invariant test. Full `pnpm test` still needs a current-rule route for the unversioned `remembrance-moc` fixture. The Scenario F manual prefix is separately version-revalidated and remains paused. Browser tests need the configured Playwright Chromium executable installed before they can start pages. Resume with route regeneration, then run full tests and six-scenario Replay checks.

Scenario F next manual acceptance recovery points remain as documented by `docs/investigations/profile-semantic-audit/handoff.md`, before Hyacine skill selection. Keep Scenario E paused at the position in `docs/investigations/scenario-e/handoff.md`. Do not modify ignored `.video-evidence/` artifacts. Do not infer global request priority from a single final ordering. Any further Runtime rule needs a synthetic counterexample, regression, and source/evidence note. Local commits are permitted. Do not push.
