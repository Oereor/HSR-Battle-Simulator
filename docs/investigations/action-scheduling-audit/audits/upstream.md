# Upstream configuration audit

## Source identity

All paths below refer to `TurnBasedGameData` commit `957e082a26122ad5a9f41d7b7746a363c7fcef25`, OSPROD Win 4.7.0 (`D17377843_A17211182_L17175930`). Locations are JSON Pointers into the checked-in source.

## Cyrene and Demiurge

- `Config/ConfigAbility/Avatar/Avatar_Cyrene_00_Ability.json#/AbilityList/7/OnStart/13` reaches Phase02 `/AbilityList/8`; the Phase02 `/OnStart/7` creates servant ID 11415. The existing Engine Audit case study 11 traces the servant skill and its references. This creates the entity and prepares the ability chain, but does not alone prove scheduler timing.
- `Config/ConfigAbility/Servant/Servant_CyreneServant_00_Ability.json#/AbilityList/3/OnStart/1` is a `TurnInsertAction` with `PrepareAbilityName=Servant_CyreneServant_00_FormationReset`, `SkillType=ControlSkill02`, `InsertActionPriority=Character_ChainSkill`, and `PlayReadyAnim=false`. The named prepare ability is defined in the same file at `/AbilityList/25`.
- The parallel Skill01 ready path is `/AbilityList/0/OnStart/2` and also declares `Character_ChainSkill`. This shared enum does not specify the simulator's `reaction`, `chain`, `standard`, or `afterUltimate` ordering, nor when the request becomes visible.
- `Config/ConfigAbility/Servant/Servant_CyreneServant_00_Ability.json#/GlobalModifiers/MServant_CyreneServant_00_AmazingBuff_Player/_CallbackList/1` contains an `OnAfterSkillUse` branch with a `PredicateTaskList` checking `ByCurrentSkillName=Skill11`, then a `TurnInsertAction`. The request prepares the same named FormationReset ability, auto-casts at `AllEnemy`, tags the request, ignores BP decrement, and has `OnInsertAbort` cleanup. Static fields expose a request and cleanup path. Exact dispatch time remains runtime-dependent.
- Additional Cyrene TurnInsertAction uses include OnStack paths for Mydeimos in `/GlobalModifiers/MServant_CyreneServant_00_AmazingBuff_Mydeimos/_CallbackList/1` and task-template retry paths. They have distinct actor, skill-index, abort, and tag fields. Do not collapse them into the chain-skill request.
- In the simulator, `src/battle/profiles/allies/cyrene.ts` enqueues `德谬歌·额外回合` in `summon()` through `extraDemiurge()`. The Story request is created by `nextStory()` when the threshold and live-enemy predicate pass, including from the `skillEnded` listener for Cyrene's Ultimate. These are current profile facts, not a full implementation of every upstream TriggerAbility.

## Tribbie

- `Config/ConfigAbility/Avatar/Avatar_Tribbie_00_Ability.json#/AbilityList/7/Modifiers/MAvatar_Tribbie_00_Passive_Listen/_CallbackList/1` has `Event=OnListenAfterSkillUse`. Its `ByAny` branches require an Ultra and appropriate control/disable-action and target-intersection predicates, with a rank-six alternative. A nested predicate checks either `MAvatar_Tribbie_00_CanTriggerInsertTag` or the rank-six plus target-intersection condition. The success path removes the tag, sets `OnInsertAbort_Flg=1`, checks `ByHaveEnemyAlive`, then issues `TurnInsertAbility`.
- That request points to `Avatar_Tribbie_00_Insert`, targets `AllEnemy`, sets `InsertAbilityPriority=AvatarInsertAttackSelf`, `CanRunOnUnselectableTarget=true`, `ShowInActionBar=true`, and `PreCheck` of `TurnInsertAbilityCondition(Type=AbilityOwnerInsertUnusedCount, Count=1)`.
- The same insert ability can be requested from `OnCustomEvent`, `OnWaveMonster`, and `OnListenInsertAbilityFinish` paths. Those paths are not proof that a request was created during Cyrene's Ultimate in the reported encounter.
- `AbilityList/9/OnInsertAbort` retries only when its caster is alive, not disabled or controlled, its abort flag is set, and an enemy remains. It then reissues the same insert Ability with the unused-count precheck and clears the abort flag. This is an explicit abort/retry lifecycle path.
- The action bar flag supports configured visibility once an insert Ability exists. It does not say whether visibility is synchronous with request creation or whether UI rendering can delay the portrait.
- No Tribbie Profile exists in the simulator registry. Per maintainer direction, adding that profile is out of scope for this audit.

## Field coverage and limits

The three requested files were searched for `TurnInsertAction`, `TurnInsertAbility`, `TurnInsertAbilityCondition`, `TriggerAbility`, `InsertActionPriority`, `InsertAbilityPriority`, `CanInsertUltraSkill`, `FollowSameTagNormalAction`, `PrepareAbilityName`, `OnInsertAbort`, and `ActivePredicate`. The selected Cyrene and Tribbie request records expose the fields summarized above. The two priority enums are not directly comparable. The observed three files do not establish a generic meaning for `CanInsertUltraSkill` or `FollowSameTagNormalAction`; absence in these files is not a global absence. Dynamic values and private hashes in the larger callbacks remain unexpanded where they do not decide request phase or request timing.

`HSR-Battle-Engine-Audit/07-case-studies/11-cyrene.md` is the cross-file servant and ability-chain reference. `HSR-Battle-Engine-Audit/06-resource-scheduling/report.md`, especially SCH-005 and SCH-007, documents the broader limits of statically inferring scheduler order. Neither report claims a reconstructed official scheduler.

## AS-005 — summon creation and later action adjustment

All evidence below is from the locked `TurnBasedGameData` revision above. This evidence is kept separate from inferred runtime implementation details.

- Castorice's `Avatar_Castorice_00_Ability.json#/AbilityList/8/OnStart/3` creates the Netherwing servant. In the same ability's `OnStart` sequence, `/AbilityList/8/OnStart/10` is `ModifyActionDelay` on `CasterServant` with `AddNormalizedValue=-1` (source lines 1540–1570). The event sequence therefore distinguishes entity creation from a subsequent full action-delay reduction. The simulator previously represented creation as `initialAgRatio: 0`, which collapsed those operations into one seed and omitted the later adjustment event.
- The alternate path has a corresponding `CreateServant` at `/AbilityList/10/OnStart/4` and `ModifyActionDelay` at `/AbilityList/10/OnStart/8` (source lines 3500–3565). This independently supports modeling the delay change as an operation after summon creation.
- Evernight's `Avatar_Evernight_00_Ability.json#/AbilityList/6/OnStart/2/DynamicValues/DV_Delay` at source lines 1295–1325 is fixed `-1`, passed to `TAvatar_Evernight_00_TryCreateServant`; the same call occurs at `/AbilityList/13/OnStart/2` and `/AbilityList/14/Modifiers/MAvatar_Evernight_00_Passive/_CallbackList/1/CallbackConfig/0/SuccessTaskList/0`. The template is `/GlobalTemplates/7/TaskList/0`. It forwards `Init_Delay` into entity creation. The formula for `Init_Delay` at `/GlobalTemplates/7/TaskList/0/SuccessTaskList/0/DynamicValues/Init_Delay` (source lines 9380–9410) is dynamic with hash `1271309316`; its formula is not decoded here. Neither the caller field nor this unresolved formula proves exact slot initialization semantics.
- `Servant_EvernightServant_00_Ability.json#/AbilityList/8/OnStart/0` defines `Servant_EvernightServant_00_BattleCry` with `SetActionDelay(Value=0)` (source lines 7448–7465). This is a direct action-delay set operation and must not be equated with a prior `ModifyActionDelay(-1)` merely because both can leave an actor at zero AV.

Runtime interpretation is corroborated by the simulator's `spawn` behavior (`src/battle/state.ts`, `createEntity` seeds `initialAgRatio` or the supplied spawn ratio) and `advanceBatch` behavior, which materializes a pending timeline seed and applies the adjustment while emitting `timelineAdjusted`/`agChanged`. The adjustment also establishes action-order relations against existing same-AV slots (`src/battle/timeline.ts`, `adjust`). The upstream data establishes the ordered operations, while exact official tie arbitration remains an observed/runtime question. The Castorice profile now models ordinary summon initialization followed by `advanceBatch` ratio 1. Evernight's explicit zero-ratio summon remains unchanged because its configuration includes an initialization/delay path whose exact equivalence is not established.

## AS-006 — Hearse and Nikadory action-delay link

All paths below refer to the same locked commit.

- `Config/ConfigAbility/Monster/Monster_W4_Hearse_00_Ability.json#/AbilityList/1/OnAdd/3/SuccessTaskList/4` (around lines 242–254) runs `SetupActionDelayLink` with `LinkOwner=Monster_W4_Nikadory_00_Self`, `Follower=Caster` (the Hearse entity), `OrderInLink=1`, and `IsInit=true`. The next task defines a shared HP group with Hearse as main target and Nikadory as subtarget. The source distinguishes entity/action link setup from HP ownership.
- The `Monster_W4_Hearse_00_Action` modifier callback `/GlobalModifiers/Monster_W4_Hearse_00_Action/_CallbackList/0/CallbackConfig/1` (around lines 7407–7435) runs on `OnListenTurnBegin`, sets Hearse action state, then establishes the same Nikadory-owner / Hearse-follower link with order 1 before removing the modifier.
- The phase-start path `/AbilityList/11/OnStart/36–37` (around lines 6061–6091) performs `ForceSyncActionDelayLink` and then `SetupActionDelayLink` for the same owner/follower pair. This is explicit synchronization followed by link setup.
- `Monster_W4_Hearse_00_Passive/_CallbackList/1` listens to `OnListenTurnPhase2Begin`. Its nested branches set Hearse action state and recreate the same link in selected phase/turn states (around lines 6620–6810 and further branches in the same callback). The link is lifecycle-managed at turn/phase callbacks rather than represented as a static actor alias.
- The only phase insertion inspected, `Monster_W4_Hearse_00_PassiveSkill_Insert`, is invoked in phase-change task paths and assigned `MonsterChangePhase` priority in the phase controller (`/AbilityList/13` and `/AbilityList/14`, around lines 7801–7808 and 8015–8022). This does not establish that ordinary Hearse actions are generated only after Nikadory's `turnEnded`.
- `HSR-Battle-Engine-Audit/06-resource-scheduling/interfaces.tsv` records `SetupActionDelayLink` as having `CorrectActionOrder`, `FollowerExtraBehavior`, `IsInit`, `LinkOwnerExtraBehavior`, and `OrderInLink` fields across its known samples. These field names reinforce that the operation carries ordering semantics, while the exact rule for `OrderInLink=1` is not defined in the inventory.


## AS-006 implementation

On phase entry and alternating owner slots, Timeline creates a distinct one-shot follower with the same exact due time and an owner-before-follower edge. The follower uses the owner's scheduling speed, without modifying panel stats. Armor delays and weakness breaks publish separate action IDs in one batch. At owner start the due follower detaches and stays at zero. The new owner slot cannot carry it away. Later advances precede pending zero slots. Hearse uses natural selection for skills 1 and 4 and retains inserted continuations 2 and 3. This implements the maintained encounter cadence, without generalizing to consecutive or nested links.

See handoff.md for D strict verification and F recovery.

## AS-007 phase depletion

At `TurnBasedGameData` revision `957e082a26122ad5a9f41d7b7746a363c7fcef25`, `Config/ConfigAbility/Monster/Monster_W4_Hearse_00_Ability.json` L7611–7615 handles `PhaseController.OnLimboWaitHeal`. L7740–7799 select the rank-2 summoned entities, set `MDF_KillByHearse`, and issue `SetDieImmediately` and `ForceKill`. L7800–7809 request the phase action with `Mask_AliveOrLimbo` after this cleanup. L7159–7261 handles the separate final-death path.

`Config/ConfigAbility/Monster/Monster_W4_HearsePart_00_Ability.json` L695–927 gates ordinary marker release, score and `LoseHPByRatio` on `MDF_KillByHearse == 0`. The configuration establishes the cleanup boundary and shows that boss-initiated destruction skips the ordinary callback branch. Generic kill credit or death listener behavior outside these callbacks remains unverified. See PSA-2013 and the [live observation to distinguish the cases](../unresolved-questions.md#as-007-and-psa-2013).
