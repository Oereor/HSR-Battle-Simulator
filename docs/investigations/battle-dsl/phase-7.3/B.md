# B 长夜月与长夜

模拟器基线 9225f45589343f23e43c2d2a98887ef7ffeeb97a。以下定位以验收版 4.7.0 的 957e082a26122ad5a9f41d7b7746a363c7fcef25 为准。初查使用 4.8.0 的 dde48a7383175f4f12782d145f57c3054d3a5c93，定向比对见 [决策](DECISIONS.md)。

## 证据与覆盖

A 为 Config/ConfigAbility/Avatar/Avatar_Evernight_00_Ability.json，S 为 Config/ConfigAbility/Servant/Servant_EvernightServant_00_Ability.json，C 为 Config/ConfigCharacter/Avatar/Avatar_Evernight_00_Config.json。以下行号均指锁定版本。

|分支|证据位置|拟合与验证|
|---|---|---|
|141301、1141301|A 295、S 1087，phase-five-two-evernight-ai.md|普攻先记目标，长夜优先选择仍合法的标记，再按邻位与优先级评分，普通攻击六段，按忆质档位取倍率。|
|141302、141309、141307|A 1261–1832、1890–2436、5906、7481–7528、7784–7812、9638–9645，C 258–270、377–417|同一战技入口按在场情况召唤或治疗。消耗当前生命，增加忆质，至暗之谜期间额外获得。秘技提供同类暴伤转换与忆质，后入场忆灵继承光环。|
|141303、141304、1141303|A 3736、3760、9650，S 5500、6984，evernight-eater-memoria.md|进战召唤与拉条，终结技先回能，长夜攻击，充能耗尽到本体回合开始才退出。失血按攻击与目标限次，非攻击失血逐事件触发。控制解除、免疫与立即行动受阈值管理。|
|1141305、1141306、1141307|S 4、4167–4352、4743–4997|达到条件后强化攻击，消耗忆质，返还战技点受行迹限制，牺牲与外部死亡分别结算离场加速。|
|1413101/02/03|A 4532、5304、5610、5984–6350、7506–7528|本体与长夜暴击及耗血，开场和施放技能时的忆质及回能，队伍记忆角色数决定暴伤。各行迹单独关闭，其他属性行迹沿用属性解析。|
|E1、E2、E4、E6|S 4352、4997，tests/unit/evernight-profile.test.ts、evernight-eidolons.test.ts|逐目标重读敌人数决定忆灵原伤。额外忆质、充能和暴伤，忆灵击破效率光环含后入场与复活。E6 穿透和先清空后追加返还，独立收益不得被覆盖。|
|E3、E5|evernight-eidolons.test.ts 的等级断言|E3 绑定 141301、141302、141309、1141303/05/06，E5 绑定 141303、141304、1141301/07。|

## 取值决策

Skill02 和 Skill21 的 MDF_Conv 均读取 -1048124076，分别见 A 1714–1721 与 2295–2302。C 377–417 将该槽绑定到 Skill02 的第一个参数，治疗槽 -1048438735 同样来自 Skill02。保留验收快照中 0.24 的基础转换率。141309 的 0.4 没有足够证据覆盖该槽。长夜已在场时回能按变体技能行绑定，两个快照技能行均为 30。新增回归覆盖在场治疗与离场重召。

战斗事件即便具有 summoner 也不能冒充长夜，相关查找与失血、离场和增伤分支排除此类单位。正常场景无预期差异。

## 验证与交接

在构造器阶段运行 node node_modules/vitest/vitest.mjs run tests/unit/castorice-profile.test.ts tests/unit/evernight-profile.test.ts tests/unit/evernight-eidolons.test.ts --maxWorkers=1，3 文件 90 项通过，耗时 15.29 秒。A/B 两份构造器和两份有改动的测试通过 ESLint。新装配后仍须复跑，整体结果以 VALIDATION 为准。
