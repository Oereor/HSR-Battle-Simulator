# 长夜月与「生贽的饱食」忆质差异

## 结论状态

高优先级实现疑点已定位，尚未修改代码。录像中，长夜月在【暴食祭】后有 8 点忆质，【生贽的饱食】期间按每次 4 点连续增加，最终为 28。用户确认技能施放使长夜月生命降低，并观察到五次忆质增长。

附带的战斗回放停在风堇选择技能前。用当前模拟器重放时，【生贽的饱食】只产生一次长夜月 `hpChanged`，类型为 `recoveryLimit`，忆质从 8 增至 12。与录像相比，少四次触发，即少 16 点。

## 上游配置证据

- `TurnBasedGameData/Config/ConfigAbility/Monster/Monster_W5_Eater_00_Ability.json` 的 `Monster_W5_Eater_00_Skill02_Phase02` 先施加 `MMonster_W5_Eater_00_Skill02_Ate`，随后在技能动画多个时间点重复添加 `MMonster_W5_Eater_00_Skill02_Ate_Sub`。命中效果前有五次分段添加，之后还有一次带 `LayerAddWhenStack` 的额外添加。
- 同文件中，`Ate_Sub` 的 `OnStack` 回调更新层数，并添加 `MMonster_W5_Eater_00_Skill02_BlackBlood`。`BlackBlood` 的 `OnStack` 回调通过 `StackProperty` 改变 `DirtyHPRatio`。
- `TurnBasedGameData/Config/ConfigCharacter/Monster/Monster_W5_Eater_00_Config.json` 将相关动态值连接到 Skill02 参数。技能数据中的分段上限为 6，生命比例参数为 0.5。
- 这条技能链没有普通攻击伤害段，但多次状态叠加可改变可回复生命上限。若每次变化都令当前生命高于新的上限，便会产生一次生命降低事件。长夜月天赋监听生命降低，因此这些事件可以分别增加忆质。

## 当前实现差异

`src/battle/profiles/acheron-wave.ts` 的 `eater` 实现将 `Ate` 表示为单个带 `hpRecoveryBlockedRatio` 的 modifier。一次施加直接折算为最终上限变化，没有复现 `Ate_Sub` 的动画时序与逐层 `DirtyHPRatio` 更新。

`src/battle/profiles/allies/evernight.ts` 会对长夜月或其忆灵的负向生命变化调用 `gain`。当前长夜月星魂配置下，每次增加 4 点。`oncePerAttack` 去重仅在事件带有 `context.attack` 时生效，因而不是无攻击技能多次生命变化都被合并的直接原因。

## 后续验证与实现提示

1. 建立针对 `502302002` 的测试，验证状态动画期间连续的恢复上限变化能产生预期的 `hpChanged` 次数与忆质增量。
2. 将上游的层数、逐阶段 DirtyHPRatio 变化和命中后的额外叠加纳入实现。录像观察到五次忆质增长。上游配置另有一次命中后的叠加，需确认它是否会产生额外的实际生命降低，不能只根据 `AddModifier` 次数推定。
3. 验证长夜月当前生命低于阶段性可回复上限时，不应虚构生命降低或忆质增长。
4. 保持「暴食祭」按单次攻击、单个受击目标最多触发一次天赋的既有行为。该规则与本次无攻击、多阶段恢复上限变化的问题分开处理。

本记录只总结调查结果，尚未变更模拟器逻辑或验收基线。
