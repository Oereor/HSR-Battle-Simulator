# 审计进度与复核记录

2026-12-13，基线 f7c1246。主审负责基线、架构、原答与机制范围、反事实组队、综合裁决。三名独立审查者负责养成装备、生命周期、验证与测试。B 长预算分支在基线启动，领域调查启动时仍在运行，结果已在汇总前核实。

|阶段|实际产出与复核|
|---|---|
|0|[基线](baseline.md)。读取附件指定目录与设计资料，按裁定、延期和实际代码路径检索，细读重点证据段落。未逐行人工复核全部研究资料。锁定提交、配置、片源、候选及原始会话|
|1|[依赖](dependency-audit.md)及图生成器。按值边和隐式协议分别核查|
|2|[裁定](maintainer-decisions-audit.md)及[矩阵](mechanism-scope-matrix.tsv)。以历史用户回答为源，保留后来补充和适用条件|
|3–4|[范围](mechanism-scope-audit.md)及[装配](progression-and-equipment-audit.md)。五专项均有复现。其他装备按注册表与代表案例抽检|
|5|[运行时](runtime-contract-audit.md)。生命、资源、代次、跨波、失败批次与外部修改|
|6|[回放](scenario-and-replay-audit.md)。两片哈希、312 项比较口径、B 全程与互斥分支|
|7–8|[诊断](counterfactual-test-matrix.md)及[检错能力](verification-robustness-audit.md)。未做可选的源码故障注入|
|9|[发现](findings.tsv)、[路线](remediation-plan.md)和[待裁定](unresolved-questions.md)。停止在诊断和报告|

## 第二轮独立复核

- 装备审查者生成可信输入并复现 EQUIP-001 至 003。验证审查者独立复跑并核对 Equip33、AvatarServantSkillConfig 和技能描述。主审再次运行并对照 9eedc79。保留多段攻击与特定效果条件。
- 主审复现 SCOPE-001。生命周期审查者独立检查 Avatar_Cerydra_00_Ability 的触发与上限回调，未发现复制要求。确认配置冲突。
- 生命周期审查者发现 RUNTIME-003，验证审查者和主审复跑真实技能与人工攻击两组。分类为高影响运行错误，未证明原录像必达。
- VERIFY-001 由生命周期审查者另跑双路径，确认顺序依赖。RUNTIME-002 由验证审查者复跑。综合归类为时钟契约风险，保留真实特殊时钟未决。
- 两轮 CI 和 CLI 均通过，最终 lint 在最后一次诊断改动后通过。两轮原 --check 同样仅报告不一致，差异定位见 BUILD-001。两轮 A 默认与 40、B 256 与严格结果均同基线，两个种子导出各自重放相同，原 B 候选哈希未变。

## 提交索引

|SHA|内容|
|---|---|
|b5c016b53865d650b7bf687212ce63af8de8e0e4|基线与配装路径差异|
|1a7ef9651533803decc1039e62ca011496f30c1b|装备养成与重算|
|95c3feff60504ca40aae6064e599cf45b8474587|生命周期及致死实验|
|bfe99131e4a4a894eccb1cf8aba521c935875b29|比较器、回放及测试|
|6b54e696cc3786e108d2612f234aac5dad618f8a|拆队、场地、依赖图和诊断矩阵|
|2d64d839a52a4570f1c3bb9f31f100f14b290a93|原答、依赖、范围及机器可读清单|

本页与综合报告、问题表及路线同一提交。完整清单含本页所在提交可用 `git log --reverse --format="%H %s" f7c1246..HEAD` 复核。
