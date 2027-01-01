# Phase 7.3 迁移覆盖矩阵

**状态口径**　“已接入”表示核对过规则 JSON 和正常装配入口。“有测试”表示仓库存在相应断言。表中测试名相对 `tests/unit/`，省略 `.test.ts`。本表不将迁移前测试成绩计入新规则验收。实际运行结果以本轮 VALIDATION 的构建身份、命令和结果为准。

## 构建与装配

`acceptance/legacy-scene.ts` 的两个记忆队场景均从 `remembranceParty()` 取角色。下列是 `src/battle/data/remembrance-moc.json` 的样本值。四人均在 `profiles/character-definitions.ts` 注册形态 0 和 E0–E6。声明路径相对 `src/battle/profiles/rules/`。角色适配器调用 `compileRules`，用 `bind` 绑定输入，`run` 执行入口。

|工作组及证据|角色与忆灵|快照|已接入的 JSON 与 entries|
|---|---|---|---|
|[A](A.md)|遐蝶 1407、死龙 11407|E0，23040 S1，124×4、319×2|castorice.json · castoriceProfiles、castoriceTechnique、castoriceEntry、castoriceEntryParts|
|[B](B.md)|长夜月 1413、长夜 11413|E2，23049 S1，127×4、319×2|evernight.json · evernightProfiles、evernightEntryParts、evernightTechnique，evernightPassive 供直接组装|
|[C](C.md)|风堇 1409、小伊卡 11409|E2，23042 S1，125×4、320×2|hyacine.json · hyacineProfiles、hyacinePassive、hyacineOpening|
|[D](D.md)|昔涟 1415、德谬歌 11415|E0，24005 S5，127×4、323×2|cyrene.json · cyreneProfiles、cyrenePassive、cyreneTechnique|
|A–D|诗篇共享参数|由赠诗者提供|poems.json · poemValues、skyBeneficiary。与命令式角色互操作时还须核对 allies/poems.ts 的键和字段|
|[E](E.md)|四光锥、六套遗器|按持有者解析|memory-equipment.json · 4 个光锥入口、6 个套装入口，经 memory-equipment.ts 合入 composeEquipment|

**版本核查**　验收快照为 TurnBasedGameData 4.7.0 `957e082a26122ad5a9f41d7b7746a363c7fcef25`。A/B 的初查行号取自 4.8.0 `dde48a7383175f4f12782d145f57c3054d3a5c93`。对 A/B 引用的两份 Avatar Ability、两份 Servant Ability 与两份 ConfigCharacter 做两版本 git diff，仅 Avatar_Castorice_00_Ability.json 第 4481 行从 Mask_AliveOnly 改为 Bit_Alive。两者暂按仅存活拟合。此对比限于六份文件，养成与装备数值仍取各自锁定表。

## 技能与关联实体

下表按技能行核对。四人的进战攻击 140706、141306、140906、141519 走场景开场流程，另查 `remembrance-moc-data` 与 `tests/integration/opening.test.ts`。角色外的场景选项、敌人和开场削韧沿用通用装配。

|组别|技能 ID|声明行为与关键验收点|已有测试|
|---|---|---|---|
|A|140701、140702、140709|普攻分段，常规战技保底扣血及扩散，死龙在场替换为主从联合攻击，按技能 ID 判 E1|castorice-profile|
|A|140703、140704、140707|开场召唤或初始新蕊、失血与治疗折算、上限与溢出、终结技支付、遗世冥域与跨代清理|castorice-profile、cyrene-profile|
|A|1140701、1140702、1140710、1140711|爪痕与三档焰息共用 Skill02 参数，后两行无独立入口。续选、终结技预约、阈值回血撤销、寿命强制续喷、清波收束|castorice-profile|
|A|1140703、1140705、1140706、1140712|致死分摊、怒啸刷新、死亡和主动消散的弹射、治疗及离场，整链结束一次|castorice-profile|
|B|141301、141302、141309、141307|前目标标记、战技召唤或治疗、秘技暴伤与忆质。变体回能按技能行，暴伤转换与治疗共用 Skill02 槽|evernight-profile|
|B|141303、141304、1141303、1141305|进战召唤与立即行动、主从光环、攻击内按目标限次、解除控制与提前、至暗之谜充能和退出|evernight-profile、evernight-eidolons|
|B|1141301、1141306、1141307|普通六段的邻位评分与回退、强化主副目标、消费与返还、牺牲和外部死亡|evernight-profile、evernight-eidolons|
|C|140901、140902、140903、140904、140907|生命普攻、战技点和能量、净化与群疗、秘技、天赋叠层、雨过天晴父子状态|hyacine-eidolons、castorice-profile、cyrene-profile|
|C|1140901、1140903、1140905、1140906|累计名义治疗攻击与留存、失血后治疗请求、首次与重召回能、死亡提前与余额转存|hyacine-eidolons、castorice-profile、evernight-profile|
|D|141501、141502、141504、141507、141508|追忆、开场与战技结界、强化普攻、按实际扣血触发的真伤，含盾、击破、延迟死亡|cyrene-profile|
|D|141503、141514、1141503、1141505|首大 24 点门槛、支付 12、至多返 3，召唤与永久结界，后续终结技请求额外回合。入场效果并入召唤流程|cyrene-profile|
|D|1141501、1141502、1141526|赠诗选其他主角色，故事达到 3 点后舞曲消耗，手动优先、弹射、跨波去重与资格重验|cyrene-profile|
|D|1141513、1141517、1141519、1141521、1141523、1141524|heirs 分别映射 8007/8008、1407、1409、1408、1412、1413。检查创世诗、生命溢出、天空治疗账本与层数、负世、律法、岁月载荷|cyrene-profile、castorice-profile、evernight-profile、remembrance-trailblazer|

**诗篇覆盖边界**　1141514、1141515、1141516、1141518、1141520、1141522、1141525 有 E3 等级断言，在当前 `cyrene.json` 的 `constants.heirs` 中无专属受赠者映射，未验证其独立战斗效果。1141521 的受赠与溢出资源由 tests/integration/phase-six-four.test.ts 验证。普通赠诗与后入场继承单独计入。未扩展其他角色库，新增受赠者时需复核 Chrysos 计数、专属载荷与接收端。

## 养成分支

`resolve-skills` 解析原始等级和星魂增级，`resolve-properties` 处理静态属性。每人快照均有角色 ID 后接 001、002、003、004、007 的技能节点，101–103 的机制行迹，201–210 的属性节点和 301–302 的忆灵节点。下表三项机制行迹按 101、102、103 顺序列出，均有单独置零测试。属性节点逐个开关与全部技能等级组合未穷举。

|组别与直接测试|E0 与三项机制行迹|E1|E2|E4|E6|
|---|---|---|---|---|---|
|A · castorice-profile|新蕊与龙，受疗额度、生命阈值加速、焰息增伤|逐目标血量原伤|提前、免费焰息与一次返蕊|受疗光环与新入场|量子穿透、忽略弱点削韧、增加弹射|
|B · evernight-profile、evernight-eidolons|忆质，主从暴击与耗血、开场及施技回能和忆质、记忆人数暴伤|逐目标敌人数原伤|额外忆质、充能、暴伤|全队忆灵与自有忆灵击破效率|穿透、返还保留途中独立收益|
|C · hyacine-eidolons|治疗账本，暴击与低血加疗、抵抗与驱散、有效速度门槛及可转化速度阶梯|生命与攻击后治疗|失血加速|风堇速度转主从暴伤|账本支出与小伊卡在场穿透|
|D · cyrene-profile|追忆与故事，未来标记、记忆或黄金裔计数、速度增伤与冰穿|故事返还与额外弹射|初始追忆、受赠身份去重|舞曲次数增幅封顶|首大全队提前、故事减防继承及后续提前|

|组别|E3 增级|E5 增级|
|---|---|---|
|A|+1 140701、1140703、1140705、1140706、1140712，+2 140703|+1 1140701、1140702，+2 140702、140704、140709|
|B|+1 141301、1141303、1141305、1141306，+2 141302、141309|+1 1141301、1141307，+2 141303、141304|
|C|+1 140901、1140901，+2 140903|+1 1140903、1140905、1140906，+2 140902、140904|
|D|+1 1141501、1141502、1141513–1141526，+2 141503、141504、141514|+1 141501、141508、1141503、1141505，+2 141502|

## 装备

四张光锥均有 `cone-ranks` 的 S1、S2、S3、S4、S5 配置与战斗断言。`memory-equipment` 检查命途不合只留白值、同命途静态只计一次、不同件数下的属性与行为数量。以下光锥静态值仅举验收样本，实际按叠影取参数。

|ID 与入口|静态贡献|动态与生命周期|补充测试|
|---|---|---|---|
|23040 让告别，更美一些 · farewell|S1 生命 30%|主从失血共享限次、无视防御、死亡或离场提前及终结技重开|memory-cones|
|23049 致长夜的星光 · night|S1 生命 30%|忆灵施技前建立未眠、无视防御与增伤、死亡回能、跨代保留|memory-cones|
|23042 愿虹光永驻天空 · healingCone|S1 速度 18%|可选队友扣血保一、累计失血、易伤、按命中目标追加并清账|castorice-profile、evernight-profile|
|24005 记忆永不落幕 · memory|S5 速度 12%|持有者战技后群体增伤，按受益者时钟刷新及移除|cyrene-profile|

|套装与件数|静态解析|动态入口和断言|测试|
|---|---|---|---|
|124/2|量子增伤 10%|无动态入口|memory-equipment|
|124/4|速度 −8%|poet 按开场速度严格低于 95 或 110 取暴击快照，重召沿用|memory-equipment|
|125/2|速度 6%|无动态入口|memory-equipment|
|125/4|无|warrior 治疗其他队友后主从共享限次，自身加速与全队暴伤随父状态清理|acheron-equipment|
|127/2|暴击率 8%|无动态入口|memory-equipment|
|127/4|无|deliverer 普攻或战技后按在场忆灵建立或移除主从生命与全队增伤光环|evernight-profile|
|319/2|生命 12%|bone 主人生命上限跨越 5000 时同步主从暴伤|memory-equipment|
|320/2|速度 6%|giantTree 动态读取 135 与 180 两档速度，联动 125/4|acheron-equipment|
|323/2|暴击率 8%|garden 自有忆灵在场期间队友加速，死亡移除|memory-equipment|

## 核销结果

- 四组角色的 character 和 opening 已进入同一声明，角色定义注册由 createRuleCharacter 读取。装备动态入口由独立注册器解析。命令式角色通过 poems.ts 共享同一个诗篇读取模板。
- 小伊卡的 converted、effectiveOverride、同类异主和复召余额已补四项独立回归。23049 异叠影已在 Phase 7.3.1 裁定。低等级遐蝶均衡等级未知的边界见 [不确定项](OPEN-QUESTIONS.md)。
- 分组原始测试成绩仅标记转换前状态。最终执行、超时复查和历史重投以 [验收](VALIDATION.md) 为准。
