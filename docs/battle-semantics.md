# 战斗语义

当前运行时的详细合同见 [Hardening 战斗语义](hardening/semantic-contracts.md)。该文档描述提交、独立作用域、计时、护盾、伤害和资源规则。

- 技能管理资格、选中目标和费用。能力管理参数和任务生命周期。攻击与命中由显式任务创建，非攻击效果有各自的事件。
- 伤害和状态命中采用可替换或可配置的模拟器模型。数值与事件可通过人工配置测试。
- 动态变量分为 Ability Execution、Template、Callback、Modifier 和 Parameter。Callback 可读取原事件及关联 Modifier，局部变量与发布者隔离。
- Modifier 由来源和所有权决定叠加及销毁。独立护盾贡献和限制旗标随其状态共同清理。
- 资源身份按实际存储定义。费用、容量调整和混合交换由账本完整校验后提交。

原始配置与实测证据的边界见 [研究证据登记](RUNTIME_SEMANTICS.md) 和 [未知语义](hardening/unsupported-semantics.md)。
