# Decisions

## Confirmed constraints

- Keep the Profile Semantic Audit results and six scenario identities intact.
- Keep Scenario F manual acceptance and Scenario E paused.
- Do not change the global `Character_ChainSkill` ordering to explain OBS-AS-002.
- Treat input acceptance, request creation, execution eligibility, and execution start as distinct moments.
- Compare priority only among requests eligible to start at the current legal boundary.
- Protect a logically continuing attack across temporary absence of a physical `AttackFrame`. Internal settlement, synchronous callbacks, and required lifecycle cleanup must still run.
- Runtime scheduling must not special-case a character, skill, or scenario identifier.

## Pending implementation decisions

The representation of an ongoing attack guard and any additional scheduling primitive remain undecided until the synthetic failure and existing continuation profiles establish the minimum required change.
