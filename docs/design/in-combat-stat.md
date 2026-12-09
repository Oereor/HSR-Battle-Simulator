# 战斗内面板属性设计

本阶段为每个战斗实体计算可追踪的属性面板，供伤害、行动序列和后续结算读取。角色培养、光锥及遗器的战斗外属性沿用 HSR-Database 的计算成果。Stat 负责属性存储、归层、计算和读取。Modifier 负责触发、施加、刷新、移除、叠层及持续时间。命中专属修正由结算层收集，继续交给现有 Damage System 计算。本文的模块契约已达成一致，机制表逐项标注实测、配置与待验证的内容。 [单次伤害规格](damage-calculation.md)

## 属性模型与初始化

| 属性视图 | 定义 | 用途 |
| --- | --- | --- |
| 白值 `white` | HP、ATK、DEF、SPD 各自的基础值，单独保存 | 同属性的白值百分比修正。停云赐福也读取受益者的 ATK 白值 |
| 可转化部分 `convertible` | 战斗外可转化部分，加上已生效的直接贡献和明确归入本层的效果 | 普通属性转化默认读取此层 |
| 转化所得部分 `converted` | 战斗外已知的转化所得，加上战斗内归入本层的贡献 | 用于最终面板和明细 |
| 最终面板 `effective` | 可转化部分与转化所得部分之和 | 伤害参照、行动速度、指定读取最终面板的效果 |
| 本次结算值 | 在选定时点的面板上应用本次结算专属修正或覆盖 | 特定命中或目标的计算，由结算层持有 |

HP、ATK、DEF、SPD 的新增白值百分比项按 `白值 × 百分比` 换算为点数，和新增固定点数相加。暴击率、暴伤、击破特攻、效果命中等使用小数，直接加减百分点。操作方式和产出归层分别记录。例如知更鸟的 200 点固定 ATK 与比例部分一起进入转化所得，停云赐福算出的固定 ATK 整笔进入可转化部分。所有属性保留 JavaScript Number 精度。暴击率超过 100% 的部分仍保留在面板，由伤害判定对概率截断，由星期日六魂按规则消费溢出。

初始化适配 `createStatSeedFromPropertyContributions(entity, properties)` 接收与 HSR-Database `collectPropertyContributions` 输出结构一致的静态条目。它使用仓库内独立的属性映射与汇总模块，原始数值与 HSR-Database `finalizePlayerStats(...).values` 对照。该适配支持四项白值、角色和光锥静态属性、词条、静态套装、行迹及来源。直接贡献归入可转化部分。已合并的数值进入 Stat 后，原始贡献清单只用于说明和核对。遗器套装与光锥的条件 Ability 随配装保留身份，在战斗中由 Modifier 生效。例如繁星竞技场的静态暴率与达到阈值后的战技增伤分别进入初始化和命中结算。 [本地适配模块](../../src/stat/database-seed.ts) · [战斗外计算管线](../../../HSR-Database/src/lib/player/stat-synthesis.ts) · [Archer 验证经验](../game-verification.md)

若其他来源已含战斗外转化，调用方显式提供可转化和转化所得两部分。只掌握总值时可用于读取最终面板和构造手工伤害请求。只提供总值的属性在参与分层读取或重算时，应报告缺失的层级或白值，避免凭总值猜测组成。真实为零和输入未知分别表示。

## 属性贡献与求值流程

每条生效贡献带稳定 ID、受益实体和属性，以及施加者、效果来源与实例 ID。Modifier 在同一个状态变更中替换或移除对应贡献。Stat 接收已生效贡献的集合，每次从同一份战斗外输入重算。贡献写入类别、来源属性的读取视图、取值时点各自独立。

1. **计算可转化部分。** 对全体实体汇总初始值、白值百分比项、固定项和已经求值且可转化的贡献。停云的两个分支都在这一步进入受益者面板。
2. **计算转化所得及最终面板。** 合入已锁定的转化贡献。普通实时转换读第一步已完成的白值或可转化部分，结果进入转化所得。直接从当前版本的贡献重算，无需在来源每次变化时重复挂载状态。
3. **处理明确读取最终值的后续规则。** 在第二步完成后，用其结果计算这类派生项，再提交完整面板。例如先求出万敌转化所得的暴率，再以包含这部分的未截断暴率计算星期日六魂的暴伤。首版支持这一层有向依赖。同一批后续规则读取同一视图，第一、二步都不回读这一批产物。后续规则若读取某个实体属性的转化所得或最终值，而该属性也由同批规则写入，应报告依赖冲突，避免结果受注册顺序影响。

这里的步骤是项目的求值顺序。单次读面板只读取已完成的同一版本。变更通知由外层在提交后派发，回调产生的新变更进入下一批。错误应包含实体、属性与贡献来源。首版用固定顺序重算即可，观察到实际性能问题后可按版本缓存。 [属性变更与回调配置调查](../../../HSR-Battle-Engine-Audit/04-callback-trigger/report.md) · [行动规划器的速度求值](../../../HSR-Game-Tools/src/tools/action-planner/engine/queue.ts#L63)

### 快照、实时与事件更新

| 方式 | 责任与行为 | 锚点 |
| --- | --- | --- |
| 施加时快照 | Modifier 在施加时读取规则指定的视图，保存求值后的贡献以及读取明细。来源后来改变时，已有贡献持续使用原值。刷新时重新取值并替换原贡献 | 花火战技 |
| 实时派生 | Modifier 保存生效状态和参与实体。每个战斗状态版本由 Stat 使用当前来源值重新求出贡献 | 刻律德菈的军功 |
| 指定事件更新 | Modifier 在该效果规定的事件重新取样，并持有结果直至下一个更新事件。来源变化能否触发更新由具体效果定义 | 有属性变化监听的效果 |

如果实时重算和属性变更事件更新在所有可见时点得到相同结果，两者可以共享一种项目实现。可用命中、回合切换和面板读数区分有实际时序差别的效果。快照结果的归层独立于是否锁值。花火刷新时可以读到该规则允许读取的其他效果，花火的产出仍归转化所得。

### 公共接口

下面的类型描述模块之间的数据形状。公式可用只接收已声明输入的纯函数表达，阈值、档位、上限、混合固定值和多实体输入由具体规则定义。

```ts
type StatView = 'white' | 'convertible' | 'converted' | 'effective';

type StatRead = {
  entity: EntityId;
  stat: StatKey;
  view: StatView;
};

type ResolvedContribution = ContributionIdentity & {
  target: { entity: EntityId; stat: StatKey };
  layer: 'convertible' | 'converted';
  operation: 'add' | 'whiteRatio';
  value: number;
  snapshot?: { revision: number; reads: readonly StatReading[] };
};

type LiveContribution = ContributionIdentity & {
  target: { entity: EntityId; stat: StatKey };
  stage: 'conversion' | 'afterConversion';
  reads: readonly StatRead[];
  evaluate: (values: readonly number[]) => number;
};

function evaluateStats(
  seeds: readonly EntityStatSeed[],
  resolved?: readonly ResolvedContribution[],
  live?: readonly LiveContribution[],
): StatFrame;

interface StatFrame {
  read(ref: StatRead): number;
  explain(ref: StatRead): StatBreakdown;
}
```

`ContributionIdentity` 关联稳定贡献 ID、施加者及效果实例。同一次调用中的贡献 ID 必须唯一。`EntityStatSeed.stats` 按属性键接收 `{ mode: 'split', convertible, converted, white?, sources? }` 或 `{ mode: 'total', effective, white?, sources? }`。`StatBreakdown` 解释实际用到的初始值、直接修正、转化输入和输出，以及快照版本。首版实时派生项只写入转化所得。已知归入可转化部分的停云赐福直接作为已求值贡献输入。跨角色用实体实例 ID 寻址，同名角色或多个召唤物各有自己的属性记录。 [从面板构造伤害请求的示例](../../examples/stat-damage.mjs)

## 代表机制与证据

项目实测来自维护者提供的游戏内观察。当前记录尚未给出版本、截图索引和精确面板差值时，保留其能够区分的机制结论。配置观察基于相邻 TurnBasedGameData 的 4.7.0 快照 `957e082a26`。社区资料和第三方实现用于补充候选规则。

| 机制 | 设计表达 | 证据与待核对项 |
| --- | --- | --- |
| **停云战技 → 刻律德菈 → Archer** | 赐福取受益者白值 ATK 比例与停云当前 ATK 比例上限的较小者，两个分支的固定 ATK 都进入受益者可转化部分。军功读取刻律德菈当前可转化 ATK，结果进入持有军功者的转化所得 | **维护者实测**。停云在触发上限的情况下给刻律德菈施放战技，已有军功的 Archer 随即取得更高的 ATK 加成。维护者确认两分支的产出均可再转化。停云上限读取是否包含她自己获得的转化 ATK，现有实测尚未区分 |
| **万敌额外能力 → 星期日六魂** | 万敌用开战时的可转化生命上限按阈值和上限求额外暴率。星期日六魂读取目标实际暴率，含转化所得，按超出 100% 的部分生成额外暴伤 | **维护者实测确认**万敌转出的暴率可参与星期日六魂。4.7.0 配置中六魂读取名为 `CriticalChanceBase` 的字段，字段命名不足以决定游戏内读取口径。小于 1 个百分点的溢出如何计入仍待测 |
| **星期日终结技 → 花火战技 → Archer** | 花火的战技在施加或刷新时取样，并将本次增加的暴伤作为快照。采样需能读到星期日终结技提供的暴伤 | **维护者实测**。先给 Archer 挂花火战技，再提高花火的暴伤，Archer 的旧加成不变。花火重施战技后，Archer 获得更高加成。该实验确认这项外部暴伤被读取，其他来源的转化暴伤是否一律计入可继续验证 |
| **流萤额外能力** | 自身可转化 ATK 经阈值规则提供转化所得击破特攻 | **配置**。普通版和强化版配置都分别读取 ATK 与 ATK 转化项，再写击破特攻转化项。按版本核对阈值和档位，连续与分档用临界点实验区分 |
| **知更鸟终结技** | 跨实体读取来源可转化 ATK，比例与固定值一起作为转化所得。10 级为 22.8% 加 200 点 | **配置与社区报告**。协奏有属性变化刷新入口。固定 ATK 与百分比 ATK 的全部刷新触发点仍需对照 |
| **波提欧额外能力** | 自身可转化击破特攻提供转化所得暴率与暴伤，分别应用上限 | **配置与社区报告**。有来源变化监听。社区资料给出的上限为 30% 暴率、150% 暴伤 |
| **阮·梅二魂** | 按本次目标是否已击破，收集本次命中的 ATK 白值百分比修正 | **配置**。命中前修改伤害数据。用同一出手分别命中已击破和未击破目标，核对常驻面板与两次结算 |
| **繁星竞技场** | 静态暴率纳入战斗外面板。命中阈值满足时，加算本次普攻或战技的 20% 增伤 | **配置与项目 Archer 实测**。战技与终结技的作用范围已交叉核对。由转化所得暴率跨过 70% 是否触发，可单独实测 |
| **忆灵与召唤物** | 各自拥有实体和属性种子。所继承的字段、来源视图及同步时点由召唤规则提供。阿格莱雅与衣匠的速度可以作为一项转化的两个输入 | **配置**。衣匠与小伊卡的同步例外名单均排除速度相关字段。继承中各层的同步和初始化细节属于后续实体设计 |

停云赐福的两条上限分支汇入同一个 ATK 贡献。刻律德菈配置既有来源属性变更观察，也向军功目标写入 `AttackConvert`。花火和星期日的实测用于校准相关配置字段所代表的读取口径。 [停云配置](../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Tingyun_00_Ability.json#L451) · [刻律德菈配置](../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Cerydra_00_Ability.json#L5280) · [星期日配置](../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Sunday_10_Ability.json#L4514) · [花火配置](../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Sparkle_00_Ability.json#L2969)

外部实现提供了不同的对照。hsr-databank 总结普通双层规则。HSR_Nous 分开描述读写层、快照和逐效果例外。Fribbels 的通用实现用总值减去不可转化贡献得到输入，其中星期日规则和项目实测对“转化暴率能否参与”的结论不同。hsr_modeling 在施放时计算知更鸟增益，本地配置另有刷新路径。涉及版本或行为分歧时，保留具体效果与证据。 [hsr-databank](https://github.com/cuiko/hsr-databank/blob/main/references/formulas.md) · [HSR_Nous](https://github.com/pzc2004/HSR_Nous/blob/main/src/hsr_nous/sim_schema/docs/04_modifier.md) · [Fribbels](https://github.com/fribbels/hsr-optimizer/blob/main/src/lib/conditionals/character/1300/Sunday.ts) · [hsr_modeling](https://github.com/lakeofsky347/hsr_modeling/blob/main/engine2/overrides/1309_robin.js)

## 与 DamageRequest 的边界

请求构建层在确定命中时点、属性、攻击类别和目标后读取同一版本的面板，再使用 Modifier 提供的本次修正。效果属于哪个面板或乘区由效果定义指定。繁星写入 `boosts`，阮·梅二魂修正本次 ATK 参照值，追加攻击专属暴伤写入这次可暴击命中的暴伤。固定暴击规则使用现有 `critical` 接口，暴击结果继续由上游解析。

ATK、HP 和作为伤害倍率参照的 DEF 使用本次结算值。**受击目标的防御乘区**使用其白值或单位数据给出的基础 DEF，分别收集固定修正和百分比修正，并单列本次无视防御。保留防御的原始贡献，按现行公式完成最终截断。把面板总 DEF 作为基础值会改变无视防御的计算基数。抗性同样保留目标基础抗性与各项贡献，本次穿透单列，截断仍由 Damage System 完成。 [伤害请求契约](damage-calculation.md)

## 实现范围与验收

首版实现战斗外输入适配契约、具名贡献和只读求值内核。通过手工构造的 Modifier 输出及命中请求样例验收接口。完整状态调度、通用表达式 DSL、召唤属性同步和按游戏配置自动生成全部效果留给后续模块。

- **初始化与精度**。验证白值不同于战斗外面板。对同一配装比对 HSR-Database 原始值，验证静态套装属性只计一次、带格式的 UI 值不进入计算。覆盖明确拆分、仅有总值和缺失白值三种输入。
- **归层与取值**。覆盖多个百分比和固定项、跨实体多输入、分支上限、分段档位、普通转化排除转化所得，以及星期日六魂明确读取最终暴率。以 95% 可转化暴率加 10% 转化暴率作为理论用例，验证六魂依据 105% 计算溢出。
- **刷新与实时回归**。模拟停云两分支变更刻律德菈的可转化 ATK，并检查既有军功在下一份一致面板中更新。模拟星期日终结技提高花火暴伤，检查旧快照不变，刷新时才使用新值。覆盖贡献替换、移除和读取明细。
- **命中条件与稳定性**。覆盖繁星战技与终结技、阮·梅二魂按目标区分、暴击概率截断保留原暴率，以及 DEF 和 RES 避免重复计算。验证相同输入重放一致，同批贡献换序后结果在浮点容差内一致，后续规则发生依赖冲突时明确报错。
- **游戏内补测**。优先在停云上限确实生效时，仅改变停云 ATK 的来源，测试上限是否吃到她的转化 ATK。给处在 70% 以下的繁星佩戴者只加转化暴率，比较同状态的战技暴击跳字。分别在知更鸟开大后改固定 ATK 与百分比 ATK，记录队友面板是即时变化还是等到某个事件。对流萤、万敌和星期日的阈值，使用门槛两侧和档位中间的数值区分连续计算与分档。
