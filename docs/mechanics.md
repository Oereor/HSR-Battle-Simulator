# 战斗机制与研究索引

当前工程契约以锁定数据、维护者裁定和可重复的机制回归为依据。文档列出的机制分别标注已确认、待验证、历史上已被纠正、或当前不支持。实机记录保留当时的数据和规则版本。遇到结论冲突时先核对[维护者裁定](roadmap/general-solver-transition/decisions.md)，再查看对应配置与回归。

技能目标、回能来源、可撤销暂离、关联行动、护盾叠加和击破恢复的通用扩展及合成回归见 [Phase 6.4 引擎契约](investigations/phase-six-four/README.md#引擎契约)。

## 已确认的规则

| 机制 | 当前规则与证据入口 |
| --- | --- |
| 拉条批次与精确平局 | 使用未舍入的 AV，保留由独立拉条批次或显式关联形成的顺序。按适用规则仍相等时，保留原有相对顺序。直接为召唤物设置初始行动值和生成后另行拉条属于独立操作。[行动顺序规格](design/action-order.md) · [AS-005 与 AS-006](investigations/action-scheduling-audit/semantics.md) |
| 迷迷充满与自然行动 | 充能到顶将下一自然行动直接置零。若在自己的回合内充满，已锁定的下一槽也可置零，当前行动和合法插入动作按原边界结算。置零适用于已经延后到超过一个完整行动间隔的槽位。[记忆开拓者与迷迷](investigations/phase-six-one-remembrance-trailblazer.md) |
| 队列与插入行动 | 预约或头像入列表示输入或请求已受理。执行边界、资格和启动分别判断。只在当前可执行请求中比较优先级，保护同一逻辑攻击尚未结算的区间。[调度语义](investigations/action-scheduling-audit/semantics.md#dimensions) · [Q5](roadmap/general-solver-transition/decisions.md) |
| 首领阶段与清理 | 耗尽阶段 HP 会进入 Limbo。按机制在有效结算边界完成关联召唤物的强制离场，然后执行阶段恢复。阶段恢复在符合启动资格的独立插入行动中优先。恢复后重查其他待执行请求的目标和资格。[Q4](roadmap/general-solver-transition/decisions.md) · [AS-007](investigations/action-scheduling-audit/decisions.md#as-007-lifecycle) |
| 敌方数值与关系 | 以 HSR-Database 已验证的继承规则和锁定版本派生出现实例。召唤技能的附加倍率独立应用，HP 所有权、行动跟随及离场关系分别绑定。[敌方与关卡设计](roadmap/general-solver-transition/design/enemy-stage-composition.md) · [敌方审计](roadmap/general-solver-transition/audits/enemy-support.tsv) |
| 单节点结果 | 普通 MoC 与 Tierce 都在当前节点全波敌人消灭且义务结算后获胜。清完前的队伍全员阵亡判为败北。轮次和 AV 为统计。预算与研究停止保留各自的原因。[关卡架构](architecture.md#节点结果) · [当前裁定](roadmap/general-solver-transition/decisions.md) |
| 异相仲裁倒计时 | 首轮 300 AV，后续每轮 100 AV。切波保留轮次、剩余 AV 和既有单位行动进度。骑士和王棋在 900 AV、绝境王棋在 500 AV 失败，同刻的普通行动优先。 [异相仲裁原生调查](investigations/phase-six-three-arbitration.md#倒计时和关卡效果) |
| 轮次最终伤害增益 | 骑士和王棋进入 3T 后每轮增加一层，每层增加 50% 最终伤害，真伤除外。新创建的我方单位同步继承，切波保留。绝境王棋无此效果。 |
| 伤害和属性 | 伤害乘区、属性贡献、韧性、Modifier 与欢愉分别按对应设计规格维护。[伤害](design/damage-calculation.md) · [属性](design/in-combat-stat.md) · [韧性](design/break-mechanism.md) · [Modifier](design/modifier-system.md) · [欢愉](design/elation-mechanism.md) |
| 击破与额外回合 | 真实韧性、虚韧性、HP 耗尽与最终击杀各有结算事实。加强流萤 E2 用真实额外回合请求，击杀、阶段耗尽和两类击破共享该自然回合的触发资格。忘归人虚韧性破裂触发流萤 E2、灵砂 E1 和忘归人 E2。[维护者裁定](roadmap/general-solver-transition/phase-six-two-progress.md#维护者裁定) |
| 共享复苏和抵御 | 同批致命命中依次消耗同一复苏额度。真珠抵御按当次可用预算封顶，扣除实际抵御值，再按余下伤害写入目标 HP。 |

## 待验证与未支持

| 项目 | 状态与证据缺口 |
| --- | --- |
| 异叠影的同类装备效果 | Q2 待实测。在争议效果上分开交换站位与施加先后，核对实际生效值。引擎已对触发未支持互斥的情况报告诊断。[Q2 验证方案](roadmap/general-solver-transition/maintainer-questions.md) |
| 缇宝的插入请求与头像显示 | OBS-AS-002 待实机区分请求创建与画面刷新。缇宝当前没有 Profile，现有观察不能确定全局行动优先级。[调度审计待验证项](investigations/action-scheduling-audit/unresolved-questions.md) |
| 长夜月的零行动量与动态字段 | AS-005 后续问题保留。字段 `1271309316` 仍未解码，现有证据只支持分别记录零值初始化与遐蝶的生成后拉条。[AS-005 待验证项](investigations/action-scheduling-audit/unresolved-questions.md#as-005-historical-follow-up-gaps) |
| 亚婆离后续阶段、部分角色和装备效果 | 30126122 仅支持研究路径。角色形态、星魂、装备动态效果的支持状态以目录诊断和支持表为准。[场景矩阵](roadmap/general-solver-transition/audits/scenario-matrix.tsv) · [角色与装备范围](roadmap/general-solver-transition/phase-one.md#支持边界) |

## 历史结论与查阅

- 场景 D 的旧严格见证曾按征服单位先出现推断目标合法。复核后确认浮元先于天谴之矛束缚，本地继续保留原始帧、伤害读数和见证路径。现在使用已确认的关联行动顺序以及当前两波功能回归。[AS-006 修正与实机证据](investigations/action-scheduling-audit/decisions.md#as-006-evidence-closure)
- 旧规则中待恢复阶段的首领及其关联单位可能混用死亡语义。AS-007 保留实机争议与反例，当前规则采用阶段耗尽、回调离场和恢复各自的结算边界。[AS-007 调查](investigations/action-scheduling-audit/report.md) · [旧引擎归档](archive/README.md)
- 复杂场地、忆灵、装备互斥及历史场景的研究范围和取代关系，见[历史发现复核表](roadmap/general-solver-transition/audits/historical-findings.md)。旧 Replay 或观测需要与记录中的配置、规则和种子配套使用。
