# 历史发现复核

以 [基线](../baseline.md) 为准。历史编号来自 docs/investigations 下 architecture-audit/findings.tsv、architecture-hardening/finding-status.tsv、architecture-correctness-hardening/audits/findings.md、action-scheduling-audit/findings.tsv。复核采用现行代码、已执行套件和本轮探针。已修复仅指原反例，不背书未测变体。

## 第一轮 15 项

|ID|当前判断与复核位置|
|---|---|
|RUNTIME-003|已修复。profiles/allies/evernight.ts 受击收束按存活过滤，tests/unit/evernight-profile.test.ts 致死收益|
|SCOPE-001|已修复。cerydra.ts 军功与复制资格独立，ally-profiles.test.ts 辅助战技|
|EQUIP-001|已修复。equipment.ts 虹光按所属关系和完整攻击，evernight-profile.test.ts 换穿|
|EQUIP-002|同叠影已修复，异叠影待证。state.ts:743–755 与 B03|
|EQUIP-003|已修复。castorice-profile.test.ts:404 及焰息类别与共享攻击结算。首击时序以 B 审计为准|
|VERIFY-001|已修复。battle/verification.ts 与 observed-frontier.test.mjs 保留路径和观测一致性，不作为正式求解协议|
|VERIFY-002|原定义身份问题已修复。replay-identity.ts:30–38、composition.test.ts:254。随机决策完整性另见 D-02|
|BUILD-002|原快照反例已修复。progression.ts:40–96 重算静态贡献。自由实例化仍受限，新增字段漏验见 A-03|
|RUNTIME-001|原外部输入污染已修复。composition.ts:125 与 composition.test.ts:159。本轮双实例首窗口探针通过|
|RUNTIME-002|已修复。cyrene-profile.test.ts:55 逐受益人计时，参照 modifier-system 自然时钟|
|RUNTIME-004|已修复。runtime.ts:1778–1788 清波请求。与关卡胜利判定分开|
|SCOPE-002|已修复已知优先级。composition.ts:200–212 仅排序已知回调，24 站位回归。未知同优先级不能外推|
|SCOPE-003|原精度标识已补。moc-turbulence.ts 与 moc-turbulence.test.ts，活动外推精度仍有限|
|ARCH-001|已收口。poems.ts:1–29 共享协议，cyrene-profile.test.ts:152 检查消耗|
|BUILD-001|原 HEAD 依赖已解除。extract-wave-one.mjs 和四锁以 Git 对象和指纹为准。未用新样本覆盖历史锁|

## 后续强化与调度

|来源|复核与处置|
|---|---|
|composable-runtime/README、coupling-audit、acceptance-matrix|Archer 首波和记忆队阶段入场仍是历史验收端点。七人、两条路线的覆盖结论已过时，见 A 和 C。技能、装备组合与共享 Runtime 继续可用|
|P0-01、P1-02/03/05/19/20|原问题已修复。mortenax-blade.ts 结界回能，acheron.ts:13–14 负面锁，hearse.test.ts 致死反例，composition.ts:35 冻结规则，runtime.ts 构造及 validateOptions。保留支付时机和资格复查|
|P1-04/06、P2-09/10|验收工具修复保留。verification-cli.test.ts、app/research/exchange.ts 与 scripts/verify-scenario.mjs。旧窗口数量已失效，不用作新路线断言|
|P2-07/08/11|共享 queries、skill-steps、phase 和统一 scene 注册仍在，graph.mjs 解析 Svelte。场景注册集中化已完成，关卡与队伍耦合仍存在|
|P3-12/14/15/18|保留原判断。请求支付与执行栈、灵柩站位、专属诗歌、公共导出及施技身份各有机制或工程依据。类型环和高扇入不等于值环|
|P3-13/17|待证及风险仍在。equipment.ts firstNight 多来源优先级与 scene.ts 静态快照断言不能直接推广到任意输入|
|P3-16|原交互描述失效。Controls 与控制器当前禁止历史提交，见 F-02|
|AS-001/002/004|已修复。runtime.ts:1491–1552 区分逻辑攻击保护、资格、排序和等待原因，battle-scheduler.test.ts 覆盖|
|AS-003|仍待证。昔涟与缇宝触发时点不能仅凭头像出现判断，缺缇宝实现，不扩内容|
|AS-005/006|已落实。castorice.ts 召唤与提前分离，timeline.ts 同步行动槽。保护关联建立、解除和同批次排序|
|AS-007|原阶段所有者回调已修复。15fc7e0 的 runtime.ts:633–677 又接入 queuePhaseRecovery，旧交接的规则版本不能直接套用。C-05 保留新 Limbo 时序问题|

当前规格和回归优先于旧交接中的场景版本。未进行新实机复现或整段历史见证搜索。
