# Decisions

## Confirmed constraints

- Keep the Profile Semantic Audit results and six scenario identities intact.
- Keep Scenario F at its maintainer-accepted 79-input stop and Scenario E paused.
- Do not change the global `Character_ChainSkill` ordering to explain OBS-AS-002.
- Treat input acceptance, request creation, execution eligibility, and execution start as distinct moments.
- Compare priority only among requests eligible to start at the current legal boundary.
- Protect a logically continuing attack across temporary absence of a physical `AttackFrame`. Internal settlement, synchronous callbacks, and required lifecycle cleanup must still run.
- Runtime scheduling must not special-case a character, skill, or scenario identifier.

## Implemented decisions

- Keep the existing `deferredAttack` as the representation of logical attack continuity. Derive execution protection from it instead of adding a parallel scheduler state bit.
- Keep the existing request stages. The action-order view uses `runnable` and a waiting reason to distinguish eligibility and protection without a redundant public lifecycle stage.
- Evaluate `canStart()` before priority sorting. Retain enqueue sequence as the stable tie-breaker.
- Preserve timeline causality when a newly created actor is immediately advanced. Entity creation seeds a future action slot; a later `advanceBatch` adjustment is a distinct state transition that can establish a same-AV action-order relation. Direct zero-AG initialization remains reserved for configurations supported as such by evidence. Do not infer a relation from summon order or entity identity.

## AS-005

Castorice's upstream ability creates the servant and subsequently applies `ModifyActionDelay(-1)` in the same ordered OnStart chain. Model these as spawn with the ordinary initial action seed followed by the existing generic `advanceBatch` ratio 1. This preserves an adjustment event and the timeline's normal batch ordering semantics. Do not alter `Character_ChainSkill` priority or tie behavior. Evernight's explicit zero-ratio spawn and direct `SetActionDelay(0)` behavior are recorded separately and are not changed without evidence that they represent a later adjustment whose semantic identity is currently lost.

## AS-006

Confirmed source and maintainer facts: Hearse and Nikadory are separate entities. On a qualifying Nikadory action generation, the linked Hearse action is already in the action sequence at the same AV, immediately after Nikadory. Hearse itself receives no AV adjustment. A later advance batch that brings Netherwing to zero AV orders Netherwing before the units already at zero, including both linked actions. The current profile instead creates Hearse's action as a `turnEnded` action-end request. This is a confirmed profile-model defect. Preserve distinct action identities and encode the ordering generically. Remaining design work is to extend Timeline's slot identity beyond its current one-slot-per-entity map without changing the established cross-batch adjustment behavior.

The accepted F input file is preserved byte-for-byte, outside Git, at `.video-evidence/action-scheduling-audit/F-user-accepted-79-inputs.json`.

## Pending verification

- OBS-AS-002 cannot be reproduced without a Tribbie Profile, which is explicitly out of scope. Preserve the upstream callback and display uncertainty documented in `unresolved-questions.md`.
- The legacy unversioned `functional-inputs.json` path for `remembrance-moc` diverges at its seventh input after the corrected legal window flow. Rebuild a versioned route before treating that fixture as a current-rule invariant. Do not reinterpret the mismatch as evidence against the guard fix.
