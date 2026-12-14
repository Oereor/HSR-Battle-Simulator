# 开拓者·同谐

依据 [C 队脱敏数据](../../../src/battle/data/break-moc.json)、4.7.0 `957e082a` [AvatarConfig](../../../../TurnBasedGameData/ExcelOutput/AvatarConfig.json) 7389–7418 和 [Avatar_PlayerGirl_20_Ability](../../../../TurnBasedGameData/Config/ConfigAbility/Avatar/Avatar_PlayerGirl_20_Ability.json)。角色 8006，form 0，等级 80、E6。当前 Enka 星魂加级后的技能等级为 4 / 7 / 10 / 12。E3、E5 等级由数据提取阶段处理。角色实例 ID 由 build 提供。实现见 [harmony-trailblazer.ts](../../../src/battle/profiles/allies/harmony-trailblazer.ts)。

## 配置链

- 普攻 800601 为单段 80% 攻击力、30 内部削韧、20 基础能量。战技 800602 见 427–681，首段目标指定，行迹 8006102 令首段 30 × 2。后续 Bounce_SelectTarget 每段 30 × 0.5，基础 4 段加 E6 的 2 段。七段共用一个 Attack，每段 40.625% 攻击力、基础回能 6。E1 见 3098–3132，首次战技施放后恢复 1 点战技点。
- 终结技 800603 消耗 140，基础回能 5，选择自身作为友方施放目标。伴舞覆盖自身和队友，增加 30% 可转模击破特攻。主效果在自身回合开始扣时，持续 3 回合，子效果由主效果管理。见 1480–1790、1791–2104、2160–2479。首波秘技见 1216–1271，进入战斗优先级 -80，队友分别获得 30% 击破特攻，持续各自 2 回合。
- 伴舞的两个 OnAfterAttack 均为优先级 100，按 AllEnemy 且 AliveOnly 的当时计数选择行迹 8006101，5 名及以上至 1 名对应倍率 120%、130%、140%、150%、160%。只修正本来源。见 1875–2104、2253–2479 和 2545 的共享模板。每个目标各转化一次，攻击者提供属性和元素，开拓者保留提供者身份。结界权限和削韧资格由共享层读取，跨破韧统一读取收束状态按维护者补充裁定标为 Derived。
- 天赋 800604 见 2673，OnListenBreak 的 ModifySPNew 使用 AddValue，基础回能 11。E2 见 1153、3133，前三回合能量恢复效率增加 25%。行迹 8006103 见 3052，友方击破额外推迟 30%。随共享层标准击破事件处理二次击破，超击破自身不会产生回能或推条。
- E4 见 1294–1478，监听属性变化，读 BreakDamageAddedRatioBase 的 15% 写入其他队友 BreakDamageAddedRatioConvert。使用实时转模，避免对自身及已转模数值再次转模。

## 验证与边界

`pnpm exec vitest run tests/unit/harmony-trailblazer.test.ts` 通过 10 项，覆盖真实 E6 逐段选择与重放、实付与仅首次返还、终结技目标与时钟、初始行迹、任意队友的五档转化、虚拟场地授权与锁韧、推条、能量。角色测试不绑定光锥和套装。现有角色数据仅代表该女性同谐形态，未声称覆盖其他开拓者形态。没有录像确认额外韧性事件与其他同优先级转化的具体先后，未据此安排跨来源优先级。
