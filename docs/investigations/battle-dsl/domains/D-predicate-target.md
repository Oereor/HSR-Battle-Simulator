# D 条件、上下文与候选目标

按 [来源](../SOURCES.md) 4.8.0 和 [D 索引](../evidence/D.tsv) 复核。以下结构、计数评级 Confirmed。计数来自 config 组，含冒险、活动、AI 与表现任务，不能当作战斗执行频率。引擎位置相对 src/battle，测试相对 tests，本节只核对断言。

## D-001 条件组合

222 种 RPG.GameCore.By 前缀类型中有 ByAnd 10,039、ByAny 3,337、ByNot 400。前两者带子列表的样例与后者单 Predicate 的样例均来自冒险 AI。黄泉的目标过滤同时含 ByAnd 和叶子 Inverse，表明否定还有字段形态。组合可用于分支和候选过滤，High confidence。把所有 By 节点直接当战斗条件会混入警戒和动画区判断。短路及概率条件是否消耗随机数 Unknown。若能观察后续共享随机流，比较首条件恒假时含随机分支与删去分支后的同种子轨迹。eligibility.ts:16–34 已区分候选存在和执行时目标合法，tests/acheron.test.ts:98 对应不同用途的目标集合。

## D-002 读值与选择主体

史瓦罗 AI 的 Caster 血量比与 0.5 做 Less 比较。活动被动的 ParamEntity2 属性 MaxSpecialSP 与 0 做 Greater 比较。AI 因子表另有 Caster 持有指定 Modifier 的判断。High confidence，条件需要同时给出读取对象、量纲和比较符。上限为正不足以证明当前资源可支付，MaxSpecialSP 在此不能直接映射到战技点。profiles/allies/acheron.ts:278,319 分别用队伍点数与逐目标负面，unit/phase-six-two-acheron.test.ts:79 区分同次攻击的不同目标。建议固定上限让当前值跨零，另以血量恰为 50% 和低一单位区分阈值、舍入与读取时间。

## D-003 星魂和行迹

ByRankActivated 的 1,577 例都带 TriggerKey，135 例显式给 TargetType。BySkillPointActivated 的 662 例中 37 例显式给 TargetType，另有 PointSpecial1 两例，不能限定为三大行迹。黄泉同一 OnStart 下的星魂键对应表中 130806，PointB2 对应 1308102。反例为 100106 与 130806 共用相同星魂键，不能仅据键绑定角色。High confidence，查表应带角色、形态及被检查者，缺省主体 Unknown。profiles/allies/acheron.ts:273–278 对照 unit/phase-six-two-acheron.test.ts:134,153 和 unit/profile-gates.test.ts:30。用施加者与持有者解锁情况相反的两组样本，再互换解锁，区分主体。

## D-004 实体类型、关系与上下文

GridFight 的 AI 因子对 ParamEntity 检查 Servant 掩码，活动回调则显式检查 Caster 和 ParamEntity 的召唤关系。另在 Servant 阵型条件发现从 Caster 连续两次 TargetMapSummoner 后参与 ByTargetListIntersects，第一操作数甚至是含点号与竖线的单个 Alias 字符串。不能把所有 Alias 当局部定义引用，也不能直接按竖线拆分。High confidence，实体类别、召唤关系与当前行动主体要分别保留。阵型配置不能证明战斗内伤害归属，缺失中间实体的结果 Unknown。types.ts:53,68,89、unit/action-order.test.ts:159–165 明确存在召唤者和行动关联不同的样例。建议复查关联转移前后指向召唤者的技能，再让中间实体退场，观察筛选或回退。

## D-005 集合与条件分支

TargetCompute 的 29 例为 Minus 18、Union 6、Intersect 5。活动样本从队伍中减去不可选对象。黄泉 AcheronPassiveSkillTarget 首项 TargetSelector 读取当前行动者技能状态，成功分支继续按目标类型、队伍判断，子树有合并、存活筛选和洗牌。TargetConcat 683 例的首条却在镜头展示字段内。High confidence，按条件选集合与按条件执行任务应分别描述。集合是否去重、顺序和未选分支是否求值 Unknown。formation.ts:42–56 有方向与邻接定义，tests/acheron.test.ts:54 覆盖主副目标。用主副目标重合的可复现机制核对命中次数与取首项顺序，再对照候选空集。

## D-006 排序与随机性的耦合

黄泉另一个别名 AcheronPassiveModifierTarget 的八项依次为敌方集合、存活筛选、洗牌、负面数、怪物等级、指定状态值三次降序、在场与可选过滤、取一。不要与 D-005 的技能别名混用。profiles/allies/acheron.ts:44–58,79–83 先逐级保留集真赤最多、精英、负面最多者，再由运行时处理并列。若连续排序稳定且等级分类一致，逆序取最高键可解释该实现（Hypothesis）。即使最终目标分布一致，先洗牌和仅并列时抽取的随机消耗也可能不同。tests/acheron.test.ts:87,98,115 覆盖转移、濒死和回放，未证明官方稳定排序。最小实验为让高层普通怪与低层精英竞争，再逐一拉平优先键、交换站位，记录多轮选中频率。独立检查自研同种子 Replay，不用实机频率推导随机流。

## 对自研能力的含义

候选生成应注明环境来源、候选自身、用途、读取时间和有序性。保留执行时合法性复核，随机消费由运行时记录。先补上述区分性测试，再决定是否抽出跨 Profile 的过滤或排序能力。当前证据不支持解释任意上游别名。
