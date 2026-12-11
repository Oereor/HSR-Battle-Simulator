# 忆灵属性继承与战斗内维护

## 证据范围

**Observed** 指附件照片及维护者记录的检查点。**Configured** 指指定版本的原始配置。**Derived** 指有明确输入和前提的推导。**External** 指社区报告，**Hypothesis** 指待判别模型，**Unknown** 指现有证据留空。下文模拟器层级名称只用于描述项目接口，游戏原生字段的读取口径需要另证。数据以 TurnBasedGameData 4.7.0 `957e082a26122ad5a9f41d7b7746a363c7fcef25` 为准。

KQM 3.2 将可继承的可见养成属性、独立战斗内 Buff 和专门初始化规则分开。例如作者报告两件莳者的静态生命值可受益，受击触发的四件暴率仅属佩戴者，也报告「香蕉乐园」的召唤条件可由忆灵满足而条件暴伤留在佩戴者。通用基础值与可继承字段清单是作者概括，效果级例子可为实验对照，均早于小伊卡。该指南引用的互动表公开页可定位，当前取回内容只给出页面标题，未用其未读取的格子作为证据。 [KQM 指南](https://hsr.keqingmains.com/misc/memosprite-mechanics/) · [互动表](https://docs.google.com/spreadsheets/d/e/2PACX-1vT63RMzgVl4fqMSt930Zm-VlvejEamZ-44TwyDXBfW9pZHEEtGwaixK3hyT5lbweD00-6Bq5yShBBhW/pubhtml)。

另外对照 dump 的 3.2 `51ad94c2882c7e0361f56263529edd71a976121b`、3.3 `287f71102ae2e418b0c26b2c8dc315f70a82508d`、既有审计的 4.7 `2c8a218502ebfccaf6e01675b0bdf6948d723bbb` 与当前 4.7。衣匠、迷迷、死龙在四份所选文件中的 HP/SPD 初始化字段与例外名单相同。小伊卡从所比对的 3.3 起有同样的字段和速度例外，其 3.3 配置已出现 `SpeedOverride`、`LockActionDelayChange`。这是字段连续性证据，原生求值规则的跨版本连续性仍待观察。

## 继承矩阵

矩阵里的「养成静态候选」指从忆师战斗外贡献初始化。HP、ATK、DEF 可以同时保留独立白值与蓝字来源，非白值属性用未截断的小数或属性量。成长等级、角色与光锥白值、遗器及静态行迹的分解见下一节。战斗中贡献分为直接施加、事件补发与公式派生。其原生同步的时点和默认允许字段未知。

| 属性 | 来源及读取层级候选 | 白值与初始化 | 战斗中更新或例外 | 代表证据和状态 |
| --- | --- | --- | --- | --- |
| HP 上限 | 小伊卡：忆师养成白值和蓝字分别乘 50% 的候选符合实机 | 主表 `HPBase="0"`、`HPInherit="#1"`、`HPSkill=140904`。技能参数 .50；实机白 1125 | 小伊卡持有雨过天晴、暴风停歇两个 HP 增益。死龙重置自身基础 HP，德谬歌另有 HP 同步 | 小伊卡 **Observed/Configured/Derived**，其它角色见下表。继承时点与通用范围 **Unknown** |
| 当前 HP | 独立资源；通用初始比例需由角色配置核对 | 小伊卡有独立 HP。死龙创建显式传当前与上限，德谬歌有显式同步 | 当前 HP 与最大 HP 独立。首波维护者确认小伊卡最大 HP 变化时保留比例 | [首波运行时裁定](../../design/runtime-decisions.md#第一波实现裁定) · [实体对照](entity-model.md) |
| ATK | 小伊卡与风堇的养成白值和养成蓝字均可对应 | 角色加光锥基础 ATK 可解释白 864 | 独立的夜想曲 +45% 乘忆灵白值可解释蓝 887；伤害可直接读取忆灵 ATK 或使用技能另指的参照 | 小伊卡 **Derived**；KQM 3.2 **External**；其它 ATK 贡献是否跟随 **Unknown** |
| DEF | 小伊卡与风堇养成白值、蓝字分别吻合 | 角色加光锥基础 DEF 可解释白 1159 | DEF 蓝 257 与锁定养成贡献吻合，无额外可见 DEF 效果。单体变化的时序未测 | 小伊卡 **Derived**；KQM 3.2 **External** |
| SPD | 角色专属主表输入与局部任务 | 小伊卡和德谬歌均配置 0；衣匠比例；迷迷、死龙、长夜初值各异 | 小伊卡虽显示 +30% 加速但有效速度锁 0；衣匠另有 `SpeedDelta`；初值固定与随后是否可提高分别验证 | 见下表，**Observed/Configured** |
| 暴击率 | 养成静态候选；小伊卡 5% + 显式 100% | 没有四项白值式白/蓝证据。105% UI 保留溢出 | 风堇行迹创建回调针对 `ParamEntity` 补发；长夜等特定状态可另施加。被动阈值如何参与要按配置与实机检查 | **Observed/Configured/Derived**。105% 不用于判定原生继承层 |
| 暴击伤害 | 小伊卡候选为静态 50% 与独立 +15% | 无独立白值证据 | 女武神四件施加 +15%；长夜有显式直接及转化暴伤，另研究佩戴者单体暴伤能否传播 | **Observed/Configured/Derived**；KQM 3.2 报告可见静态继承 **External** |
| 击破特攻 | 风堇养成词条 18.792% 对应显示 18.8% | 无独立白值证据 | 静态词条相符，未得到战斗内击破增益自动继承证据 | **Observed/Derived/External** |
| 削韧效率 | 养成及面板继承 **Unknown** | 小伊卡截图无可用读数，忆灵技配置各有削韧值 | 模拟器命中以攻击者当次效率修正。隔离单体效率与实测实际削韧前留空 | [当前命中入口](../../../src/battle/hit.ts#L47) |
| 治疗量加成 | 34.5606% 静态治疗衣候选；暴风停歇 +57% 从风堇速度派生；巨树 +20% 为装备显式覆盖候选 | 无独立白值证据；显示 111.5% | 暴风停歇写 `HealRatioConvert`，监听风堇速度项和创建；治疗技能还可另读风堇 HP、处理低血目标 | **Observed/Configured/Derived**。面板和治疗公式触发项需分别核对 |
| 受治疗量加成 | **Unknown** | 无附图读数或已验证初值 | 用同一治疗分别作用于有被治疗者单体加成的忆师、忆灵，控制名义量及回复缺口 | 仅有模拟器 `heal_taken` 能力；KQM 泛述忆灵可受治疗 |
| 能量上限 | 小伊卡显示与风堇同为 140 | 面板上限资格与存储普通能量分离 | 同数值不能确定此参数是继承、显示复用或独立种子；迷迷的充能上限不作普通能量证据 | **Observed/Unknown**；见 [能量矩阵](energy-and-resources.md) |
| 能量恢复效率 | 风堇静态充能绳 +19.4394% 对应小伊卡 119.4%（含 100% 基准） | 无独立白值证据 | 面板相符不决定忆灵事件结算用哪个实体的效率 | **Observed/Derived/External** |
| 效果命中 | 小伊卡 0.0%，风堇养成无非零贡献 | 零值没有鉴别力 | 各减益技能明确自己的概率与目标。换可见命中遗器并施加不同对象的效果后再判 | **Observed**；一般候选 **External** |
| 效果抵抗 | 风堇养成词条 45.6480% 对应小伊卡 45.6% | 无独立白值证据 | 风堇自身雷雨轻柔的 +50% 有局部配置；小伊卡的 `ImmuneDebuff` 是行为标记。该检查点支持小伊卡不承接此行迹的数值贡献 | **Observed/Configured/Derived**，其它效抗来源 **Unknown** |
| 全属性增伤 | 小伊卡「疗愈世间的晨曦」3 × 80% 直接覆盖 | 七属性白列均 0，蓝列均 +240.0%，与同一全属性增伤一致 | 自身或忆师治疗触发；剩余回合 2。光锥、遗器的通用条件与特殊乘区另验 | **Observed/Configured/Derived** |
| 分属性增伤 | 静态分属性加成可继承是 KQM 3.2 的候选 | 当前锁定配装缺少非零风伤/异属性静态测试；七个蓝值 240% 由全属性状态解释 | 换属性球可验证静态分属性加成，同时用伤害值校验只消费对应属性 | **Observed/External**，小伊卡的非零静态分属性继承 **Unknown** |
| 分属性抗性 | KQM 3.2 报告可继承可见属性抗性 | 附图物理、火、冰三项可读为 0.0%，不能区分初始化 | 抗性提高、敌方减抗与穿透按受击目标和命中拆开 | **Observed/External**，本场非零实测 **Unknown** |
| 抗性穿透 | 通用养成继承 **Unknown** | 附图无对应读数 | 逐效果核对施加目标、属性/伤害类别筛选及本次命中乘区 | [Damage 请求](../../design/damage-calculation.md) |
| 无视防御 | 通用养成继承 **Unknown** | 附图无对应读数 | 由本次攻击和装备的目标筛选决定；不能用忆师是否佩戴装备直接判断 | [Damage 请求](../../design/damage-calculation.md) |
| 欢愉度 | 小伊卡 0.0%；可继承字段 **Unknown** | 本配装未给非零对照 | 项目 `elation_dmg` 作为伤害属性键，未据此推断其他欢愉资源或结算规则 | **Observed**；[属性键](../../../src/stat/types.ts) |
| 结算专属属性 | 各次结算按实际来源及目标解析 | 无通用独立面板初值 | 特定伤害类别增伤、击破、额外效果、治疗低血修正需独立采样；伤害使用者与资源持有者可不同 | **External/Configured** 局部能力，通用继承 **Unknown** |

证据定位：[小伊卡检查点及锁定配装](hyacine-ica-case-study.md) · [风堇技能及行迹配置](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Hyacine_00_Ability.json) · [小伊卡能力](../../../../TurnBasedGameData/Config/ConfigAbility/Servant/Servant_HyacineServant_00_Ability.json) · [KQM 3.2 属性概述](https://hsr.keqingmains.com/misc/memosprite-mechanics/#how-are-memosprite-stats-determined)。

## 白值、静态来源与百分比基数

小伊卡检查点支持下面的**单场重建**。静态值取项目锁定配装的 `players[id=hyacine]`。角色、光锥、遗器来自同一套配装，尚缺独立更换实验。取整条件写为「与显示值一致」，保留内部小数。

| 属性 | 忆师角色成长与光锥 | 忆师静态有效值与蓝字来源 | 小伊卡候选拆分 |
| --- | --- | --- | --- |
| HP | 等级 80/突破 6，角色 1086.624 + 光锥 1164.24 = 2250.864 | 5072.327345；遗器百分比、固定值及静态属性留在蓝字 | 白 1125.432；静态蓝 1410.731672；雨过天晴 +1500.3456，暴风停歇 +225.0864；蓝 3136.163672 |
| ATK | 角色 388.08 + 光锥 476.28 = 864.36 | 1363.196817；遗器百分比与固定值汇成 +498.836817 | 白 864.36；夜想曲 +388.962；蓝 887.798817 |
| DEF | 角色 630.63 + 光锥 529.20 = 1159.83 | 1417.141662；遗器百分比、固定值及相关静态条目留在蓝字 | 白 1159.83；蓝 257.311662 |
| SPD | 风堇 110 与静态加成合为 217.432 | 本场配装含光锥速度、遗器百分比/固定词条及静态行迹或套装来源，风堇战斗中另有 E2 与女武神四件 | 小伊卡的主表速度 0，另有终端覆盖；风堇当前速度可通过效果公式影响小伊卡治疗量 |

百分比基数的对照：ATK 若用 1363.196817 再乘 45%，增量约 613.4，和独立的静态蓝字相加后，与显示蓝字差约 225。HP 若用战斗外总值的一半 2536.163672 作为白值，其白字便和截图差约 1411，且同一组 100% 与 +600 再施加时蓝字归因改变。当前模拟器路径采用 `effective` 作为 ATK/DEF 白值、`effective HP × 0.5` 作为 HP 白值，连着又施加 `whiteRatio`。这一实现误差可由白、蓝分解定位，和目标总数能否偶然相合无关。 [锁定数据](../../../src/battle/data/wave-one.json) · [当前种子构造](../../../src/battle/profiles/allies/hyacine.ts#L62) · [百分比求值](../../../src/stat/evaluate.ts#L166)。

静态治疗衣、击破、效果抵抗、充能效率的非零数值与实机相符。对等级，现有模拟器让小伊卡沿用风堇等级，截图未独立量出小伊卡伤害等级，且白值相符还可由继承静态白值解释。可见战斗外行迹的各贡献与星魂是否一概继承也缺少独立变更。风堇三条条件行迹已能区分路径：暴率有专属创建补发，效抗加成留在风堇侧，暴风停歇根据速度监听独立覆盖双方。 [风堇角色配置](../../../../TurnBasedGameData/Config/ConfigCharacter/Avatar/Avatar_Hyacine_00_Config.json) · [行迹参数 1409101–103](../../../../TurnBasedGameData/ExcelOutput/AvatarSkillTreeConfig.json#L143422)。

## HP/SPD 的角色例外与速度转化

`ExcelOutput/AvatarServantConfig.json` 的 0–5 行记录六个样本。下表数字是对应技能等级 10 的配置参数、游戏文本中的定义及已明写的局部覆盖。衣匠的 35% 参照速度究竟取角色白值、战斗外速度还是其它层，不能由 `SpeedInherit="#4"` 与文本单独判定。

| 忆灵 | 主表定位及主要字段 | 局部覆盖及同步线索 |
| --- | --- | --- |
| 衣匠 | `#/0`；`SpeedBase=0`、`SpeedInherit="#4"`；`HPInherit="#5"`、`HPBase="#6"` 指技能 140204，10 级 `AvatarSkillConfig#/3895` 为 .35、.66、720 | 相应 `Config/ConfigCharacter/Servant/Servant_AglaeaServant_00_Config.json#/SyncPropertyExceptList` 列六个速度字段；自身另叠 `SpeedDelta` |
| 迷迷 | `#/1`；800704，`AvatarSkillConfig#/5345` 的参数给 SPD 130、HP 80% + 640 | 速度六字段例外，充能另有独立语义。自然行动与速度提高可在旧版 KQM 案例和实机复核 |
| 死龙 | `#/2`；HP 基数和比例均 0；SPD 取 140703，`AvatarSkillConfig#/4326` 的 165 | 排除 HP 与速度共 12 个字段。Ability 显式重置基础及当前 HP，文本将固定上限关联到【新蕊】上限 |
| 小伊卡 | `#/3`；HP 取 140904，`AvatarSkillConfig#/4477` 的 .50，基础参数为 0；速度基础及比例均 0 | 六个速度字段为例外；被动同时配置 `SpeedOverride=0` 和关闭行动；天赋文本说明速度维持为零 |
| 德谬歌 | `#/4`；HP 取 141503，`AvatarSkillConfig#/4818` 的 1.00；速度基础及比例均 0 | 同时排除 HP 和速度共 12 个字段；显式 `HPSync`、速度覆盖与不可选。创建比例和当前 HP 监听分别保留 |
| 长夜 | `#/5`；141304 的 `AvatarSkillConfig#/5158` 将 SPD 160、HP 50% 用于初始描述 | 速度六字段为例外；拥有显式的 HP、暴伤等创建回调与战斗后续效果 |

六个速度字段是 `Speed`、`BaseSpeed`、`SpeedAddedRatio`、`SpeedConvert`、`SpeedDelta`、`SpeedOverride`。附加六个 HP 字段是 `BaseHP`、`HPAddedRatio`、`HPConvert`、`HPDelta`、`MaxHP`、`CurrentHP`。名单本身既未声明默认允许列表，也未声明写入方向、层级、时点和快照策略。 [忆灵主表](../../../../TurnBasedGameData/ExcelOutput/AvatarServantConfig.json) · [技能主表](../../../../TurnBasedGameData/ExcelOutput/AvatarSkillConfig.json) · [小伊卡速度例外](../../../../TurnBasedGameData/Config/ConfigCharacter/Servant/Servant_HyacineServant_00_Config.json#L5) · [死龙 HP/速度例外](../../../../TurnBasedGameData/Config/ConfigCharacter/Servant/Servant_CastoriceServant_00_Config.json#L5) · [德谬歌 HP/速度例外](../../../../TurnBasedGameData/Config/ConfigCharacter/Servant/Servant_CyreneServant_00_Config.json#L5)。

暴风停歇的配置将技能条件与继承分开。风堇被动的 `OnAbilityPropertyChange/0..3` 分别观察 `Speed`、`SpeedAddedRatio`、`SpeedDelta`、`SpeedConvert`，同被动 `_CallbackList/3` 监听创建。主状态在风堇侧读 `Speed` 及 `SpeedConvert`，再对 `Caster+CasterServant` 施加子状态，写 `HPAddedRatio` 与 `HealRatioConvert`。锁定养成 217.432，加上 110 白值的 30% 和 6%，可得到风堇 257.032；超过 200 的完整 57 点与状态显示 +57% 相符。此路径无需小伊卡速度参与。巨树由佩戴者速度资格给双方治疗量，故候选为 +34.5606% +57% +20% = 111.5606%。这些解释未独立校准速度转化存在时的净读取层与小数边界。 [暴风停歇属性监听与写入](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Hyacine_00_Ability.json#L1552) · [巨树配置 Ability53201](../../../../TurnBasedGameData/Config/ConfigAbility/Equip/Equip31.json)。

## 时点及模型判别

| 模型 | 既有证据怎样约束 | 追加观测 |
| --- | --- | --- |
| A：战斗外养成初始化，局部 Buff 独立 | 符合白/蓝、静态击破和效抗，也符合创建后显式子状态。可实施候选须逐项确认代表性效果 | 只改风堇的一件遗器，在进战前、召唤前、刚召唤和同一战斗后段依次读双方 |
| B：召唤瞬间按层快照 | 当快照取全量 `effective` 并充当白值时，三项白值配置与截图直接抵触。效抗已存在的 +50% 在小伊卡面板未呈现，亦限制全量快照；选择性快照仍可与 A 相合 | 只给忆师施加普通单体 ATK/暴伤，比较在 Buff 存在与消失之后的首次/再次召唤及旧实例 |
| C：实时按层继承 | 全量读取可因显式双覆盖而产生重复贡献。本场只证明特定效果使两者一起变化，部分静态或特定字段实时读取仍待测 | 小伊卡已在场后给风堇施加与移除同一单体效果，多取一个小伊卡有直接状态的对照 |
| D：混合 | 已见比例/固定初始值、显式创建补发、事件重算、属性覆盖及角色专用 HP 同步，需分别建模。 native 一般同步语义仍不明 | 再用衣匠或长夜复做单体 ATK/暴伤及一个转化 ATK 对照，并记录两方状态列表 |

重点判别转化来源：让目标先获得一个已确认的直接 ATK 加成，另一次用等量的转化 ATK，且两个实验都只给忆师施加。召唤前、召唤后、移除后读取忆灵白值、有效 ATK 与状态。如果两种加成只在直接分支改变忆灵，才有证据支持该属性会筛选可转化贡献。若两者均可以改变忆灵，还需区分原生读取量与显式目标联动。若都无改变，仍要用静态非零对照检验战斗外来源。 [追加实验](experiment-plan.md)。

## 现有 Stat System 的接口边界

现有 `EntityStatSeed` 可独立保存白值、静态可转化部分、转化所得和来源。已确认的静态来源可以用相同配装条目构造角色与忆灵，继承系数需要标到具体属性和贡献来源。 `ResolvedContribution` 可表达已经取样的固定贡献和 `whiteRatio`，并保存输入版本；`LiveContribution` 可实现有明确方向的跨实体转化，产出进入 `converted`。普通实时转化可读取 `white` 或 `convertible`，后续阶段允许受约束的 `effective` 读取，并拒绝同阶段的写回依赖。

若实机验证某个贡献只在已知事件刷新，运行时应当在那个事件用明确源读取更新具名实例，保持原子提交、独立生命周期和历史来源。若需要确证的速度终端覆盖，再验证其应作用于面板、转化或调度哪些入口，继续保留加速状态及其可解释来源。直到通用同步时点获得证据，避免为所有属性递归读取忆师 `effective`。 [Stat 设计](../../design/in-combat-stat.md) · [当前求值阶段](../../../src/stat/evaluate.ts#L178)。
