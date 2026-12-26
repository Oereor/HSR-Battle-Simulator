# 迁移交接

## Phase 6.3 · 当前接手入口

异相仲裁支持骑士（一）`30512011`、王棋 `30512021` 与绝境王棋 `30512022`，规则标识为 `arbitration-node-2/stable-av-1/portable-1`。王棋类关卡要求在配置中选定一个 `quadrant`。数据复核使用 `pnpm generate:arbitration --check`，日常离线检查使用 `pnpm data:check`。既有混沌回忆独立使用其锁定数据和规则。 [交付、数据来源和回归证据](../../investigations/phase-six-three-arbitration.md)

## Phase 6.2 · 混沌回忆与角色

当前规则为 `endgame-node-8/stable-av-1/portable-1`，Portable Replay 维持 Schema 4。按[本阶段进度](phase-six-two-progress.md)核对正式角色支持范围、维护者裁定和阵容复验。

## Phase 6.1 · 历史基线

Phase 6.1 严格回放使用 `endgame-node-7/stable-av-1/portable-1` 对应的 `4dc6bdec` 构建。角色、叠影和正式胜利证据见[交付记录](phase-six-one.md)。

## Phase 5.2 · 历史基线

阶段末战斗规则为 `endgame-node-6`。黄泉队伍真实配置求解、战甲修复及实机交付入口见 [Phase 5.2 补充验收](acheron-team-optimization.md)。`endgame-node-5` 的死龙可用性补正、原轴重投和历史记录见 [Phase 5.2 审计和交付](phase-five-two.md)。

Phase 5.1 的实机 0T 验收继续对应 `9986eb7` 和 `endgame-node-3`。2026-12-20 维护者已在游戏内复现独立搜索流程并取得 0T。历史结果可用匹配构建严格重放。[Phase 5.1 实验及精选产物](phase-five-one.md)

## Phase 6 扩充入口

按批选择现有目录缺口，从实际角色定义、装备工厂和敌方注册追踪到生成数据和锁定配置。每批先证实能力、跨实体归属、AI 和结算边界，再通过同一 Runtime 验证自由组合、Replay 与支持诊断。长夜的其余同分排列与混乱状态、异叠影组合 Q2、亚婆离第二阶段和各覆盖矩阵的待证条目可作为后续研究入口。[扩充阶段计划](PLANS.md#phase-6--按批扩充)

## Phase 5

当前求解器从通用配置搜索正式玩家选择，由新 Runtime 独立复验后导出 Schema 4 与实机操作轴。高预算任务走 CLI，浏览器 Worker 用于交互搜索。规范配装、报告、Replay 和恢复前缀保存在本地。初次实验的 1T 路线位于 `dist/phase5-benchmark-fixed/rollout`，历史候选位于 `hybrid` 与 `resumed`，对应检查点仅供匹配规则身份的构建恢复。Phase 5.1 的 0T 及实机验收已完成。[实施计划](phase-five-plan.md) · [初始实验](phase-five-experiments.md) · [最终验收](phase-five-one.md) · [命令用法](../../development.md)

## Phase 4

维护者已通过配置界面、战场及最终使用与视觉验收，Phase 4 已完成。4R.4 的正式 UI 通关、导出重播及最初基线的验收问题均有记录。[最终验收](phase-four-remediation.md#4r4-正式用户流程) · [修复过程](phase-four-remediation.md)

通用配置、Schema 4 Portable Replay、观察游标、攻击目标及节点伤害展示已实现。维护入口见 [Phase 4 交付](phase-four.md)，验证及性能见 [validation-log](validation-log.md#phase-4-本地验收)。基线为 `a5fe23f`，用 `git log --oneline a5fe23f..HEAD` 查看本地原子提交。未 push，未进入 Phase 5。

维护者复核时重点关注第三方声明 `skipLibCheck` 兼容处理、未知攻击语义的展示降级、长 Replay 的单 tick 及最终同步投影成本和保留的大包体提示。Q2 原有异叠影实测待决项继续有效。角色库只在当前浏览器持久保存规范数据，Replay 只内嵌参战配置。

Phase 4 的 `assemble` 规范配置与身份、合法有序输入、节点结果和严格 Replay 重建构成 Phase 5 基础。展示检查点留给观察游标。

## Phase 3 历史交接

统一单节点目标、全仓审计、通用组装与历史适配器分离、工具及文档整合已完成。验收结果、保留的兼容债和 Phase 4 接续边界见 [Phase 3 交付](phase-three.md)。维护者审阅后再进入 Phase 4。

## Phase 2 历史交接

已建立四个节点的 Stage Catalog、敌方注册与绑定和六个预设的通用组装入口。普通 MoC 胜负按维护者裁定闭合。阶段交付、研究范围及 Phase 3 的接续边界见 [Phase 2 交付](phase-two.md)。

## Phase 1 历史交接

**停止在维护者审阅点，未启动 Phase 2，未 push。** 基线 425acc5。运行 git log --oneline 425acc5..HEAD 查看本地提交。[入口与支持范围](phase-one.md) · [验证记录](validation-log.md) · [行迹审查](audits/profile-gates.md) · [待实测项](maintainer-questions.md)。

## 已交付

- 7bd03c4、eaf8c82 记录裁定和调度修正。保留旧 Replay 文件，新规则增加 stable-av-1 身份。a7ad76f、f080c4d、a7fb0ea 迁移当前规则下的功能输入，不要求逐节点重现旧路线。
- cb3be41、83e1bab、c58fc20、4c9676d、7ca3c26 完成规范输入、静态表、Enka、技能和装备。9f0a36f、bba0866 接入独立装配及行为门控。全程使用本地数据，无新增角色、敌方或远程调用。
- 18 个定义均通过初始等级和 76 级 E0 裸装首窗。四份本地样本 22 条均可导入，13 条可解析，10 条通过单人装配。缺失项以实际激活行为为准。旧版快照命名可独立变化，派生参数不得改写。
- 默认 Vitest 752/752，最终浏览器 10/11，F 读取长回放超时。详见验证记录，仍需分段测量。不同机器上的超时不可相互覆盖。保留全部历史实机证据及版本边界。

## 审阅后续接条件

1. 需另获维护者授权才开始 Phase 2。按 Q1 为四组关卡逐节点定义完整波次、阶段、胜负条件、失败时限及轮次和 AV 统计。研究停止点不得签发胜利。
2. 按 Q3 读取 DB 已验证的代码与研究，核查 22 个敌方条目及召唤的 occurrence 上下文，分开继承倍率和技能额外倍率，保护已确认的 HP 所有权与关联行动。
3. Stage 接口接收独立的玩家组合结果。通过队伍参演能力和场地输入绑定同一个中立阿哈，环境修正不得硬编码在角色工厂。保留旧资源键兼容。验证同关换队、同队换关及开场技能目标。
4. 维持 Q4 阶段恢复优先和 Q5 真平局稳定顺序。实际异叠影冲突 Q2 仅限对应效果。角色机制扩充、实时 API、UI 会话、Replay 4、自动求解均未在本阶段引入。
