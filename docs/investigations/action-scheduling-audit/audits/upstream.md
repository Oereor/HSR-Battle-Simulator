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
