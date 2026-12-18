# U06、U07　欢愉与装备

对照 086b3725 的 8 个文件及 957e082a 的配置。gear.tsv 的 59 行逐项列出核查位置、判别条件和试验入口。测试引用指最近的现有覆盖，包含只经过该路线的集成用例，未认定每个反例已有自动断言。

## 装配闭环

从 wave-one、remembrance-moc、break-moc、acheron-moc、elation-moc 的每个 PlayerData 展开 lightCone 和 relicSets.bonuses，F 复用 B。按 SkillID/Level 取 ExcelOutput/EquipmentSkillConfig.ParamList，按 SetID/RequireNum 取 RelicSetSkillConfig.AbilityParamList，逐项比对数值数组，动态项未见不一致。由 AbilityName 回查 Config/ConfigAbility/Equip 下 AbilityList，再反查三个工厂表。共 18 个光锥、20 个套装动态工厂，均有配装入口。TSV 中装备行定位在配置的 Name 所在行，关联的 Modifiers 常在 Name 上方。装配覆盖不代表每种跨角色换装已有实测。无动态能力的件数属性来自种子贡献。

- PSA-3005　Equip32.json:130–162、240–391。OnListenHPChange 负量分支先检查两组 ByAny，ParamEntity 和 CurrentTurnOwnerEntity 分别可以为主人或其忆灵。Ability23040_CD 等于 0 才施加 Main02 随即置 1。双方之一的 OnListenTurnPhase1Begin 清零。现有实现将两种身份强制相等，且同一回合可反复刷新，影响 Modifier 事实和持续期。先测自然回合交叉扣血、重复扣血和下一回合重开。额外回合和插入行动的原生 CurrentTurnOwnerEntity 仍需对照，不能据此调整全局回合。
- PSA-3006　Equip36.json:119–164。Listen 的 OnDeathrattle 只有 ByIsContainModifier(Caster, MEquip_23049_Sub) 成功才 ModifySPNew。首次施技前死亡不会满足。主人标记不随忆灵死亡而删除，state.ts:315–317 清理的是死亡持有者。6c875b8 与 composable-runtime/evernight-profile.md:31–33、configuration-castorice.md:27 保存了自爆后跨代增益和全忆灵无视防御证据，不能借修正移除这些效果。普通离场与死亡映射另待证。
- PSA-3004　Equip33 的 Retarget 内读取当前 HP，LoseHPByRatio 后以 _RealRatio 累加，OnAfterAttack 消费。现有实现用施加前算出的 floor=1 总和。普通无干涉时算式一致，若逐目标派发能修改后续成员则可能不同。只用外部观察者在首次扣血后改变第二人 HP，比较第二次扣血与附伤，原生派发点未定。
- PSA-3028　21015 的直接证据优先使用 damage-expansion/scenario-c-video-verification/repair-report.md 的 SCV-003。OnBeforeHit 这一名称不足以推翻维护者确认的首次普通伤害旧防御、随后超击破新防御。

## 欢愉行为边界

角色证据的简称对应 Config/ConfigAbility/Avatar/Avatar_{简称}_00_Ability.json，Nihilux_10 对应 Avatar_Nihilux_10_Ability.json。场地在 BattleEvent/StageAbility_Elation.json。参数等级及行迹绑定见 scenario-e/mechanics 下四个角色报告与 equipment.md。复核遵循后续 ELA-D027、D029、D030 和 Q-E010 对早期假设的更新。

- 开场、固定时刻、自然时刻与参演结束分开。中立阿哈和 1511 属于不同实体。StageAbility_Elation:2385–2652 的入场优先级、完成集合与消费回调不直接等价于固定成员表。比较控制未解除、参演后离场、有效人数变化三组。
- 真珠的 HealHP 后有独立的 TargetSortByPropertyRatio(HPRatio)。当前群疗前先选最低者。设甲 100/500、乙 300/1000，群疗各 150 后甲 50%、乙 45%，可据额外治疗归属区分。原生目标求值点仍待证。另分开检查抵御不足、临时保留和濒死目标身份。
- 银狼的技能、秘技、强化续射、E2 额外回合与真实伤害使用不同窗口。首盒前资源和盒内延迟死亡已有最小测试。未将同构目标分配视为唯一，也未把初始 34/34/32 当作续射固定分组。火花的首次互动与续选共享奖池，强制奖有独立条件。替代支付优先级和技能中途有效笑点取值仍应分开检验。
- SEM-01 至 15 在本组按行为分配。没有随机操作的纯属性贡献不涉及 SEM-12，无实体增删的逐击纯修正不涉及 SEM-10，无请求、推条或支付的常驻光环不涉及 SEM-11。各行只列与结论直接相关的领域。没有将命中动画、配置回调名称或验收终值当作完整时序证据。
