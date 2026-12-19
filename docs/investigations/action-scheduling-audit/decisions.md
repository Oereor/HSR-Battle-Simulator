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

## AS-006 implementation

On phase entry and alternating owner slots, Timeline creates a distinct one-shot follower with the same exact due time and an owner-before-follower edge. The follower uses the owner's scheduling speed, without modifying panel stats. Armor delays and weakness breaks publish separate action IDs in one batch. At owner start the due follower detaches and stays at zero. The new owner slot cannot carry it away. Later advances precede pending zero slots. Hearse uses natural selection for skills 1 and 4 and retains inserted continuations 2 and 3. This implements the maintained encounter cadence, without generalizing to consecutive or nested links.

See handoff.md for D strict verification and F recovery.

## AS-006 evidence closure

The maintainer rechecked Scenario D's original video and confirmed the order produced by the AS-006 linked slots. In the corrected order Fuyuan acts before Hearse's bind. The historical witness targeted conquest units after their spawn. Frame 12990 and its historical 347533 reading remain in the source data. The strict witness is a research artifact awaiting reinterpretation under the corrected order. The two-wave functional route remains an acceptance check.

## AS-007 lifecycle

The phase owner receives its own `phaseDepleted` event while its committed state is pending phase entry. Related cleanup and callbacks finish before new inputs or independent actions. The existing execution checks enforce that boundary after valid dispatch. Hearse releases the surviving dependants in the depletion callback. Its phase entry keeps the entry-specific reset and modifier handling.
