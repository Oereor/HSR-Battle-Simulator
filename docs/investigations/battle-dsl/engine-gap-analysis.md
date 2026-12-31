# 引擎能力与候选改进

行号基于 [来源](SOURCES.md)。B/ 为 src/battle/，R 为其中 runtime.ts，T/ 为 tests/unit/，测试名省略 .test.ts。逐项依据和限制见 [H 审计](domains/H-engine-audit.md)、[源码索引](evidence/H.tsv) 和 [FH 复审](reviews/FH.md)。状态仅覆盖表述的能力。优先级用于下一轮验证，成本低为现有用例复核，中为新增对照场景，高为跨规则或实机实验。

|对应能力与研究编号|状态|实现与测试依据|候选工作、影响及成本|
|---|---|---|---|
|行动资格、延迟保护与排序 H-001、F-004|Supported|R:1851–1872，T/battle-scheduler:207,257,273|P0 中。先记录请求、资格、启动及中止的独立时间点，防止改变合法输入窗|
|跨类型优先与重试 H-004、OBS-701|Unknown semantics|B/profiles/allies/cyrene.ts:159–161,210，T/battle-scheduler:207 为本地边界|P0 高。只比较同一边界均合格的请求，不用显示顺序设优先级|
|事件候选与读取 B-001、C-002、H-002|Partially supported|R:818–894，T/battle-runtime:57–80|P0 中。核对移除、重入、新增候选与新状态读取，避免重复触发|
|逐击、削韧、伤害结算 F-001、H-003|Supported|R:1368,1442–1447,1606–1673，src/damage/calculate.ts:51–104，T/damage:8,26|P0 中。对照末击死亡及追击中止，保护攻击身份与收尾次数|
|状态合并、属性、寿命 B-002 至 005、H-005|Partially supported|B/state.ts:122–138,796–875，T/shield-stacking:28|P0 中。重施策略按来源、层、时钟矩阵核对，防止错误刷新或清除|
|资源记录与能量路由 F-003、H-006|Supported|B/state.ts:714–740，B/energy.ts:31–60，T/energy:67,86,184|P1 低。区分请求、实际变化、溢出及归属，不由 SP 命名改映射|
|黄泉计数转移 H-007、D-006|Profile-specific|B/profiles/allies/acheron.ts:60–83,182–196，tests/acheron.test.ts:87–97|P1 中。比较其他角色能否复用来源和转移条件，保留阈值、选敌与扣层规则|
|召唤者、死亡、离场 G-004/005、H-008|Supported|B/state.ts:310–377,441–442，T/battle-runtime:31,91,188|P1 中。核对跨波、阶段与主人死亡。阵型映射不推及伤害归属|
|随机与可观测选择 D-006、F-007、H-009|Supported|R:778–812，B/solver.ts:115，T/battle-runtime:125,397,452|P0 中。核对空集、单候选与重复候选的随机推进，保护确定性|
|事务草稿、路线重放与搜索 H-010|Supported|B/state.ts:541–552，B/solver.ts:246–259，tests/integration/portable-replay.test.ts:35|P1 低。用同身份输入回放检查隔离，保留历史拒绝条件|
|任意执行帧公开分叉恢复 H-011|Unsupported|R:292–328,392–441，T/solver-driver:97–99 仅支持前缀重建证据|P2 高。先测重放成本和必要性，不据此要求持久化内部栈|
|只读展示投影 B-006、H-012|Presentation only|B/presentation.ts:40,81,113，T/damage-presentation:35,50|P2 低。展示值与结算值分开，带写入的状态另审|

AI 的评分策略与求解器排序目标不同（G-002、B/solver.ts:177–195、T/solver-driver:89）。同名模板解析、上下文继承和表达式操作数的上游时点为 Unknown semantics（A-006、E-002 至 005）。现有实现只作为行为对照，未提出执行上游模板或复制 AI 的要求。
