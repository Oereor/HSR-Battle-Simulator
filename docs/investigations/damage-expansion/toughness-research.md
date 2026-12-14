# 忘归人、大丽花与共享削韧统计

2026-12-14，依据 TurnBasedGameData 4.7.0 `957e082a26122ad5a9f41d7b7746a363c7fcef25` 和 [C 的脱敏输入](../../../src/battle/data/break-moc.json)。两名角色均为 E0，天赋均为 10 级。下文行号对应以下配置。Configured 表示脚本或参数明示，Derived 表示依配置推导，实机尚未验证。机制裁定沿用 [decisions.md](decisions.md)。

- [共享战斗规则](../../../../TurnBasedGameData/Config/ConfigAbility/Level/Level_BattleCommonRule_Ability.json) 86–216，简称 L。
- [全局模板](../../../../TurnBasedGameData/Config/ConfigGlobalTaskListTemplate/GlobalTaskListTemplate.json) 4308–4496、4689–4845，简称 T。
- [忘归人](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Fugue_00_Ability.json) 简称 F，[大丽花](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_Constance_00_Ability.json) 简称 C。
- [旧紊流对照](../../../../TurnBasedGameData/Config/ConfigAbility/BattleEventAbility_2.json) 32730–32845 只用于辨别下限写法，未将该赛期的效果用于本队。

## 共享超击破链

1. **Configured**　L 86–195 给敌方逐目标安装 `MStageAbility_BattleCommonRule_SuperBreak_SubOnEnemy`，排除战斗事件。每次 `OnBeforeBeingStanceDamage` 检查目标的 Break、ParamEntity 的 STAT_ForceSuperBreakDamage、目标的同一强制标记，三者任一满足即取 ParamValue2 累入 MDF_TotalStanceDamage。OnAfterBeingAttackedEnd 和 OnListenBeforeAction 归零。此处未出现按剩余韧性减法求溢出的操作。ParamValue2 由底层事件传入，锁韧时潜在值的含义依维护者裁定 5。
2. **Configured**　T 按目标处理，显式 StanceValue 非负时采用传入值，负值分支读上述目标总计。大于零才执行伤害段。T 4780 附近的后缀表达式对应转化倍率 × 内部削韧 / 30，等价于显示削韧 / 10。攻击后来源用 `DealSuperBreakDamage_DamagePerformance`，追加的单段来源另传 StanceValue。
3. **Derived**　结界中途破韧时，攻击后来源更支持在转化时统一读取状态。L 只累加一个标量，T 只传单一倍率，未见脚本分别存储 0.9 与 1.0 的份额。但底层 ParamValue2、ByBreakDamage 的属性取样未在此展开，不能据此确认。保留逐段状态及两种计算诊断。对同一来源，若前、后各 30 内部削韧且其他乘区不变，按段为 1.9 份，统一读取已破为 2 份。优先找无新增减防、无击破特攻变化且目标存活的样本。

| 来源 | 配置 | 统计范围和触发 |
| --- | --- | --- |
| 忘归人 122504 | F 2667–2745、4544–4697 | 我方成员含不可选，OnAfterAttack 优先级 100，TargetSelf 继承，AttackTargetList，100% |
| 大丽花结界 132102 | C 418、5597–5842 | 攻击前开结界，自身回合开始扣时，3 回合，弱点击破效率 +50%，敌方获 STAT_ForceSuperBreakDamage。该标记没有倍率 |
| 共舞者 132104 | C 3127–3196、3343–3412、3479–3583 | 共舞者自身 OnAfterAttack 优先级 100，TargetSelf 继承，60%。与结界分别挂载 |
| 大丽花追加 132104 | C 1310–1397、1758–1886 | 5 次随机单体，每段基础内部削韧 9。临时记录器按 L 同样的逐段谓词统计，传给 DealSuperBreakDamage 后移除，每段独立 200%。仍保留攻击后来源 |
| 大丽花秘技 132107 | C 4108–4490 | 开战结界与开战削韧 60% 有专门监听和标记。仅在有秘技输入证据时启用 |

同优先级不证明来源间先后。不同来源需保留独立伤害、提供者和实际攻击者。不能将追加每段的 200% 与攻击后 60% 合并或重复消费公共统计。

## 云火昭与真实击破

**Configured**　F 2692–2727、4155–4230 将敌方光环设为含不可选目标，RemoveWhenCasterDead、ReplaceByCaster。OnStack 读取 MaxStance，乘以 122504 第二参数 0.4，结果非正时跳过，否则调用 StackRedStance，传入比例和固定值 0。F 4230–4318 还在 OnBeforeBeingAttacked 检查攻击者的狐祈，触发忘归人的降防判定。实际战技 122502 级别 10，基础概率 100%，降防 18%，持续 2 回合。狐祈提供 30% 击破特攻和无匹配弱点时 50% 削韧，文案禁止与其他无视弱点叠加。

**下限对照**　F 2718 虽下发 MDF_MinStance=30，但哈希 -653875216 只见于 F 4338 动态变量声明。旧紊流 Month_31 的脚本显式比较比例结果与 -653875216，低于下限时传固定值，否则传比例 730498078。F 的比较对象为常数 0，跳过分支为空。没有证据给忘归人自行补上 30 内部下限。C 已列敌人基础内部韧性最低 90，乘 0.4 仍有 36，无法靠这些基础值分辨两模型。若受状态影响应重查实际 MaxStance。

**Derived / 未决**　按当前基础值，摇滚狂徒、黑日狮鹫、黑日弓手、黑萨姆、幼蛰虫的 40% 分别为内部 144、192、36、240、72。黑萨姆的运行时上限仍待核对。裁定 7 要求虚拟条存在时仍保持真实已破，第二次击破用原始最大韧性和 1.0。L 的 Break 谓词支持此时正常转化。StackRedStance 的底层扣减、恢复和事件分发未知。F 2817 的 OnListenBreak 触发推条，F 3477 的 OnBeforeBeingBreak 检查忘归人击破特攻并向队友施加增益，不能单凭监听器认定次破一定重发两种事件。

- 用单段显示 10 命中剩余 5 且虚拟条充足的目标，排除额外削韧与追加，比较虚拟条是否同步损失 5。无论哪种，裁定 3 都排除该段溢出参与普通超击破。
- 用最大内部韧性 60 的目标比较虚拟条 24 与 30，选择累计内部削韧介于两值的后续命中。分别录下虚拟条未尽和已耗尽后敌人恢复的瞬间，核对恢复量与恢复条件。
- 第二次击破前后比较行动条、控制图标、队友击破特攻层数和能量。将第二次击破伤害与是否重发控制、资源事件分开验收。

## 成功植入后的固定削韧

**Configured**　行迹 1321103 参数为 0.5、0.1、0.3、2、20，中文文本键 4716471255227169276。C 4896–5264 在行动窗口内监听 OnAddModifierSuc，要求 STAT_AttachWeakness，排除 BattleEvent。火属性 Avatar 在被添加者上挂目标标记，同时自身挂能量标记。C 4656–4740 在 OnAfterAttack 遍历 AttackTargetList，要求标记施加者与攻击者相符，IncludeLimbo 和 Mask_AliveOrLimbo。DamageStance 明确使用攻击者、火属性、20 × 3 内部单位、IgnoreAttackerAddRatio 和 TriggerCountDown。未设置 ForceStanceDamage。不能仅靠当前有火弱点或重复命中次数发放该效果。已有天然弱点时应核对添加修饰器的成功事件。

C 4741–4895 的能量判断在目标循环外。每次合资格攻击恢复上限的 10%，最多恢复至上限的 50%。另有速度提高 30% 持续 2 回合的监听，勿把火属性条件套给所有速度收益。C 3730–3891 的 Rank01_ReduceStance 为独立星魂效果，当前 E0 不启用。

按裁定 8 在攻击后转化前把固定削韧计入原攻击，保留命中时状态。测试一个目标重复命中、两个目标分别植入、原生弱点未发生添加、临死目标和结界开关。基础内部 30、效率 +50%、固定内部 60 时总潜在为 105，固定段单独判断资格。若主段恰破，普通转化只计后续 60。若固定段才首次破韧，普通转化为 0。以上为预期测试向量，尚无 C 录像读数。
