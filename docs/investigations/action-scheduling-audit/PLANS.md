# Work plan

1. **AS0 Baseline**. Record source and upstream revisions, test baseline, six scenario identities, F/E pause state, and recovery references. Preserve ignored evidence without modifying it.
2. **AS1 Runtime audit**. Trace request lifecycle and protection gates. Build minimal synthetic counterexamples for deferred attacks and check normal completion, early termination, defeat, empty targets, wave clearing, phase transition, and errors.
3. **AS2 Configuration audit**. Trace Cyrene, Demiurge, and Tribbie data plus shared insertion fields and predicates. Cross-reference the Engine Audit. Separate configuration facts from runtime inferences and open maintainer questions when needed.
4. **AS3 Contract**. Update action-order, battle-runtime, and runtime-decisions specifications with distinct scheduling dimensions and the reservation/execution boundary rules.
5. **AS4–AS5 Tests and correction**. Add failing generic tests first, correct only confirmed defects, preserve established insertion windows, and check request projections and replay determinism.
6. **AS6 Validation and handoff**. Run full repository validation and six scenario regressions, document unverified semantics and any failures, update F recovery guidance, and commit each completed independent unit locally.

## Acceptance

- The derived-attack false negative is reproduced and has a focused regression test.
- Reservation windows and independent action start boundaries are separately represented in the contract.
- Only eligible requests participate in priority ordering.
- Existing insertion cases, especially Archer's legal insertion opportunities, retain their asserted outcomes.
- All evidence and uncertainty are recoverable from this directory and linked source locations.
