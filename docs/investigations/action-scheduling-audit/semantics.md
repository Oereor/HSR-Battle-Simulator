# Scheduling semantics

## Dimensions

| Dimension | Contract |
| --- | --- |
| Input acceptance | A window may accept an operation intent even while an independent action cannot start. An accepted Ultimate is recorded as an intent and immediately creates its queued request. |
| Request generation | A request exists only after the effect or callback that enqueues it commits. A trigger condition alone does not establish that a request is already queued. |
| Execution boundary | An independent request starts only at a scheduler boundary appropriate to its phase, such as an action end, attack end, idle point, or wave end. |
| Execution eligibility | Recheck actor policy, request predicate, skill existence, and skill legality against current committed state before start. |
| Execution protection | A physical attack frame, an exclusive frame, or a still-open deferred attack protects its logical action. Protection permits internal state updates, synchronous callbacks, damage settlement and required lifecycle cleanup. It blocks unrelated independent starts. |
| Priority | Compare only requests that are eligible at the same legal boundary. Use enqueue sequence to stabilize ties. Do not infer a global game priority from one final ordering. |
| Lifecycle | Track accepted intent, queued request, preparation, targeting, execution, completion, and cancellation separately. A request starts, completes, or cancels at most once. |

## General principles

1. The window that accepts input and the scheduler boundary that permits an independent request to start are separate concepts.
2. Priority is compared only among requests currently eligible to execute.

## Attack identity and protection

An `AttackFrame` can be popped between configured segments while its `AbilityFrame.deferredAttack` retains the logical attack ID, accumulated targets, toughness records, defeat batch, and callbacks. The missing physical frame does not end that logical attack. A follow-up, extra action, or queued Ultimate cannot start in this gap. A reservation input can still accept an Ultimate. Once the chain reaches its actual completion and attack-end callbacks finish, the guard is released and eligible requests can run.

This distinction covers Mortenax's multi-phase breath and Silver Wolf LV.999's grouped enhanced Basic. It also applies to any profile using `completion: 'action'` and a later `chainEnd` segment. An ability that merely has multiple actions does not automatically share one attack identity. The profile must express the continuation through the existing attack completion fields.

## Request presentation

The action-order projection retains the existing `RequestStage` lifecycle and `runnable` flag. It orders runnable candidates before non-runnable entries. Waiting requests can report that execution protection is active. A queued Ultimate reservation has both an `ultimateIntent` trace and a generated queued request. No new public stage is needed for this audit.

## OBS-AS-002 interpretation

Configuration evidence establishes that Tribbie has several callback paths capable of requesting the same insert Ability. The primary `OnListenAfterSkillUse` path requires an Ultra event, status/target predicates, an unused insert count, and an enemy. The inserted ability is marked `ShowInActionBar`. The config supports request generation from a callback and visible queue presentation. It does not establish the exact runtime instant of callback dispatch or whether the portrait's observed appearance is delayed by rendering.

Cyrene's current Profile enqueues Demiurge's chain-priority extra turn in the Ultimate plan and may enqueue the Story action on `skillEnded`. The repository has no Tribbie Profile, as confirmed by the maintainer. This audit does not add one, so the exact cross-profile event timing cannot be replayed locally. Do not alter `Character_ChainSkill` priority from this observation alone. The unresolved field experiment is to record Demiurge's entry and the Tribbie portrait during the same continuous transition, including the first skill-choice frame and any intervening UI refresh.
