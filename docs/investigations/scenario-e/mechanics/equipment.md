# E5.5 装备
in-progress · 4.7.0 957e082a26

Observed · Config/ConfigAbility/Equip/Equip{n}.json，AbilityList 按 Ability + 下表数字定位。数值来自 ExcelOutput/EquipmentSkillConfig 与 RelicSetSkillConfig，静态 AbilityProperty、PropertyList 只入配装。
- 40/21064 MEquip_21064_Main.OnBeforeSkillUse → AllEnemy，Sub.OnBeforeBeingHitAll，仅欢愉易伤 10% 2 回合（S5）。
- 40/23053 Main.OnListenTurnPhase1Begin 重置单回合计数，OnListenBpChange 仅自身负向，Sub01_LevelEntity Replace 调上限，Sub02.OnBeforeHitAll 每点 5% 上限 4 层，累计同回合 4 后 Sub02_Caster RetainGlobalLatestUnique → Halo +20%。
- 40/23054 Main.OnBeforeSkillUse 检查终结技和我方目标交集，OnEnterBattle(-80) 首波启动，Sub2.OnCreate、后续 OnEnterBattle 固定回能。
- 42/23057 Main.OnBeforeHitAll 欢愉无视 20%，OnBeforeSkillUse 对自身唯一目标终结技触发 +20，Sub.OnAfterSkillUse 3 次普攻解锁。
- 40/51291 MRelic_129_Main.OnElationPointChange，Sub.OnBeforeHitAll 本体及忆灵按累计获得计数。
- 41/53251 MRelic_325_Main.OnStack、OnAbilityPropertyChange，两个一次性标志，CriticalDamageBase 刷新。
- 46/51331 MRelic_133_Main.OnBeforeSkillUse 单队友，读取 ElationEchoPoint，Sub/Sub2 分别加欢愉度与暴伤。
- 47/53291 MRelic_329_Main.OnEnterBattle (-80) 检查首波及欢愉度再 ModifyActionDelay。

implemented · src/battle/profiles/elation-equipment.ts，导出 elationCones、elationSets，复用已有 110/4、308/2。验证：pnpm exec vitest run tests/unit/elation-equipment.test.ts 4/4；两新增文件 ESLint 通过。仍待同光锥持有者死亡接管、动态转命途、特殊多目标分支和实机时序验证。
