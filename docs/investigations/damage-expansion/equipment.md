# 击破队装备

依据 4.7.0 锁定配置的 [光锥](../../../../TurnBasedGameData/Config/ConfigAbility/Equip/EquipmemtAbility.json)、[3.4 光锥](../../../../TurnBasedGameData/Config/ConfigAbility/Equip/Equip34.json) 和 [遗器](../../../../TurnBasedGameData/Config/ConfigAbility/Equip/RelicAbility.json)。静态属性只由可信养成合成一次。额外战斗效果在 [装备实现](../../../src/battle/profiles/break-equipment.ts) 中读取实际叠影和套装参数。下列数值对应此次快照。

| 配置 | 触发与幅度 |
| --- | --- |
| Ability23025 | OnBeforeHitAll 的 ElementDamage 先给目标施加溃败，再检查同来源标记，当次即提高所受装备者击破伤害 24%。速度降低 20%，持续目标 2 回合，替换同类状态。 |
| Ability21015 | OnBeforeHit 按施加者检查攻陷。未命中可在下一段重试，成功则该段已减防。基础概率 100%，减防 16%，持续目标 1 回合。 |
| Ability24003 | OnBeforeSkillUse 的 Ultra 令普通持续伤害提高 48%，持续 2 回合。击破灼烧不吃普通增伤。OnListenCharacterDie 要求敌方身上有装备者施加的 STAT_DOT，且击杀来源有效并非敌方。死亡通知在移除状态前捕获来源，每个敌人只结算一次。 |
| Ability21056 | 首波进战或我方新实体创建时，MEquip_EquipUnique_BreakExrtaAddedRatio 赋予 BreakDamageExtraAddedRatio 18%，按组去重。 |
| Ability51181 | 终结技目标列表与友方相交时，全体击破特攻提高 30%，各自 2 回合，替换同组。当前 SkillUse 用友方代表目标表达全体友方选择。 |
| Ability51191 | 实时击破特攻达到 150% 时击破无视防御 10%，达到 250% 时超击破额外无视 15%。延迟击破按现有规格排除角色穿透。 |
| Ability53161 | OnBeforeHit 发现火弱点（含植入）时本次攻击仅触发一次，击破特攻提高 40%，持续 1 回合。 |
| Ability53081 | 翁瓦克沿用现有进战速度检查与提前行动。 |

**证据边界**　以上是配置及既有契约驱动的实现，未完成录像差分。孤独的疗愈用 ModifySPNew.AddValue 而非 FixedAddValue，按现有普通回能约定计入充能效率，基础 6 点的实际结果待录像核实。OnBeforeHit 当前限常规攻击，不推广到独立附伤、持续伤害和真伤。不同叠影的同组替换、多个持有者的死亡交接及无法从单个目标判断的复合终结技仍需单独证据。

验证命令为 `pnpm exec vitest run tests/unit/break-equipment.test.ts`。测试使用合成的装备者、队友与敌人，并核对四份实际配装的组合结果。
