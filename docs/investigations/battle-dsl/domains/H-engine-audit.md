# H 自研引擎审计

基线取 [SOURCES](../SOURCES.md)。[坐标表](../evidence/H.tsv) 以模拟器根目录及起始行定位。下列实现结构与测试断言为 Confirmed，属源码交叉核验，不声称本轮复跑或等同上游。B = src/battle，T = tests/unit，R = B/runtime.ts。支持度限定于每行写明的行为。

## 调度、事件与命中

|编号与支持度|代码与测试证据|边界、影响及最小检验|
|---|---|---|
|H-001 Supported|R:459、1851–1872 将预约、保护、候选和排序拆开。独立请求受 deferredAttack 保护，绑定攻击的工作另取候选，合法后按优先级与序号排序。T/battle-scheduler.test.ts:135,183,207,257|延期攻击期间仍可预约。若把所有插入都化成最高优先级，会错过资格检查。比较同一多段攻击内外的开始与预约时间。|
|H-002 Partially supported|R:818–894 固定候选序列，执行前复核 active，读取最新 view，非空 effects 可按攻击和来源、效果、目标去重，随后 steps 再读 view。T/battle-runtime.test.ts:57,82|一次派发并非统一快照。监听者中新加或移除状态时，不能据此推断上游 OnListen 的注册时机。最小检验为同一事件前监听移除后监听的所属状态，记录本次与下次触发数。|
|H-003 Supported|R:1368,1570,1606–1673 区分单击、削韧收尾、延迟攻击和伤害回调。src/damage/calculate.ts:51–104 分区求值。T/damage.test.ts:8,26；T/battle-runtime.test.ts:31,125|支持现有伤害请求。不能由总伤害推出逐击触发。用两击、首击破韧、次击致死，记录各击与攻击结束的事实数。|
|H-004 Confirmed / Unknown semantics|[OBS-701](../OPEN-QUESTIONS.md) 已确认德谬歌额外回合前缇宝可见待执行、回合完成后追击。旧 OBS-AS-002 的可见先后已补证。T/battle-scheduler.test.ts:207 仅锁定模拟器边界|精确创建点、重试及全局优先级仍未知。换波对照见 OBS-701。|

## 状态、资源与实体

|编号与支持度|实现、测试|边界与最小检验|
|---|---|---|
|H-005 Partially supported|B/state.ts:122–138,796–875 合并 resolved/live 属性，移除发布事实并检查子项；id 决定改变或新增，同 holder、group 的不同 variant 可直接拒绝，护盾按剩余量叠加封顶。T/shield-stacking.test.ts:28|已有护盾刷新不证明通用 ReplaceByCaster。双来源对同目标先后施加、再刷新首来源，比较层数、剩余时间及移除事件。|
|H-006 Supported|B/state.ts:714–740 场地资源与实体计数区分，记录请求量及前后值，实体计数仅携带 resource 时额外发布资源事实。B/energy.ts:31–60 处理能量归属。T/energy.test.ts:51,61,67,71|资源存储可复用，路由和每次变化是否触发监听需分别验证。用击杀、转阶段、无击杀忆灵技对比回能归属。|
|H-007 Profile-specific|B/profiles/allies/acheron.ts:9–13,60–65,158–159,182–196 将残梦和目标集真赤拆成计数、状态及转移逻辑。T/phase-six-two-acheron.test.ts:92,107,125,134|E2 自然回合和插入额外回合不同。统一为任意行动开始会多计。以同一角色连续两种行动并记录选技前计数验证。|
|H-008 Supported|B/state.ts:90,310–377,441–442 处理召唤者资格、阶段耗尽、死亡和离场传播。T/battle-runtime.test.ts:31,91,188|覆盖现有生命周期，不推导所有忆灵继承。保持召唤者不变，分别触发死亡、退场、转阶段，检查子实体可选性及回能。|

## 随机、搜索与显示

|编号与支持度|实现、测试|边界与最小检验|
|---|---|---|
|H-009 Supported|R:778–812 对单候选直接记录，observed 开选择窗，seeded 多候选才推进随机状态。B/solver.ts:115 另有搜索随机源。T/battle-runtime.test.ts:125,397,452|模拟器确定性不代表与游戏随机流相同。前置单候选再做相同加权抽取，对比种子及决策身份。|
|H-010 Supported|B/state.ts:541–552 事务复制容器和时间轴；B/solver.ts:246–259 重新装配并匹配路线；B/portable-replay.ts:98,113,160,173 解析、导出和恢复。T/solver-driver.test.ts:97–99、T/solver.test.ts:60、tests/integration/portable-replay.test.ts:35,46|支持前缀重建与版本隔离。用相同前缀分叉再回放，比较合法输入集合和 trace。|
|H-011 Unsupported|审计到的 R:292–328,392–441,524 与 B/solver.ts:246 所暴露的快照、检查点、路线重建中，没有任意执行帧原地复制后直接恢复的公开入口。T/solver-driver.test.ts:97–99 建两份 replay|仅限这些接口。事务副本不能证明包含派发游标、延迟攻击、随机和闭包。若后续提出分叉优化，先要求嵌套监听中途分支与前缀重建等价。|
|H-012 Presentation only|B/presentation.ts:40,81,113 读取 trace 投影；T/damage-presentation.test.ts:35,50 区分理论、计入和扣血。T/battle-runtime.test.ts:410,428 仍保留与显示同名的数值参数|仅就展示投影成立。仅改变标签，比较 Replay 身份；若改的是数值参数，应重新检查。不能按字段名称批量删含逻辑的镜头子树。|

## 既有证据的适用边界

- H-003 参见 [场景 C](../../damage-expansion/scenario-c-video-verification/README.md) 第 3 行和同目录 input-manifest.md 第 3–5 行。4.7.0、break-2、Schema 2 的 98 项可判定读数相容，开场能量仍不精确；不可据此证明逐击事件全序。
- H-005、H-007 参见 [历史审计](../../profile-semantic-audit/report.md) 第 3–8 行及 baseline.txt 第 1 行。086b3725 的 77 个注册与 39 个文件是旧覆盖边界，八项修复另有规则身份。4.8.0 [Phase 6.4](../../phase-six-four/README.md) 第 3–5 行增加四人和四光锥，正式两波胜利属模拟器验收，不能外推全星魂实测。
- H-006、H-008 参见 [忆灵旧验收](../../memosprite-mechanics/README.md) 第 3–7 行。4.7.0 wave-one-6 误差与 wave-one-7 的四个实机累计值和无击杀后能量复现分列。庭院末次刷新仍为 Unknown。只补录最后一次刷新前后状态及倒计时即可，勿重跑已确认路线。
