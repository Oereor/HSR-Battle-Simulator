# G 行动选择、实体与关卡

下列结构为 Confirmed，坐标见 [G 证据](../evidence/G.tsv)，版本见 [基线](../SOURCES.md)。引擎文件相对 src/battle，测试相对 tests/unit。按扫描清单 config 组取 ConfigAI，独立统计根对象是否有各键，计数可重叠。

## G-001 决策目录的边界

817 个 AI 文件中 DecisionList 536、GroupsMap 277、SkillMap 214、RootState 57。帕姆的决策含跟随玩家、等待对话。仅凭 DecisionList 纳入战斗决策会产生误报（Contradicted）。按行为宿主与调用边界过滤。对照 solver.ts:177–195 只处理当前可决策动作、solver-driver.test.ts:43。验证时分开记录探索与战斗输入。

## G-002 自动选技

自动战斗文件将 ComplexSkillAIAxis 与 UseSkillByComplexSkillAI 放在同一决策；黄泉 Skill01 分列预检和技能组。High confidence，评分与实际执行可分别建模。组名不能证明全局解析顺序，权重也不能直接当选中概率。solver.ts:177–195 的搜索排序有自己的策略，solver-driver.test.ts:89 约束状态隔离。保持技能合法且固定敌方，只改变战技点，对照自动选择、手动可选项和最终结算。

## G-003 敌方选择

可可利亚 VS 样本同名 Decision1-1 重复，首项检查阶段和 DecisionFlag，任务序列定义值并引用 Skill01；另一项在相同显式权重下引用 Skill05。High confidence，条件、决策状态、动作引用应拆开。该 VS 变体无法证明常规关卡轮转，等权冲突处理 Unknown。enemy-registry.ts:71–92 处理遭遇绑定，solver-driver.test.ts:43,57 对确定输入及多选未支持路径分测。先确认实例实际绑定，再固定阶段比较连续回合与转阶段后首技。

## G-004 忆灵

阿格莱雅忆灵 11402 的表行分列 Config 与 AIPath，Skill01 的 EntryAbility 指向名称含 Skill11 的行为，该行为首项又触发 Ability。同步例外列出六个速度相关键。High confidence，不能用技能编号推导入口或假定所有属性同步。同步触发点 Unknown。state.ts:310–377 的离场传播和 evernight-profile.test.ts:44,54,60 的忆灵选敌仅覆盖部分生命周期及策略。分别在创建前后加速召唤者，记录忆灵面板与行动条，再检查重召后的恢复。

## G-005 召唤物

SummonUnitData 77 行中 68 行 DestroyOnEnterBattle 为真。姬子样本还标注 TeamField，路径指向 Field，三月七样本未写此开关。将所有此表对象计为战斗单位与入战销毁字段冲突（Contradicted），缺省值 Unknown。state.ts:310–377、node-objective.test.ts:150 区分实体退出与全队失败。核对入战前场域、入战后单位栏和遗留效果，避免将效果延续等同实体存续。

## G-006 战斗事件

BattleEventID 1 设中立阵营、速度与四项能力，最后一项同名行为 OnAdd 给 Caster 加状态。全局同名状态 OnPhase1 有回合累计和剩余轮次判断。High confidence，事件可承载规则与计数，不能由 Speed 推定自然行动或结算先后。node-objective.ts:3–22 与 node-objective.test.ts:82,113 独立表达超时和临界胜利。比较最后期限同刻击杀与推迟一动作两组，记录轮次和胜负。

## G-007 关卡规则

StageID 301001 引用 StageAbility_301001，匹配行为 OnAdd 添加监听状态，OnListenCharacterCreate 经 TeamDark 判断向 ParamEntity 加子状态。High confidence，规则可在新实体出现时分发；初始敌人是否已创建、换波是否补发 Unknown。enemy-registry.ts:71–92 和 node-objective.test.ts:42 分别约束装配及波末再生成，不能证明此关卡支持度。比对初始、召唤与换波敌人的首次状态，挑战事件 G-006 单独取样，不主张二者属于同一场。
