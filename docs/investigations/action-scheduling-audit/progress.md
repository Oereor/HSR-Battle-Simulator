# Progress

## AS0 — baseline recorded

- Simulator baseline: `9cf03a78babd84b68d20728b806974ddcbc5f353`, branch `main`, initially clean.
- Upstream `TurnBasedGameData`: `957e082a26122ad5a9f41d7b7746a363c7fcef25`, OSPROD Win 4.7.0 (`D17377843_A17211182_L17175930`).
- Engine investigation: `HSR-Battle-Engine-Audit` revision `f94da7eecc63deff048f51f92fe8029df119812d`.
- Runtime environment: Node `v26.5.0`, pnpm `11.9.0`.
- Profile audit validation recorded 73 files and 658 tests at its baseline. Current scripts include `typecheck`, `lint`, `test`, invariant/property tests, architecture checks, UI build, browser tests, and scenario verification scripts.
- Six active rules are recorded in `profile-semantic-audit/current.txt`. Scenario F handoff points to the 38-input `F-new.json` prefix. Per maintainer direction, this audit will not attempt to locate or replace newer manual acceptance material. Scenario E remains paused with its 449-input prefix.
- Runtime inspection confirms `readyRequests()` checks active attack or exclusive frames. An unfinished attack can also reside in `AbilityFrame.deferredAttack`, which that check does not inspect. Focused tests and full source trace remain pending.

## Next

AS1 counterexamples and lifecycle review, then AS2 upstream source trace. No profile or scenario rules have been modified.
