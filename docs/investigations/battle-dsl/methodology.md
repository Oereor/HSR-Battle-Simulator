# 研究约定

主 Agent 维护根目录及 statistics。各作者独占 domains/字母-主题.md、evidence/字母.tsv、progress/字母.md。每完成一类、推断、反证、问题、暂停及交接时立即保存，记录已覆盖范围、阻塞与下一步。复审只写 reviews/双方字母.md。主 Agent 处理整合，禁止修改生产代码、上游、代理、依赖、提交或推送。

默认沿用 SOURCES.md 的 SHA。用 A-001 等稳定编号。TSV 表头为 id、path、pointer、observation（制表符分隔，path 相对上游，pointer 为 RFC 6901，重复编号可多行）。正文按编号列结构事实、候选解释、支持和反证、引擎及测试坐标、问题和最小实验。结构可复核为 Confirmed，运行语义独立评定 Confirmed（可靠交叉或实测）、High confidence（多处相符）、Hypothesis（推测）、Unknown（不足）、Contradicted（冲突）。静态关系不能确定调度顺序。冲突保留实测及版本，待主 Agent 汇总。

统一查询接口为 node scripts/research/battle-dsl/query.mjs 加 --type、--event、--reference、--field 之一及名称。只读摘要和局部证据。
## 复现实验

从模拟器根运行，Node v24.21.0 和 Git，无新增依赖。

```sh
node scripts/research/battle-dsl/scan.mjs
node scripts/research/battle-dsl/derive.mjs
node scripts/research/battle-dsl/query.mjs --type PredicateTaskList
node scripts/research/battle-dsl/query.mjs --event OnListenAfterSkillUse
node scripts/research/battle-dsl/query.mjs --reference Acheron_AddFlower_Skill
node scripts/research/battle-dsl/query.mjs --field ContextScope
node scripts/research/battle-dsl/query.mjs --hook OnInsertAbort
node --test scripts/research/battle-dsl/tests/core.test.mjs
node scripts/research/battle-dsl/derive.mjs --check
node scripts/research/battle-dsl/validate.mjs --docs --repeat
```

scan 用 ls-tree 和 cat-file --batch 依 Git 树顺序读取固定提交，不受工作区换行转换影响。完整清单含 path、oid、category、group 和 status。清单及扫描脚本内容共同确定缓存身份，任一变化重建全索引。同一身份复用本地完成记录。索引残缺时用 --force。complete.json 中的运行时刻与统计哈希分开。derive 单独核对同名候选、角色技能组、AI、召唤表及技能池。validate 默认回读目录代表指针，--docs 追加证据和相对链接，--repeat 在内存重算并比对全部索引。

query 最后可选 config（默认）、excel 或 layout。--parent 用竖线连接最近带类型祖先和子类型全名，--pair 用竖线按升序连接两个全名，参数需加引号。各类型 n 为实例数，files 按文件去重，categories 按实例计；fields 内 n 除以类型 n 为字段覆盖率。kinds 区分 null、数组、对象及标量。items 统计数组直接元素。values 仅记录不超过 32 个不同值、长度 1 至 80 的 ASCII 单词字符及点、冒号、连字符组成的候选字符串。缺失不证明无枚举。整数范围只计安全整数。数字键、已识别的具名定义映射项与 Floats 条目不计通用字段；仍递归其值。

共现分组以具名 AbilityList、SkillList、GlobalTemplates、TaskListTemplate 项、具名状态或别名映射值、_CallbackList 项为边界。嵌套组重新开始，组内类型去重，未落入分组的节点仅参与普通统计和祖先统计。引用只解析 lib/core.mjs 列出的字段、字符串和 Value 包装。每条显式引用保留指针，候选匹配不作作用域绑定。缓存为统计与定位，禁止分发上游配置。
