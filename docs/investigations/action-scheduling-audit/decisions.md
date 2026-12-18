# Decisions

## Confirmed constraints

- Keep the Profile Semantic Audit results and six scenario identities intact.
- Keep Scenario F manual acceptance and Scenario E paused.
- Do not change the global `Character_ChainSkill` ordering to explain OBS-AS-002.
- Treat input acceptance, request creation, execution eligibility, and execution start as distinct moments.
- Compare priority only among requests eligible to start at the current legal boundary.
- Protect a logically continuing attack across temporary absence of a physical `AttackFrame`. Internal settlement, synchronous callbacks, and required lifecycle cleanup must still run.
- Runtime scheduling must not special-case a character, skill, or scenario identifier.

## Implemented decisions

- Keep the existing `deferredAttack` as the representation of logical attack continuity. Derive execution protection from it instead of adding a parallel scheduler state bit.
- Keep the existing request stages. The action-order view uses `runnable` and a waiting reason to distinguish eligibility and protection without a redundant public lifecycle stage.
- Evaluate `canStart()` before priority sorting. Retain enqueue sequence as the stable tie-breaker.

## Pending verification

- OBS-AS-002 cannot be reproduced without a Tribbie Profile, which is explicitly out of scope. Preserve the upstream callback and display uncertainty documented in `unresolved-questions.md`.
- The legacy unversioned `functional-inputs.json` path for `remembrance-moc` diverges at its seventh input after the corrected legal window flow. Rebuild a versioned route before treating that fixture as a current-rule invariant. Do not reinterpret the mismatch as evidence against the guard fix.
