# Phase 7.3 记忆队完整实体迁移

目标是用独立可校验的规则定义角色、关联实体与装备，并验证已经支持的操作、养成及跨波行为。模拟器起点为 `9225f45589343f23e43c2d2a98887ef7ffeeb97a`。验收沿用 TurnBasedGameData 4.7.0 `957e082a26122ad5a9f41d7b7746a363c7fcef25`，未重生成快照。

- [覆盖矩阵](MIGRATION-MATRIX.md) 和分组证据 [遐蝶](A.md)、[长夜月](B.md)、[风堇](C.md)、[昔涟](D.md)、[装备](E.md)
- [正式规格](SPEC.md)、[通用能力](ENGINE-GAPS.md)、[决策](DECISIONS.md)
- [行为差异](BEHAVIOR-DIFFS.md)、[验收](VALIDATION.md)、[不确定项](OPEN-QUESTIONS.md)
- [进度](PROGRESS.md)、[继续工作](HANDOFF.md)、[开发指南](../../../profile-development.md)

角色、装备与跨角色协作的正式声明在 [profiles/rules](../../../../src/battle/profiles/rules)。角色模块的 `character` 入口声明注册信息，`opening` 根据玩家的开场选择提供分阶段动作。装备单独挂到持有者，只有静态属性的件数档由属性解析处理。
