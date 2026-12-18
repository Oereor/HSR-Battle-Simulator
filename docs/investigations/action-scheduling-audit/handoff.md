# Recovery

Work from `HSR-Battle-Simulator` on the current branch. Read this directory's `TASK.md`, `PLANS.md`, `progress.md`, `decisions.md`, `unresolved-questions.md`, and `validation-log.md` first. The locked data and source revisions are in `progress.md`.

Scenario F remains paused. The existing recovery reference is `docs/investigations/profile-semantic-audit/handoff.md`, which describes the 38-input prefix stopping before Hyacine's skill selection. Do not modify ignored `.video-evidence/` artifacts. Scenario E remains paused and its recovery reference is `docs/investigations/scenario-e/handoff.md`.

Latest audit implementation is persisted in commit `6fb17e1` for AS0 and the working tree changes in the current continuation commit. Runtime correction and synthetic regressions are implemented. Read `report.md` and `validation-log.md` for known incomplete validation.

The audit's current stop position is after core code/doc changes and partial AS6 validation. The Scenario F entry in `tests/fixtures/functional-inputs.json` has been refreshed from the current-version functional Replay and passes the focused invariant test. Full `pnpm test` still needs a current-rule route for the unversioned `remembrance-moc` fixture. The Scenario F manual prefix is separately version-revalidated and remains paused. Browser tests need the configured Playwright Chromium executable installed before they can start pages. Resume with route regeneration, then run full tests and six-scenario Replay checks.

Scenario F next manual acceptance recovery points remain as documented by `docs/investigations/profile-semantic-audit/handoff.md`, before Hyacine skill selection. Keep Scenario E paused at the position in `docs/investigations/scenario-e/handoff.md`. Do not modify ignored `.video-evidence/` artifacts. Do not infer global request priority from a single final ordering. Any further Runtime rule needs a synthetic counterexample, regression, and source/evidence note. Local commits are permitted. Do not push.
