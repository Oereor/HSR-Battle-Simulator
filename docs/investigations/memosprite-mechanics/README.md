# 忆灵与召唤物机制调查

本目录记录配置审计、实机截图和回放对照、实验方案及修正规格。下文的原始诊断数据使用模拟器基线 `main@9442861a73f976464811d411c2e8fb7e02e69f1c`、`wave-one-6`、schema 2。数据基线为 `TurnBasedGameData@957e082a26122ad5a9f41d7b7746a363c7fcef25`（4.7.0），复用 `HSR-Battle-Engine-Audit@f94da7eecc63deff048f51f92fe8029df119812d`。维护者回放停在刻律德菈 `turn:5`、`natural:3`、`window:301`，回合开始结算后、主动行动前。 [基线验收](../../first-wave-verification.md) · [小伊卡复现](hyacine-ica-case-study.md)

## 正式引擎验证

确认后已在 `wave-one-7` 实现小伊卡属性分层、独立增益、逐目标治疗、两侧治疗累计与回能路由。研究报告的原始模拟表仍用于说明 v6 误差。v7 两条校验路径复现四个实机累计值与无击杀忆灵技后的能量，庭院的最后刷新仍需独立观测。 [v7 验收记录](../../first-wave-verification.md#风堇与小伊卡验收)

## 主要结论

- **属性。** 小伊卡的 HP、ATK、DEF 可用风堇战斗外静态数据和小伊卡独立战斗增益逐列重建。HP 候选让 50% 同时作用于养成白值和静态额外量，再叠加小伊卡受益的 80%+600 与 20%。ATK／DEF 白值与风堇养成白值一致。现有模拟把风堇召唤时的有效总值当白值，令「夜想曲」重复进入小伊卡攻击力，且把风堇战斗效果抵抗的 50 个百分点一并写入。截图还支持小伊卡具有 18.8% 击破特攻、119.4% 能量恢复效率及 140 面板能量上限。六个忆灵案例说明 HP、速度和同步例外各有特化，默认同步的原生读取时点尚待实验。 [属性继承矩阵](stat-inheritance.md)
- **覆盖。** 夜想曲通过实体创建监听补施，小伊卡持有自己的实例。雨过天晴有风堇父状态及受益实体子状态。暴风停歇按风堇速度更新并明确覆盖小伊卡；庭院依 HP 下降和目标资格施加，小伊卡有独立的 `SpeedOverride=0`，所以 +30% 可见而速度维持 0。实机六项 Buff 中，当前回放只有四项对应实例；缺少小伊卡庭院和暴风停歇。召唤前的队伍增益是否覆盖后来出现的忆灵取决于各效果的选择器及刷新路径。 [Buff 覆盖矩阵](buff-coverage.md)
- **资源。** 小伊卡召唤的 +15 与首召额外 +30 在配置中直接指向风堇。忆灵技配置有 5 点基础回能，实机无击杀出手后风堇显示 11，符合终结技和忆灵技各回 5 点、两者应用 119.4394% 效率后的 11.943940。回放仍停在 5.971970，缺少忆灵技的入账。当前受击实现也缺少到忆师资源槽的路由。能量倍率依效果和事件决定：藿藿群回使用按忆师合并的显式选择器，和两个独立命中的回能语义分开验证。单次命中、击杀及 ERR 读数的游戏侧证据分级见矩阵。 [能量与资源矩阵](energy-and-resources.md)
- **累计治疗。** 有秘技组实机为战技后 23,044、刻律德菈选技前 20,526；无秘技组为 6,642、11,839。两组误差已在终结技前出现。按配置顺序先结算秘技治疗、再加生命上限，并让施法内后续治疗读取女武神触发后的风堇速度，推导得到四个与实机截断值一致的累计。后续仍需用逐目标治疗验证这一读取边界。 [两组治疗对照与逐笔复算](hyacine-ica-case-study.md#有无秘技受控对照)
- **实体。** 小伊卡有场地身份、可持有合法的增益且用插入请求获得额外回合；衣匠有自然行动，迷迷有独立充能，德谬歌另有锁速与不可选中配置。普通神君、账账的创建入口和行动身份来自 `CreateBattleEvent`，原审计还找到衣匠的场地实体与同号协助行动事件并存。 [实体模型](entity-model.md)

## 证据等级

| 等级 | 含义 |
| --- | --- |
| Observed | 游戏截图、维护者实机记录，或可复验工具的直接输出。条目注明来自游戏还是模拟器 |
| Configured | 在指定数据版本和定位可直接核查的字段、任务、目标或表达式 |
| Derived | 从已记录的输入和前提推导，可复算 |
| External | 第三方指南、社区实验或 Wiki。标注已知版本，适用性需要核对 |
| Confirmed | 维护者明确确认的规则或检查点 |
| Hypothesis | 可验证候选机制，附可区分的实机实验 |
| Unknown | 当前材料无法唯一确定 |

[证据索引 TSV](evidence.tsv) 提供原始路径、定位、结论和限制。场地、属性、增益及资源报告补充具体配置链。KQM 正文标注 3.2，早于风堇上线，文档中的特定实验例子只用于对应案例；其全文关联表能解析出标题，表格单元格在本轮的可用读取路径中未取得，本地指定代理 127.0.0.1:7890 拒绝连接。Wiki 可读内容为网页索引版本，页面未声明统一游戏小版本。hsr-databank 用于核对可用的数据入口及公式参考，游戏规则以独立证据判定。 [KQM 3.2 指南](https://hsr.keqingmains.com/misc/memosprite-mechanics/) · [KQM 关联实验表](https://docs.google.com/spreadsheets/d/e/2PACX-1vT63RMzgVl4fqMSt930Zm-VlvejEamZ-44TwyDXBfW9pZHEEtGwaixK3hyT5lbweD00-6Bq5yShBBhW/pubhtml) · [hsr-databank](https://github.com/cuiko/hsr-databank/blob/main/SKILL.md) · [Wiki 忆灵](https://honkai-star-rail.fandom.com/wiki/Memosprite) · [Wiki 能量](https://honkai-star-rail.fandom.com/wiki/Energy)

## 交付物与后续验收

- [实体模型](entity-model.md)、[属性矩阵](stat-inheritance.md)、[覆盖矩阵](buff-coverage.md)、[能量矩阵](energy-and-resources.md)
- [小伊卡案例](hyacine-ica-case-study.md)和[回放诊断脚本](../../../scripts/inspect-ica-checkpoint.mjs)
- [证据索引](evidence.tsv)、[追加实验](experiment-plan.md)、[待裁定问题](unresolved-questions.md)、[设计草案](architecture-proposal.md)

研究中的原始诊断表以 v6 为准。后续实现及其验收单列在上方链接。维护者补充的原始 JSON 仍保留在本地原位置。
