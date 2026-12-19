# 交接

**停止点为 Phase 0 审阅。** 当前代码基线为 15fc7e0，提交记录用 git log --oneline 15fc7e0..HEAD 查看。该范围的本轮交付仅有 docs/roadmap/general-solver-transition。未推送，未开始 Phase 1。

1. 先看 [基线](baseline.md)、[验证结果](validation-log.md) 和 [发现](audits/findings.tsv)。默认测试有超时，诊断复跑通过不能替代默认结果。若 HEAD 已有新的生产改动，先对受影响结论及代码行重新定位。
2. 审阅 [决策](decisions.md) 与 [待裁定项](maintainer-questions.md)。优先明确单节点目标边界。Q2–5 按受影响组合阻断，不要求全部裁定才能开始无关的养成工作。
3. 维护者授权后按 [任务 1.1](PLANS.md) 建立支持诊断、版本和输入契约。先用 151129、8006 和特殊 TID 形成最短回归。不要把改写的升格参数、脱离技能增级条件的降阶数据或场景外未实现效果交给正式求解。
4. 继续保留六个验收预设、原始录像索引、历史观测和各自 Replay 身份。历史修复参见[复核表](audits/historical-findings.md)。不以当前 synthetic victory 替代整层实机验证。

每次接续更新 progress、decisions、对应支持度和 validation-log，标明新的 revision 与适用规则。
