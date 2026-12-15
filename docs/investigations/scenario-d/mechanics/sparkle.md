# 花火 · 幻相及其敌方子状态

Observed。4.7.0 的 Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Sparkle_00_Ability.json 第 2587 行，监听战技点消耗，对 Caster 施加 MAvatar_Advanced_Sparkle_PassiveSkill_Halo。3591–3637 行，Halo 采用 ReplaceByCaster，SubModifierList 为 AllDarkTeamWithAllDarkTeamUnselectable 的存活对象加 MAvatar_Advanced_Sparkle_PassiveSkill_AllDamageAddedRatio02。3671 行 OnStack 从 Halo 读 Layer。AvatarStatusConfig 第 12309 行，100130611 为 Debuff。未发现入场零层 Halo 的 AddModifier。

Derived。强化版花火天赋 1130604 满级，每层 4%，持续花火 2 回合，上限 3 层。子状态按 parent 绑定，与父状态共同失效。只在 hit / breakDamage 读取当前层数以及攻击者【谜诡】加成，子状态本身不额外写入伤害乘区。由真实子状态标识驱动 Inspector，对同一目标只展示一次易伤。维护者确认，幻相刷新不会再次施加敌方易伤，新敌入场立即受到易伤，符合黄泉负面触发条件。

Inferred。录像约 19–20 秒首次战技支付后仍有 6 残梦，约 38 秒先锋召唤同一行动的两名斗士，新挂易伤共增加 1 残梦。Avatar_Acheron_00_Ability.json 第 5690 行的 OnListenModifierOnStack 受 MDF_SkillUseFlag 约束，CallBackBefore_OnListenBeforeSkillUse 开启计数。当前用 beforeSkillUse 标记既有敌人在支付时获得的子状态。该时序解释需与独立实机测试区分，不能从录像直接确认客户端内部回调先后。

验证。pnpm exec vitest run tests/sparkle-aura.test.ts 覆盖首次支付、重复消费、免疫、两名增援同窗、父状态移除和实际易伤倍率。先锋攻击取证与战甲细节见 first-wave.md。
