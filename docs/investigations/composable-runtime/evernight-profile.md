# 长夜月与长夜

锁定配置的长夜月为 2 星魂，战技、终结技和天赋为 10 级，长夜的忆灵技能为 6 级。长夜独立进入自然行动序列，初始速度取天赋第 4 个参数，生命种子按第 5 个参数从忆师静态 HP 继承。生成代次属于召唤者。 [锁定养成及技能表](../../../src/battle/data/remembrance-moc.json) · [忆灵主表](../../../../TurnBasedGameData/ExcelOutput/AvatarServantConfig.json)

天赋处理真实 HP 下降。攻击造成的下降按攻击身份和目标最多计一次，独立生命消耗另行计入。2 星魂为每笔忆质增量增加 2。忆质达到天赋阈值时解除控制并获得控制免疫，长夜在有存活敌人且尚未使用本轮阈值提前时将行动值推进至 0。 [忆师技能配置](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Evernight_00_Ability.json#L6390)

长夜普攻按五个 10% 段和一个 50% 段结算。当前忆质每满 4 点增加一次倍率。1 星魂读取仍存活的可选敌人数，为我方忆灵独立提供原伤害乘数。群攻先结算副目标，再结算指定主目标，之后扣除忆质与长夜当前生命。施技后按已消耗忆质提供长夜月速度修正。 [忆灵普通攻击](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_EvernightServant_00_Ability.json#L1087) · [星魂参数](../../../../TurnBasedGameData/ExcelOutput/AvatarRankConfig.json)

终结技在伤害前建立【至暗之谜】并追加充能。战技及秘技提供忆灵暴伤光环，行迹额外暴伤使用施加时记忆命途角色人数。昔涟的专属诗在长夜月所属的状态上提供三个参数，分别用于忆灵群攻增伤、长夜月战技或终结技后的忆质、动态暴伤转换比例。 [昔涟专属诗技能](../../../../TurnBasedGameData/ExcelOutput/AvatarServantSkillConfig.json)

自动化覆盖进战召唤和同一攻击多段掉血去重。目标权重修正、长夜的额外普通回能归属、跨波恢复的完整身份匹配以及动态 Skill21 倍率取值仍需独立证据。当前战技及秘技的暴伤转换读取配置浮点槽 `Skill02`，因为 `Skill02_Phase02`、`Skill21_Phase02` 使用同一个读取槽。 [浮点槽绑定](../../../../TurnBasedGameData/Config/ConfigCharacter/Avatar/Avatar_Evernight_00_Config.json)

录像 B 的开场长夜攻击期间，长夜月在 PTS `1227003` 至 `1298999` 显示 21/16 忆质，随后在 `1306549` 显示 24/16。长夜月自身 HP 同期保持 9199。首段冰伤与真伤实算为 3796.4910 和 911.1578，整次攻击合计 47076.4887。录像显示 3796、911 和 47076。遗器 319 的 `CriticalDamageBase` 进入可转化层，为本次长夜暴伤补入 6.72 个百分点。昔涟行迹为此次攻击增加 20% 全属性伤害。 [录像锚点](../../../scenarios/remembrance-moc/observations.json) · [遗器配置 `Ability53191`](../../../../TurnBasedGameData/Config/ConfigAbility/Equip/Equip31.json) · [昔涟行迹证据](cyrene-profile.md)

长夜第一次施放【迷梦，流失，如露】前，录像显示 31/16。18.50117 秒结算后显示 4/16。忆质清零后，长夜消耗生命触发天赋回收 2 点，星魂 2 再增加 2 点。增强技合计实算 262686.8068，录像显示 262686。 [录像锚点](../../../scenarios/remembrance-moc/observations.json) · [群攻与生命消耗配置](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_EvernightServant_00_Ability.json)

## 首次自爆前的长夜面板

用户补充的截图记录长夜自爆前的属性。模拟值来自首次【迷梦，流失，如露】的目标输入窗口。四项基础属性以截图的白字和绿字原样记录。

| 属性 | 实机截图 | 模拟白字 | 模拟有效值 |
| --- | --- | ---: | ---: |
| 生命值 | 1241 + 3358 | 1241.8560 | 4599.9475 |
| 攻击力 | 1072 + 612 | 1072.5120 | 1684.7741 |
| 防御力 | 1045 + 38 | 1045.1700 | 1083.2738 |
| 速度 | 160 + 48 | 160 | 208 |
| 暴击率 | 104.2% | — | 104.2840% |
| 暴击伤害 | 488.8% | — | 488.8667% |
| 全属性伤害提高 | 130% | — | 130% |

面板列出的五项全属性增伤为【三相的因果】20%、【孤独，浮游，漆黑】50%、【未眠】30%、【众愿啊，汇流如歌】20%、【震彻寂壤的怒啸】10%。截图所示的暴伤明细为 15%、60%、15%、65%、82%、40%。配置浮点数仍用于伤害结算。 [忆灵增伤配置](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_EvernightServant_00_Ability.json#L7616) · [开场回归测试](../../../tests/unit/cyrene-profile.test.ts)

长夜的普通和强化技分别退还 `20` 与 `10` 点能量给长夜月。第一次死龙焰息触发行迹后，长夜月达到 `240` 点能量，录像同步点亮终结技。光锥「致长夜的星光」的全忆灵无视防御跨长夜代次持续。录像中的首个终结技召唤第二代长夜，重新应用【未眠】的 30% 增伤，总伤显示 `196813`，行动后忆质为 `14`。 [光锥新忆灵监听](../../../../TurnBasedGameData/Config/ConfigAbility/Equip/Equip36.json#L428) · [录像观测](../../../scenarios/remembrance-moc/observations.json)
