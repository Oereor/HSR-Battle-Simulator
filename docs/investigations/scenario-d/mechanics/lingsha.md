# 灵砂和浮元

针对 4.7.0 957e082a 的 1222，E0、80 级、技能 4/9/9/8。参数取自 AvatarSkillConfig 122201–04、122207 和 AvatarSkillTreeConfig 1222101–03。动态哈希按 Config/ConfigCharacter/Avatar/Avatar_Lingsha_00_Config.json 的 DynamicValues 回查。下文行为的行号均指 Config/ConfigAbility/Avatar/Avatar_Lingsha_00_Ability.json。

## 施放与属性

- Observed 157，普攻先经 PointB2 的 ModifySPNew 增加 10 基础能量，单段火伤，基础回能 20。维护者确认两项均受恢复效率影响。
- Observed 359，战技单段群攻后创建或补充浮元，群疗，再拉条 20%。天赋参数 0、4、6 分别控制速度 90、上限 5 和补充 3。新建也拉条。
- Observed 1674、2833，终结技先给全敌添加 MAvatar_Lingsha_BreakDamageUp，再群攻、群疗和拉条 100%，不创建浮元。AvatarStatusConfig 10012222 和 TextMapCHS 6560516724389425359 对应「醇醉」。ReplaceByCaster，持续 2 回合，按 ByAttackType.ElementDamage 判定，沿用 isImmediateBreak，只提高立即击破与超击破伤害 23.75%。
- Observed 2607，秘技首波施加醇醉、创建浮元，无战技提前。PointB1 监听 BreakDamageAddedRatioBase，通过 AttackConvert、HealRatioConvert 转为白值攻击加成和治疗加成，转化系数 25% / 10%，封顶 50% / 20%。

## 召唤与归属

BattleEventConfig 11222 为 TeamLight、DummyCharacter。Observed 863、923、1091，OnPhase1 通过 TurnInsertAbility 插入 AvatarInsertAttackSelf，Phase01 转发至 BattleEventCaster 执行 Phase02。Derived 时间轴和请求主体是浮元，伤害、驱散、治疗主体是灵砂。两段同属一次 Insert 攻击。无共享能量、阵型槽位和玩家目标窗口。实体 hp=1 是通用生命周期存活标记，不是可受击的独立生命条。每次重召新建代次。

Observed 3806，群攻后按实时状态随机选择「活着且火弱且仍有韧性 → 活着且火弱 → 活着 → 含濒死」的首个非空集合。两段攻击倍率各 65.625%，每次原始削韧 30。攻击后按 LastAdded 解除各人 1 个可驱散负面，再群疗。次数在自然 OnPhase1 扣减，耗尽时在治疗完成后离场。维护者确认换波重置自然进度，灵砂受控时普通浮元照常行动。

Observed 3092、3522，遗爇监听我方 HP 负变化并检查全体存活成员中是否有人不超过 60%，灵砂不可受控，有未执行请求时不重复排入。执行时才写入两回合 CD，按灵砂 ModifierPhase1End 计时。没有自然 OnPhase1，不扣浮元次数。跨波保留待执行请求。维护者确认，可回复生命上限压低导致 HP 实际减少可触发遗爇。

## 验证

pnpm exec vitest run tests/lingsha.test.ts 已通过 11 项，覆盖种子及面板、自然追击与紧急追击、可回复生命上限截断、选敌、濒死补段、驱散、击杀归属、回能、受控、重召及换波。独立行为测试未证明实机全局见证。
