# 敌方 AI 运行语义

本次独立实现只解释项目已接入行为。两版静态资料的抽样方法、22 个 AI 文件、决策组与回调位置见 [证据索引](AI-EVIDENCE.md)。各实体的配置事实、旧实现与推导分开记录。实际生效的改动见 [行为差分](BEHAVIOR-DIFFS.md)。

## 选择和提交

1. 自然或额外行动进入 BattleRuntime.selection。先查行动者、对手及请求资格，再排除仅插入技能和不合法的技能。合法性包括控制、击破、能量、技能条件及需要目标时的非空候选。指定技能的插入请求沿用既有准备和执行校验。
2. enemyCandidates 只读同一战斗视图，按技能声明顺序求值。无 ai 的普通技能默认参加优先级 0。ai.when 不成立就排除，剩余最高优先级的所有项保持声明顺序。例子见 enemies.json 的铁鹰，风行可用时优先级 1，否则回普通攻击。没有从上游 SuccessScore 猜测概率。
3. ai.required 表示固定序列的硬约束，绑定时和已有 legal 取交集，准备和重验也适用。其余 ai.when 只影响推荐。自然回合启用 enemySteering 时可展示合法集合并以 aiOptions 标识推荐，autoSelectSkill 仍仅在单选时自动执行。没有合法技能的插入请求取消，自然行动无技能时按现有流程结束。不会自动制造一次普攻。
4. 目标由技能 targets、targetSelection、请求 targetPolicy 及执行中的 choose、randomTarget 决定。仇恨和嘲讽使用 aggroTargets，双精英按标记锁定、失效再选，金人优先未禁锢者，胚芽优先标记者。随机选取与 chance 使用原运行时的种子、决策分布和 Replay。玩家救援和轮盘继续使用玩家输入。不能把未指定目标的群攻与候选为空的单攻混为一谈。
5. ai.transition.next 读取本次计划开始时的状态，生成一条对实际行动者的 counter 赋值，置于技能效果之前。构造计划不直接改变视图。后续步骤若需要新值，使用 compute 在提交后重读。中断导致重新查询不会提前写标志或多抽一次随机数。依赖击破、伤害、阶段等事件的转移由对应监听声明。

## 序列、作用域和生命周期

- 固定循环使用带条件的技能模板与 transition。例如黑萨姆按序列位置区分首段 Skill01Pre 与常态 Skill01。帕姆王按阶段、AIFlag 和 OneMore 返回技能及后继。狂徒的横扫方向回退不改变进入分支时确定的后继。
- OneMore 在双动首动表示仍可追加。通用模板 repeatEnemyAction 或 queueSecond 在技能结束时登记当前自然回合编号，并通过 extraAction 请求二动。二动不推进自然回合，不重复入队。弱点击破、控制、充能、行动者离场及原请求失效均沿用相应声明和调度器校验。关卡事件、行动跟随和阶段恢复有各自的时钟。
- AIFlag、额外行动时钟、蓄力和标记保存在实例 counters 或 Modifier，禁止存入编译模块。召唤模板按关联来源和代次实例化。波次使用命名空间，关联关系由目录和 occurrence 绑定，跨波不继承前一波实例的决策状态。
- 多阶段共享生命主从和行动跟随分别绑定。天谴之矛的准备标志与破甲时移除的增伤分开管理。亚婆离保持原来只模拟第一阶段到第二阶段入场的边界，二阶段概率分支仅记录证据。

## 验证入口

通用契约见 dsl-enemy，实际顺序和中断见 enemy-ai-sequences、pam-labor、arbitration、hearse、fallen-profile、enemy-profiles。注册和命名空间见 enemy-dsl-catalog、enemy-registry。固定六场对照见 [验收](VALIDATION.md)。
