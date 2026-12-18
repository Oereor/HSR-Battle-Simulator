# U00、U02 共享与吞噬
## 双向核查
以 baseline.txt 实际装配反查 allies.profileRegistry 的 18 个形态入口。composeBuild 克隆、按遗器部位和套数重算、过滤命途及行迹、verifiedBuild 验证，最后构造装备和角色。检查 opening.ts 对目标及发起者资格的校验。entryParts 与默认入场不能重复计入。场地在 scene.ts 另列 fieldListeners，召唤模板虽未上场也列入 profiles。输入哈希将函数折成 true，代码语义变化必须提升规则主版本。原架构审计 mechanism-scope-matrix 的军功、虹光和实例退场反例及两轮加固报告均作已有契约，不重提历史裁定。

AvatarConfig 按 AvatarID 联接 AvatarPromotionConfig 全晋阶，九命途各唯一 BaseAggro。查询过滤、嘲讽和权重是不同操作，不能按当前路线仅有一个被选者折叠。formation.isFormationTarget 还检查 departed/selectable；living 只排除场地和零 HP，不能替代可选目标。energyGain 在 compute 读实时倍率，basic 的分段表来自各调用方；单体 followUpTarget 与攻击身份独立。持续期取替代或自然计数，下一次才到期，覆盖时传入新的首次时点。父子及 ID 退役由 state 保证。战技点上限由被动各自取最新值再写，不能并行快照。侵蚀的 HealMark 和 HealCount 与 Set 去重对照见 damage-expansion/rally.md，控制器的整段前后快照与每次 hpChanged 在中途抬血时未必等价。
## PSA-0001 首例
旧假设是最终扣攻、饱腹和可回复比例相同即等价。D 的 first-wave.md 及 acheron-wave.test.ts 验证终态和六次归还，但无逐层观察者，F 功能首个对象是风堇。

ConfigAbility/Monster/Monster_W5_Eater_00_Ability.json 359 先 Ate，1777–1954 OnStack 关联 LoseAttack。459/515/539/563/587 添加 Ate_Sub，初始 MaxLayer 与 MDF_MaxLayer 由 ConfigCharacter 同名 Config 164–170 的 -264632365 → Skill02[3] = 6。651 的 LayerAddWhenStack 也是参数 3，不能直接当成 +1。1682–1759 默认叠加一层，OnStack 读 Layer，AQABAQUBAgQR 取 -1329262643（参数 0 = 0.5）、931685943、1662446059，推导总比例 / 最大层数 × 实际层数。1955–1966 BlackBlood.OnStack 写 DirtyHPRatio。688–733 拷贝扣攻、施加 Eater、清除过渡状态。2390 起 OnAfterBeingAttacked 重新赋值并回复。击破、死亡、归零释放及返还按 D 既有裁定保留。首施回调非原生通则，见调查仓 03-modifier/report.md。

人工 replay 的 insertedAction:18，502302002，无 attack。原 #3391 一次 10499.05741401494 → 6191.47778396782；#3396 忆质 8 → 12。最大 12382.95556793564，首层上限 91.67% 不裁剪，第二层 83.33% 起至第六层均裁剪，预测 8 → 28，与独立观察一致。六次写入不等于六次降血。满血是否第一层即下降，单凭此录像无法判定；将逐层作为当前配置的可证伪模型。保留单一不可驱散吞噬实例，先一次扣攻、按层更新比例、最后饱腹；不伪造独立攻击或原生内部生命周期。

state.ts:711–715 发布 modifierAdded/Changed，仅超限才调用 changeHp。每层独立 Step 让监听观察当前面板。runtime.ts:660 的 oncePerAttack 需要攻击上下文；evernight.ts:227 对目标独立去重。暴食祭 30/70 两段仍只算一次。遐蝶资源、生命阈值及其他损血监听同样可见。溢出、无损、受击退层和释放须分开断言。
