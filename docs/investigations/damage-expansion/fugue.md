# 忘归人 E0

锁定 4.7.0 的 [角色配置](../../../../TurnBasedGameData/Config/ConfigCharacter/Avatar/Avatar_Fugue_00_Config.json)、[技能脚本](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Fugue_00_Ability.json) 与 [脱敏配装](../../../src/battle/data/break-moc.json)。[角色行为](../../../src/battle/profiles/allies/fugue.ts) 只用 1225 形态 0、星魂 0 的配置。技能等级依次为 3、10、8、10，强化普攻 3。叠影 5 的孤独的疗愈另由 [装备行为](equipment.md) 提供。

| 配置定位 | 规则与边界 |
| --- | --- |
| Skill01 / Skill11 Phase02 | 普攻单体 70%，内部削韧 30。强化普攻对主目标 70%、邻接 35%，内部削韧 30、15。按一次攻击收束，返 1 点战技点、20 基础能量。 |
| Skill02 Phase02 | 消耗 1 点，30 基础能量。炽灼按忘归人回合开始计 3 回合，狐祈仅保留给最新目标，提升 30% 击破特攻，无匹配弱点按 50% 削韧，重复无视弱点用共享较高值规则。 |
| RedStance.OnBeforeBeingAttacked | 狐祈持有者每次攻击逐目标判定一次，用忘归人的效果命中与目标效果抵抗。基础 100%，减防 18%，持续目标 2 回合。配置以 OnBeforeBeingHitAll 修正 Defender_DefenceAddedRatio，当前以目标白值比例表达，对所有结算共享，面板显示可能不同。 |
| Skill03 Phase02 | 130 能量门槛，全体 175%，全量无视弱点，5 段依次按 60%、10%、10%、10%、10% 分配内部削韧 60 和倍率，按 SPBase 返 5 基础能量。 |
| PassiveSkill01 | 云火昭随敌方生成和阶段进入附加，按原始上限 40% 建条，施加者死亡或离场时移除。遵照补充裁定，普通破韧段溢出传递、二次破韧正常触发、恢复时重置。团队超击破按攻击收束、逐目标独立转化 100%，实际伤害来源仍为攻击者。[配置调用链与证据范围](toughness-research.md) |
| PointB1 / PointB2 | 青丘重光按每次我方击破额外推迟目标行动 15%。涂山玄设使自身击破特攻提高 30%，仅首次施放战技后返 1 点。 |
| PointB3_Sub03 | OnBeforeBeingBreak 在直接击破属性快照前向其他队友授予玑星太素。忘归人击破特攻达到 220% 时每层 18%，否则 6%，最多两层，各持有者计 2 回合。按配置的 Replace 与 MDF_PropertyRatio 以最新单层数值重算层数乘积，跨阈值刷新仍待录像核实。 |
| SkillMazeInLevel | 明确传入对受晕眩敌人主动开战的秘技输入时，第一波提前 40%，逐敌按 100% 基础概率施加同一减防，优先级 -80。未从 Enka 推断秘技已施放。 |

**验证**　`pnpm exec vitest run tests/unit/fugue.test.ts` 覆盖改名、换目标、首战技返还、强化扩散、按目标减防与失败重放、二次击破、上限与溢出、双重推条、转化归属、两档行迹、终结技分段、时钟和离场。尚无 Scenario C 录像差分结果。不同来源虚拟韧性共存时明确阻断。场景外地图控制、其他星魂及未确认的额外击杀回能未扩展。
