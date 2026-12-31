# FH 复审 · 配置观察与自研契约

H 复核 [F](../domains/F-battle-operations.md)、[H](../domains/H-engine-audit.md) 及 A–E 衔接。上游证据按 [F 索引](../evidence/F.tsv) 等表的同号行定位，SHA 沿用 [来源](../SOURCES.md)。以下行号以模拟器根目录为基准，B 指 src/battle，T 指 tests/unit。复核只认定实现和测试的范围；上游时序仍沿用各域等级。

## 操作逐项复核

|交叉项|核对坐标与争议|处理|
|---|---|---|
|F-001 × H-003 × C-004|B/runtime.ts:1442–1447 有逐目标 beforeHit 且可按攻击去重，1626–1627 单列 afterAttack。B/state.ts:944–950 强制削韧发布 toughnessChanged。T/break-recovery-delay.test.ts:56,89 区分两类恢复|保留三种观察位置。不能把额外削韧直接计为又一次命中，也不能假定每目标必执行同一个回调。|
|F-002 × H-003|B/state.ts:743–755 治疗独立发布 healed、请求值和溢出；T/evernight-profile.test.ts:146–152 实查攻击结束和献祭之间的治疗。T/battle-runtime.test.ts:151 是共享生命濒死边界|补充前一项直接证据。直接设置生命是否触发治疗仍 Unknown。|
|F-003 × H-006/007|B/profiles/allies/acheron.ts:60–83 才是移除时累计、选择和重挂；182–196 是扣层过程。tests/acheron.test.ts:87–97 明确验证击杀转移后持有人改变及五层。B/state.ts:714–740、T/energy.test.ts:86,184 分别支持场地、实体和能量路由|将转移与扣层分列并反馈 F。保留转移策略为 Profile-specific；未从 ModifySP 的名称推断战技点。|
|F-004 × H-001/004 × A-005|B/state.ts:958–961 检查复合成员独立请求，B/runtime.ts:1803,1851–1872 分离取消与启动资格；T/battle-scheduler.test.ts:207,257,273|现有清理测试不能证明两个宿主的 OnInsertAbort 都触发。保留取消后再选、重试与实际启动的单独观测。|
|F-005 × H-001|B/eligibility.ts:16–32 过滤暂离、行动资格及资源，T/battle-runtime.test.ts:222,248 验证重新提交|技能资格可复用，映射后原预约是否保留待验证。UseSkill 缺少参数不能推断无需目标。|
|F-006 × H-008|B/state.ts:954–957 创建并通知，371–377 处理召唤者死亡；T/battle-runtime.test.ts:188、T/energy.test.ts:184 区分清理及代际|维持已有能力限定，仅按站位复用实体身份会丢失代际。|
|F-007 × H-009 × D-006|B/profiles/allies/acheron.ts:44–58,79–83 唯一候选直接放置；B/runtime.ts:778–812 仅在进入 random 后才有单选记录；T/acheron-equipment.test.ts:133,145、T/harmony-trailblazer.test.ts:51|“单候选记录”限定为进入随机接口的路径，不能外推所有选择器。抽值写状态与候选洗牌仍分开。|

## 其他领域交叉边界

- B-002、B-005 与 H-005 相符。B/state.ts:855–875 的组替换及护盾剩余量合并，不能用于推导所有施加者维度、层数时钟或当前命中的修改寿命。
- C-002 与 H-002 相符。B/runtime.ts:818–894 先收候选，后执行时重查资格与状态。普通事件和 OnListen 都可用 ParamEntity，拒绝将参数存在性解释为广播标志。
- A-006、E-005/006 与 H-007/010/011 互补。黄泉查表和模板结构可解释何处写计数；重名模板及不透明表达式不支持唯一全局绑定。B/state.ts:541–552 的事务草稿无法验证模板局部变量继承；E 的分支实验应以 tests/unit/solver-driver.test.ts:97–99 的相同前缀双重建为对照，不假定可复制任意执行帧。

结论为现有八类引擎能力无需因这些静态结果改判。风险优先顺序为资格与收尾边界、来源与作用域、随机消费。测试只证明模拟器当前契约。

## H-004 补充实测与修订

维护者本轮实测（经主 Agent 转述）确认，昔涟终结技后、德谬歌额外回合前，缇宝头像已经在待执行区；德谬歌行动结束才执行追击。该样本的可见顺序为 Confirmed，更新旧 OBS-AS-002 对可见时间的保留意见。F-004 与 H-001 应继续分别记录队列可见、具备开始资格和实际执行。单一画面既不证明内部注册的精确时点，也不证明所有额外回合一律高于追击。若需验证通用优先级，先控制两项请求在同一边界均已具备资格，再比较先后；不可仅因头像早出现而调整调度。
