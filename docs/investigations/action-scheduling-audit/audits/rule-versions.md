# Rule identity and preserved prefixes

The generic scheduler contract changed. All six active scenario rule prefixes were advanced even where a functional route did not exercise the defective path. The input fingerprints remain unchanged. The prior identities are retained in `docs/investigations/profile-semantic-audit/baseline.txt` and in Git history before this audit. Current identities are in `docs/investigations/profile-semantic-audit/current.txt`.

| Scenario | Previous prefix | Current prefix | Prefix validation |
| --- | --- | --- | --- |
| Archer MoC | `wave-one-18` | `wave-one-19` | Functional Replay and Archer/Profile regressions |
| Remembrance MoC | `remembrance-33` | `remembrance-34` | Functional replay and UI/history checks |
| Acheron MoC | `acheron-4` | `acheron-5` | Functional replay and scheduler/profile regressions |
| Break MoC | `break-3` | `break-4` | Functional replay and break/turbulence regressions |
| Elation MoC | `elation-30150-2` | `elation-30150-3` | 449-input existing Scenario E prefix resubmitted through current legal windows |
| Remembrance Black Echo MoC | `remembrance-echo-2` | `remembrance-echo-3` | 38-input existing Scenario F prefix resubmitted through current legal windows; functional fixture regenerated |

AS-005 changes Castorice's profile event sequence in both remembrance scenarios. The code now uses `remembrance-35` and `remembrance-echo-4` to distinguish the corrected behavior from the prior model. Scenario F's synthetic functional Replay was regenerated and deterministically completes. The manual E/F prefixes have not been revalidated for this follow-up; the exact maintainer-provided 44-input F artifact is still absent locally. Scenario B's invariant route is still being revalidated and is not passing yet. Do not describe these identity bumps as completed manual Replay migration.

`scripts/revalidate-prefix.mjs` deliberately rejects the old version under the new definition, then submits each old decision against the current window, checks option IDs and action context, exports a new Replay, and confirms deterministic re-execution. It writes a new output with exclusive creation and never replaces the source. The new E/F audit-only outputs are local ignored files at `.video-evidence/action-scheduling-audit/E-v3-prefix.json` and `F-v3-prefix.json`. Their SHA-256 values and stop positions are recorded in the validation log. The original F artifact remains unchanged.

## AS-006 implementation

On phase entry and alternating owner slots, Timeline creates a distinct one-shot follower with the same exact due time and an owner-before-follower edge. The follower uses the owner's scheduling speed, without modifying panel stats. Armor delays and weakness breaks publish separate action IDs in one batch. At owner start the due follower detaches and stays at zero. The new owner slot cannot carry it away. Later advances precede pending zero slots. Hearse uses natural selection for skills 1 and 4 and retains inserted continuations 2 and 3. This implements the maintained encounter cadence, without generalizing to consecutive or nested links.

See handoff.md for D strict verification and F recovery.

## AS-007 active identities

The dispatch rule is generic. The current Hearse Profile is the only registration of `phaseDepleted`, so D advances from `acheron-6` to `acheron-7` and F advances from `remembrance-echo-5` to `remembrance-echo-6`. Schema 3 and input fingerprinting stay the same. The other four scenario rules have no behavior change from this correction.

The baseline `bf0f023efa21a678ebfdb2434fe10b1b4fc9bf61` retains the former tracked F functional Replay and the AS-006 implementation. The newly generated F fixture is synthetic and is validated under the new identity. Original video observations, historical witnesses and private E/F snapshots retain their own identities and bytes.

The Limbo follow-up advances the four active scenarios that schedule phase recovery. Remembrance uses `remembrance-36`, Acheron uses `acheron-8`, Elation uses `elation-30150-4`, and Remembrance Black Echo uses `remembrance-echo-7`. Hearse's named inserted ability is part of the profile input identity for Acheron and Remembrance Black Echo. Their prior identities and the previous synthetic F fixture are available at `b1330e5716f4d0cd660c82e2442ac953e0982c29`. The active F fixture was generated from current legal windows by the existing synthetic driver. No manual observation prefix was migrated.
