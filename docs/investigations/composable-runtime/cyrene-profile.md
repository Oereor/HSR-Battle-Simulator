# 昔涟与德谬歌

## 开场与属性

【众愿啊，汇流如歌】在昔涟在场时为存活的友方战斗单位提供 20% 全属性增伤。光环在进战初始化，后入场忆灵获得同一来源的属性贡献。【三相的因果】读取昔涟当前有效速度，达到 180 时为同一批对象提供另一个 20%。【三相的因果】计算昔涟与德谬歌的冰抗穿时先扣除速度转化值，再取超过 180 的整点数。每点提供 2% 冰抗穿，最多按 60 点计算。两个全属性贡献同时进入属性面板和通用伤害乘区。 [天赋光环](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Cyrene_00_Ability.json#L3048) · [速度判断模板](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Cyrene_00_Ability.json#L4866) · [行迹参数 1415103](../../../src/battle/data/remembrance-moc.json)

进战及昔涟行动结束时向其他队友和符合条件的忆灵发放【未来】。普通队友使用技能时消耗【未来】，已解锁行迹 1415101 的忆灵在触发后保留【未来】。德谬歌弹射次数按曾借【未来】贡献追忆的不同角色身份累计，忆灵重召唤时沿用同一角色身份。录像 B 的开场追忆为 6，长夜完成自动攻击后为 7，第一次增强技后为 8。 [未来触发和身份去重](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Cyrene_00_Ability.json#L3413) · [录像锚点](../../../scenarios/remembrance-moc/observations.json)

秘技以战技的参数展开结界，持续计数在昔涟的自然回合开始时减少。结界将命中实算伤害的 24% 作为单独真伤结算。录像 B 的首段长夜攻击实算 3796.4910 及 911.1578 真伤。第一次增强技的主、副目标真伤实算 33895.0719 和 16947.5359，对应录像的 33895 和 16947。 [锁定技能参数](../../../src/battle/data/remembrance-moc.json) · [长夜面板与总伤](evernight-profile.md)

## 德谬歌的行动

初次终结技召唤德谬歌、建立【往昔的涟漪】、展开无限时结界并排入德谬歌的额外回合。德谬歌的【此诗，献予一切生命】目标为德谬歌及昔涟以外的可选我方角色，选择其他忆灵的入口由目标过滤排除。通用诗的增伤对受赠角色及其忆灵生效，后入场忆灵读取受赠角色身上的效果。遐蝶、长夜月和风堇分别走各自的技能与资源入口。 [忆灵选敌别名](../../../../TurnBasedGameData/Config/ConfigCharacter/Servant/Servant_CyreneServant_00_Config.json#L136) · [赠诗施加阶段](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_CyreneServant_00_Ability.json#L1064)

德谬歌入场和昔涟每次终结技结束各增加 1 点【故事】。首次终结技依次触发召唤和终结技结束，合计 2 点。第二次终结技达到 3 点且存在敌方目标时，将自动攻击排在本次手动赠诗之后，并在【花与箭的舞曲】执行时消耗全部【故事】。德谬歌施放忆灵技后缩减自身持续效果的剩余回合。 [德谬歌入场](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_CyreneServant_00_Ability.json#L4177) · [昔涟终结技结算](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Cyrene_00_Ability.json#L2696) · [故事条件检查](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_CyreneServant_00_Ability.json#L11146)

录像分支覆盖首次终结技后的 15 点追忆、赠诗遐蝶、第二次终结技后赠诗长夜月以及自动攻击的触发顺序。自动攻击的随机弹射与暴击以总伤 `816318` 和敌方在场性约束。`02:38.000` 的首批跳字中，天马与狮鹫都承受 `76412`。`remembrance-20` 在 Trace `6502` 和 `6512` 分别记录 `68771.05` 与 `76412.28`。该时点模拟还保留天马 30 韧性，其 `0.9` 韧性乘区正好解释两只敌人的模拟差值，后续需追查先前的削韧与弹射。脱离 `SkillUse` 的原生插入能力触发与刻律德菈的专属诗仍待验证。 [聚焦测试](../../../tests/unit/cyrene-profile.test.ts) · [原生追忆溢出回收模板](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Cyrene_00_Ability.json#L5266) · [录像观测](../../../scenarios/remembrance-moc/observations.json)

`remembrance-23` 根据第二代引爆后的韧性条把天马的剩余韧性从旧候选的 165 收敛到 150。第三代死龙四喷后天马还有 30 韧性，因此六次弹射中两次命中天马即可击破，另外四次命中狮鹫。该分支引爆后总伤 `1821868.9948`，与录像 `1821869` 仅差约 0.0052。随后长夜月的第二次终结技 `376312.62`，德谬歌首批两段各 `76412.28`，德谬歌自动攻击总伤 `816318.24`，均符合录像显示。 [录像观测](../../../scenarios/remembrance-moc/observations.json) · [相容分支](../../../scenarios/remembrance-moc/operations.json)

第四喷击破狮鹫时，30% 与 20% 两项光锥无视防御、长夜月 E1 的 `1.30` 原伤倍率使直接击破从 `7282.26` 校正为 `12923.13`。昔涟结界按击破伤害追加 `3101.55` 真伤，整喷累计 `831148.86`，与录像显示的 `831148` 一致。未贯穿血脑屏障的普通命中仍不追加真伤。 [长夜月 E1](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Evernight_00_Ability.json#L4253) · [遐蝶光锥](../../../../TurnBasedGameData/Config/ConfigAbility/Equip/Equip32.json#L428) · [长夜月光锥](../../../../TurnBasedGameData/Config/ConfigAbility/Equip/Equip36.json#L274) · [结界回调](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Cyrene_00_Ability.json#L3733)
