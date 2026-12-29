# Phase 6.4 光锥配置调查

使用本地 `TurnBasedGameData` v4.8.0 `dde48a7383175f4f12782d145f57c3054d3a5c93`。表中行号为 JSON 顶层数组的零起始索引，参数次序沿用 `EquipmentSkillConfig.ParamList`。四张光锥的五档参数、静态属性均与模拟器现有 `player-properties.json` 逐项一致。四套晋阶成长也与本地 HSR-Database `c58d90861412072ed8cd05b0c07ca99e59152396` 的 `src/lib/generated/runtime/player.json` 一致。

| 光锥 | ID、命途 | 装备与技能行 | S1 至 S5 参数 |
| --- | --- | --- | --- |
| 镜中故我 | `23019` 同谐 | `EquipmentConfig#/78`，`EquipmentSkillConfig#/390` 至 `/394` | 击破特攻 60% / 70% / 80% / 90% / 100%，增伤 24% / 28% / 32% / 36% / 40%，3 回合，150% 击破特攻门槛，每波固定回能 10 / 12.5 / 15 / 17.5 / 20 |
| 回到大地的飞行 | `23034` 同谐 | `EquipmentConfig#/114`，`EquipmentSkillConfig#/570` 至 `/574` | 基础回能 6 / 6.5 / 7 / 7.5 / 8，每层增伤 15% / 17.25% / 19.5% / 21.75% / 24%，3 层，3 回合，每 2 次触发返还 1 战技点 |
| 黎明恰如此燃烧 | `23044` 毁灭 | `EquipmentConfig#/138`，`EquipmentSkillConfig#/690` 至 `/694` | 基础速度 12 / 14 / 16 / 18 / 20，无视防御 18% / 22.5% / 27% / 31.5% / 36%，终结技后增伤 60% / 78% / 96% / 114% / 132% |
| 纵然山河万程 | `23051` 存护 | `EquipmentConfig#/148`，`EquipmentSkillConfig#/740` 至 `/744` | 攻击力 64% / 80% / 96% / 112% / 128%，增伤参数一 24% / 30% / 36% / 42% / 48%，参数二 12% / 15% / 18% / 21% / 24%，3 回合，两条治疗各用 10% / 12.5% / 15% / 17.5% / 20% |

## 触发路径

- **23019。** `Config/ConfigAbility/Equip/EquipmemtAbility.json#/AbilityList/94` 在终结技后给 `AllTeamMember` 施加可按来源替换的增伤，装备者达到实时击破特攻门槛时返还战技点。首波用回能状态的 `OnCreate`，后续波用该状态的 `OnEnterBattle`。两条 `ModifySPNew` 使用固定值且都没有白厄行迹检查的回能标签。原生别名对忆灵的展开和变身期间的队伍成员筛选仍需核实。见[技能选中和回能研究](fireseed.md)。
- **23034。** 同文件 `#/AbilityList/109` 在装备者战技或终结技后检查主目标列表中的活跃目标数为一，排除敌方主目标，并要求活跃子目标数为零。分支明确对 `1313` 放宽子目标条件，且该分支向主目标的 `GetServant` 扩展增伤目标。装备者回能使用 `AddValue`，与固定回能分开。装备者的触发计数和接收者的增伤层数由不同状态记录。是否在筛除敌方的 `ByRandom` 路径消耗战斗 RNG，尚无运行时证据。
- **23044。** `Config/ConfigAbility/Equip/Equip34.json#/AbilityList/11` 的终结技后状态在 `OnPhase1` 优先级 `200` 移除，采用 `ReplaceByCaster`。入场建立的独立状态在 `OnBeforeHitAll` 修改防御项。基础速度来自装备静态属性 `BaseSpeed`，已有属性适配器把它计入 `spd` 白值。终结技后状态在额外回合和转波中的实际移除边界需要与形态事件一起核对。
- **23051。** `Config/ConfigAbility/Equip/Equip36.json#/AbilityList/1` 的终结技前回调先向 `AllLightTeam` 赋予增伤，再治疗 `AllTeamMember`，最后重新按 `AllTeamMember.SortByHP` 选一名追加治疗。增伤的 `OnStack` 比较接收者自身的 `GetServantAndDummyCharacter` 数量。同袍关联事件是否纳入该别名，以及两次治疗之间目标筛选采用的 HP 比较和同分规则，仍需运行时证据。

这份调查确认静态数据及上述原生分支。装备行为支持状态以运行时目录为准。
