# 反事实与性质诊断矩阵

在仓库根目录、Node 24 执行。用 pnpm build:headless 构建。诊断独立于默认 Vitest，不把已知缺陷写成默认通过条件。进程成功表示完成观察及控制断言，具体反例按 [Findings](findings.tsv) 检查。fixture 和 build 的数据依赖见[基线](baseline.md)。

```sh
node scripts/audit/graph.mjs
node scripts/audit/teams.mjs --sweep
node scripts/audit/runtime.mjs
node --experimental-transform-types scripts/audit/build.mjs
node scripts/audit/verify.mjs --detail --candidate
node --experimental-transform-types scripts/audit/fixture.mjs --scenario archer --check
node --experimental-transform-types scripts/audit/fixture.mjs --scenario remembrance --check
```

复查场地需本地原候选。以下 A、B 临时导出路径应选用全新文件，勿覆盖归档。

```sh
node examples/wave-one.mjs --auto --scenario archer-moc --out .video-evidence/probe-a.json
node examples/wave-one.mjs --auto --scenario remembrance-moc --out .video-evidence/probe-b.json
node scripts/audit/field.mjs .video-evidence/probe-a.json .video-evidence/probe-b.json .video-evidence/remembrance-v25-candidate.json
```

|入口与输入|判据|本次结果|
|---|---|---|
|teams，七人逐个对首波双精英，3/5 点，种子 1|最多 42 次输入，优先继续、强化战技、战技和普攻。每人至少一次本人 skillEnded|七人全达。除风堇外该策略下单人均战败，战败是正常终态|
|teams，刻律德菈+风堇、+Archer|核对实际技能及授勋后的反应|两队均有本人战技。秘技固定持有人对照见 SCOPE-001|
|teams，遐蝶+风堇，加入长夜月|非原队下实际技能与资源|两人新蕊到34000。三人长夜月完成战技，忆质8。没有以这些数值代替实机期望|
|teams，昔涟+Archer，昔涟+花火+长夜月+风堇|非黄金裔未来、不同忆灵同时存在|Archer 被记为 future-seen/1015。四人均施放战技，追忆14。未证明所有诗歌可用|
|teams，改七个角色实例名|归一化显示标签后按顺序比较技能结束及伤害|7/7 相等，未覆盖所有交互。对照须保持敌方容量5，避免改变召唤数量|
|teams，双 Runtime 交替|种子对1/2、7/8、29/30，以相同定义分别执行和交错执行|状态、Trace、导出输入深等。外部对象变异另见 RUNTIME-001|
|teams --sweep，长夜月单人或配遐蝶、花火、Archer|种子1–32，各42输入内查 blocked，首个反例打印末四事件|128 个前缀未阻断。定向低血量才暴露 RUNTIME-003，说明盲扫检错有限|
|teams，B 站位与秘技|去治疗、去昔涟、倒序和两种结算模型|原站位选定指标同，倒序分歧见 SCOPE-002|
|teams、field，场地|5/20/25/30/40/45 点自然与固定分开|A 默认确实进入 25，见 SCOPE-003|
|build，可信合成|七人原快照回归，变更行迹、等级、星魂、光锥、套装与真实拉条|见[分项](progression-and-equipment-audit.md)，EQUIP-001–003。人为不一致输入另列 BUILD-002|
|runtime，合成无关来源、额外回合、父子及代次|两个来源各自耗400、治疗1030；退场旧代不再执行，失败批次回滚|新蕊两次均0→400→1430，其余控制断言通过。四项局限见[生命周期](runtime-contract-audit.md)|
|verify，输入变异、互斥候选和区间|候选顺序无关、错误输入拒绝、同终点复核|VERIFY-001/002，详见[逐项口径](scenario-and-replay-audit.md)|

替换槽位或执行顺序仅作对照，不预设结果不变。小范围生成测试未出现失败种子，不代表穷尽所有合法策略。致死例已将长战斗缩减为单个攻击，装备例只保留一或两人，随机比较例只保留同一个锚点的两条读数。
