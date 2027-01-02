# Phase 7.4 装备审计

正式入口为 playerCatalog.cones、playerCatalog.sets，分别来自 coneFactories 和 setFactories。基线 3e17059 共 25 张光锥、20 个有行为的套装档。另有 30 个纯静态两件档，其中 10 个同时支持四件行为，共 40 个套装 ID、50 个有效档。样本表中的未注册动态行为继续诊断 unsupported。Phase 6 追加的 22006、23004、24001 和 Phase 6.4 的 23019、23034、23044、23051 都列入核对。后四张优先使用 player-phase-six-four.json 的各级属性与参数。

## 配置证据

TurnBasedGameData 4.8.0，修订 dde48a7383175f4f12782d145f57c3054d3a5c93。第三列是 ExcelOutput/EquipmentSkillConfig.json 或 ExcelOutput/RelicSetSkillConfig.json 的零基数组下标，范围两端均包含。第四列相对 Config/ConfigAbility/，由 AbilityName 匹配。回调列列出对应配置子树中出现的事件，不能单独推定实际结算顺序。保留旧版锁定静态数据，未升级数据源。

| 批次 | ID 或套装/件数 | 参数行 | 能力位置 | 回调 | Modifier |
| --- | --- | --- | --- | --- | --- |
| 7.3 | 23040 | 635–639 | Equip/Equip32.json#/AbilityList/1 | OnListenTurnPhase1Begin、OnListenCharacterDie、OnListenHPChange、OnBeforeSkillUse、OnBeforeHitAll | MEquip_23040_Main、MEquip_23040_Main02、MEquip_23040_Sub |
| 7.3 | 23042 | 625–629 | Equip/Equip33.json#/AbilityList/0 | OnListenCharacterCreate、OnBeforeSkillUse、OnAfterAttack | MEquip_23042_Main、MEquip_23042_Sub |
| 7.3 | 23049 | 730–734 | Equip/Equip36.json#/AbilityList/0 | OnStack、OnListenCharacterCreate、OnDeathrattle、OnBeforeSkillUse、OnBeforeHitAll、OnDestroy、OnListenCharacterDie | MEquip_23049_Main、MEquip_23049_Listen、MEquip_23049_Sub2、MEquip_23049_Sub3、MEquip_23049_Sub |
| 7.3 | 24005 | 615–619 | Equip/Equip31.json#/AbilityList/0 | OnAfterSkillUse、OnStack | MEquip_24005_Main、MEquip_24005_Sub |
| 7.3 | 124/4 | 65 | Equip/Equip30.json#/AbilityList/1 | OnStack、OnListenCharacterCreate | MRelic_124_Main、MRelic_124_Sub |
| 7.3 | 125/4 | 69 | Equip/Equip33.json#/AbilityList/2 | OnStack、OnListenCharacterCreate、OnPhase1、OnAfterDealHeal、OnDestroy、OnListenModifierRemove | MRelic_125_Main、MRelic_125_Flag、MRelic_125_Sub、MRelic_125_Sub2、MRelic_125_Buff、MRelic_125_Buff2 |
| 7.3 | 127/4 | 75 | Equip/Equip36.json#/AbilityList/2 | OnAfterSkillUse、OnStack | MRelic_127_Main、MRelic_127_Sub1、MRelic_127_Sub2、MRelic_127_Sub3、MRelic_127_Sub4 |
| 7.3 | 319/2 | 66 | Equip/Equip31.json#/AbilityList/3 | OnStack、OnListenCharacterCreate | MRelic_319_Main、MRelic_319_Sub |
| 7.3 | 320/2 | 67 | Equip/Equip31.json#/AbilityList/4 | OnStack、OnListenCharacterCreate | MRelic_320_Main、MRelic_320_Sub |
| 7.3 | 323/2 | 78 | Equip/Equip37.json#/AbilityList/2 | OnListenCharacterCreate、OnDestroy、OnListenModifierRemove、OnStack | MRelic_323_Main、MRelic_323_Sub2、MRelic_323_Sub3 |
| 7.4.1 | 23046 | 700–704 | Equip/Equip34.json#/AbilityList/10 | OnAfterSkillUse、OnEnterBattle、OnStack | MEquip_23046_Main、MEquip_23046_Buff、MEquip_23046_Buff02 |
| 7.4.1 | 21018 | 190–194 | Equip/EquipmemtAbility.json#/AbilityList/40 | OnAfterSkillUse | MEquip_21018_Main |
| 7.4.1 | 21046 | 510–514 | Equip/EquipmemtAbility.json#/AbilityList/68 | OnEnterBattle、OnStack | MEquip_21046_Main、MEquip_21046_Sub、MEquip_21046_Buff |
| 7.4.1 | 22006 | 725–729 | Equip/Equip37.json#/AbilityList/0 | OnStack、OnBeforeSkillUse、OnAfterAttack | MEquip_22006_Main、MEquip_22006_Sub、MEquip_22006_Sub2、MEquip_22006_Halo |
| 7.4.1 | 108/4 | 15 | RelicAbility.json#/AbilityList/9 | OnBeforeHitAll | MRelic_108_Main |
| 7.4.1 | 121/4 | 59 | RelicAbility.json#/AbilityList/24 | OnBeforeSkillUse、OnStack | MRelic_121_Main、MRelic_121_Sub |
| 7.4.1 | 308/2 | 31 | RelicAbility.json#/AbilityList/33 | OnEnterBattle | MRelic_308_Main |
| 7.4.1 | 309/2 | 32 | RelicAbility.json#/AbilityList/34 | OnStack、OnBeforeHitAll | MRelic_309_Main、MRelic_309_Sub |
| 7.4.1 | 317/2 | 56 | RelicAbility.json#/AbilityList/42 | OnEnterBattle、OnStack | MRelic_317_Main、MRelic_317_Sub |
| 7.4.2 | 21044 | 500–504 | Equip/EquipmemtAbility.json#/AbilityList/66 | OnBeforeHitAll | MEquip_21044_Main |
| 7.4.2 | 22000 | 270–274 | Equip/EquipmemtAbility.json#/AbilityList/71 | OnAfterAttack | MEquip_22000_Main |
| 7.4.2 | 21021 | 205–209 | Equip/EquipmemtAbility.json#/AbilityList/43 | OnPhase1 | MEquip_21021_Main |
| 7.4.2 | 23004 | 295–299 | Equip/EquipmemtAbility.json#/AbilityList/79 | OnBeforeHitAll、OnBeforeSkillUse、OnAfterSkillUse、OnStack | MEquip_23004_Main、MEquip_23004_Sub |
| 7.4.2 | 110/4 | 19 | RelicAbility.json#/AbilityList/11 | OnAfterSkillUse | MRelic_110_Main |
| 7.4.2 | 314/2 | 49 | RelicAbility.json#/AbilityList/39 | OnEnterBattle、OnStack | MRelic_314_Main、MRelic_314_Sub |
| 7.4.3 | 23025 | 475–479 | Equip/EquipmemtAbility.json#/AbilityList/100 | OnBeforeHitAll、OnStack | MEquip_23025_Main、MEquip_23025_Sub |
| 7.4.3 | 21015 | 175–179 | Equip/EquipmemtAbility.json#/AbilityList/37 | OnBeforeHit、OnStack | MEquip_21015_Main、MEquip_21015_Sub |
| 7.4.3 | 24003 | 410–414 | Equip/EquipmemtAbility.json#/AbilityList/114 | OnListenCharacterDie、OnBeforeSkillUse、OnStack | MEquip_24003_Main、MEquip_24003_DotDamageAddedRatio |
| 7.4.3 | 21056 | 660–664 | Equip/Equip34.json#/AbilityList/3 | OnDestroy、OnListenCharacterCreate、OnEnterBattle | MEquip_21056_Main |
| 7.4.3 | 118/4 | 47 | RelicAbility.json#/AbilityList/21 | OnBeforeSkillUse、OnStack | MRelic_118_Main、MRelic_118_Sub |
| 7.4.3 | 119/4 | 51 | RelicAbility.json#/AbilityList/22 | OnStack、OnBeforeHitAll | MRelic_119_Main、MRelic_119_Sub |
| 7.4.3 | 316/2 | 55 | RelicAbility.json#/AbilityList/41 | OnBeforeHit、OnAfterAttack、OnStack | MRelic_316_Main、MRelic_316_Sub |
| 7.4.4 | 23044 | 690–694 | Equip/Equip34.json#/AbilityList/11 | OnAfterSkillUse、OnEnterBattle、OnPhase1、OnStack、OnBeforeHitAll | MEquip_23044_Main、MEquip_23044_Sub、MEquip_23044_Sub2 |
| 7.4.4 | 23051 | 740–744 | Equip/Equip36.json#/AbilityList/1 | OnBeforeSkillUse、OnStack | MEquip_23051_Main、MEquip_23051_Sub |
| 7.4.4 | 23034 | 570–574 | Equip/EquipmemtAbility.json#/AbilityList/109 | OnAfterSkillUse、OnStack | MEquip_23034_Main、MEquip_23034_Sub、MEquip_23034_Sub2 |
| 7.4.4 | 23019 | 390–394 | Equip/EquipmemtAbility.json#/AbilityList/94 | OnAfterSkillUse、OnEnterBattle、OnStack、OnCreate | MEquip_23019_Main、MEquip_23019_Sub1、MEquip_23019_Sub2 |
| 7.4.5 | 23057 | 790–794 | Equip/Equip42.json#/AbilityList/1 | OnBeforeHitAll、OnBeforeSkillUse、OnAfterSkillUse | MEquip_23057_Main、MEquip_23057_Sub |
| 7.4.5 | 23053 | 770–774 | Equip/Equip40.json#/AbilityList/6 | OnDestroy、OnListenTurnPhase1Begin、OnStack、OnListenBpChange、OnCreate、OnListenAvatarBaseTypeChange、OnBeforeHitAll | MEquip_23053_Main、MEquip_23053_Sub01_LevelEntity、MEquip_23053_Sub02、MEquip_23053_Sub02_Caster、MEquip_23053_Sub02_Halo |
| 7.4.5 | 23054 | 775–779 | Equip/Equip40.json#/AbilityList/7 | OnBeforeSkillUse、OnEnterBattle、OnStack、OnCreate | MEquip_23054_Main、MEquip_23054_Sub、MEquip_23054_Sub_ToTeamMembers、MEquip_23054_Sub2 |
| 7.4.5 | 21064 | 760–764 | Equip/Equip40.json#/AbilityList/2 | OnBeforeSkillUse、OnBeforeBeingHitAll | MEquip_21064_Main、MEquip_21064_Sub |
| 7.4.5 | 129/4 | 81 | Equip/Equip40.json#/AbilityList/4 | OnStack、OnBeforeHitAll | MRelic_129_Main、MRelic_129_Sub |
| 7.4.5 | 133/4 | 93 | Equip/Equip46.json#/AbilityList/1 | OnBeforeSkillUse、OnStack | MRelic_133_Main、MRelic_133_Sub、MRelic_133_Sub2 |
| 7.4.5 | 325/2 | 84 | Equip/Equip41.json#/AbilityList/2 | OnStack | MRelic_325_Main、MRelic_325_Sub、MRelic_325_Sub2 |
| 7.4.5 | 329/2 | 96 | Equip/Equip47.json#/AbilityList/2 | OnEnterBattle | MRelic_329_Main |
| 7.4.6 | 24001 | 365–369 | Equip/EquipmemtAbility.json#/AbilityList/112 | OnBeforeHitAll、OnTriggerDeath、OnStack | MEquip_24001_Main、MEquip_24001_AttackAddedRatio |

## 进度与解释

- 7.4.1 已接入 4 锥 5 档。按入场点数上限触发 23046，战技后独立叠层。21018 只推进有自然行动者，21046 按非召唤物的相同命途判定并取最大暴伤。22006 在记忆开拓者两个注册 ID 下共用同一光环与强化普攻分支。复用 23042、125/4、320/2。cone-ranks 与 composition 共 302 项通过，equipment-catalog 全 51 项通过。
- 静态两件档由 resolveProperties 逐档处理。equipment-catalog 从锁定表选择所有空 Ability 档，使用合法五星部件在每个门槛前后比较全部静态贡献并复核动态行为次数。配置支持与动态行为注册分开核对。
- 7.4.2 已接入 4 锥 2 档。减速与降防取负向 resolved 贡献，22000 在攻击结算后按是否命中任一降防目标回能一次。23004 的战技效果以本次技能使用标识区分并移除。21021 在回合开始筛除自身和召唤物并通过 Runtime 随机选择。acheron-equipment、cone-ranks、equipment-catalog 共 330 项通过。
- 7.4.3 已接入 4 锥 3 档。21015 的 OnBeforeHit 不能单独确定伤害提交时机，沿用首段按旧防御结算、随后命中判定且逐击转换可见减益的拟合。23025 的负向速度组按减益强度取最大，118/4、21056 和溃败易伤分别在各自组内取最大。break-equipment、cone-ranks、equipment-catalog 共 333 项通过。
- 7.4.4 已接入 4 锥。23034 声明 observeTargets，装配按有效行为启用目标观测，错命途只给白值并跳过观测。23019 在每波回能前按可用来源取最大值，防止先发放后回滚。23051 先全队治疗再按当前 HP 和站位确定追疗目标，23044 增伤到自身回合开始。关于追加治疗次序与关联实体别名的拟合沿用 [Phase 6.4 记录](../../phase-six-four/equipment.md)。composition、cone-ranks、equipment-catalog 共 353 项通过。
- 7.4.5 已接入 4 锥 4 档。共享 elation 库的笑点资源和好活当赏计数。23053 团队上限只建立一次，最后一个来源失效时回收；推流仍按实际数值取最大。23054 以父状态维护队伍效果，后续波次仅补回能。elation-equipment、cone-ranks、equipment-catalog 共 322 项通过。
- 7.4.6 已接入 24001。每段按目标实时生命值检查暴击率，击杀敌方后按持有者回合结算攻击力提升。全量核对了 7 组声明的入口和正式工厂键，覆盖每个光锥 S1–S5 的合命途与错命途、全部动态档及其绑定身份。空 Ability 两件档不进入工厂。另补测 108/4 的量子弱点、309/2 的暴击门槛与类别、317/2 首位排除自身。复扫 src/battle 的 TypeScript 后，装备 ID 仅剩 equipment.ts 的七个旧场景命途缺省映射，动态实现全部由 compileEquipment 调用 compileRules 生成。支持矩阵中的历史混叠影限制以 Phase 7.3.1 的裁定和本表为准。

## 复测入口

以下装备和装配专项 10 文件 485 项通过，TypeScript 检查与改动范围 ESLint 通过。队伍集成、Replay、Solver 由阶段总记录汇总。

    node node_modules/vitest/vitest.mjs run equipment tests/unit/cone-ranks.test.ts tests/unit/composition.test.ts tests/unit/phase-six-four-support-profiles.test.ts tests/unit/resolve-properties.test.ts --maxWorkers=2
    node node_modules/typescript/bin/tsc --noEmit
    node node_modules/eslint/bin/eslint.js "src/battle/profiles/*equipment.ts" src/battle/composition.ts tests/unit/equipment-catalog.test.ts tests/unit/cone-ranks.test.ts
