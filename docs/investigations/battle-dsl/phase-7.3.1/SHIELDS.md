# B 组 · 护盾结算与检查

基线为 `a9071e0`。跨来源规则采用 Phase 7.3.1 维护者裁定。腾荒的装备以外各项参数沿用 `player-phase-six-four.json` 锁定的 TurnBasedGameData `dde48a7383175f4f12782d145f57c3054d3a5c93`。本次未更新游戏数据。

## 两层规则

1. 重施时按 Modifier 实例身份定位。相同 ID 必须保留来源、持有者和键。无上限声明时替换，传入 `shieldStackCap` 时以旧余额和本次新增量之和对本次上限取小值，同时使用本次持续时间。耗尽后原 ID 退休。两个独立实例即使键相同，也各自保留生命期和余额。
2. 公共查询 `effectiveShield(modifiers, holder)` 可读取 BattleView、快照或 Modifier 迭代器中的当前护盾。针对同一持有者选最大余额，无盾返回 0。不要把共享生命条的不同部件或不同召唤物合并为同一受盾者。
3. 发生可吸收的伤害 D 时，先读取命中前的护盾和生命下限，记录吸收量 `min(D, max(s))`。每个实例减去同一个 D，剩余量取 `max(0, s[i] - D)`。剩余伤害才进入生命下限、致死转移和生命条转换。全额吸收时先抵消伤害再更新生命，防止大数相消产生虚假扣血。

| 初始余额 | 伤害 | 结算后余额 | 实际吸收 | 生命损失 |
|---|---:|---|---:|---:|
| 1000、800 | 600 | 400、200 | 600 | 0 |
| 1000、800 | 900 | 100、0 | 900 | 0 |
| 1000、800 | 1200 | 0、0 | 1000 | 200 |
| 70、80 | 105 | 0、0 | 80 | 25 |

各行独立起算。普通攻击、击破、固定伤害和显式 `consumeShield: true` 的失血走护盾结算。普通生命消耗、同步、调整、转移等继续沿用各自的既有路径。护盾属于每击变化的资源，弱盾也要承伤，不能直接把弱盾作为被压制的静态贡献忽略。

## 同一命中的事件与回调

- 在一次提交内按实例 ID 排序，预写全部未耗尽余额，再按耗尽集合清理。父状态失效时递归清理子状态。子盾也已耗尽时保留 `shieldDepleted` 原因，否则用 `parentRemoved`，不再写回已被清理的实例。监听器在提交后读取结算完毕的状态。
- 耗尽发布一次 `modifierRemoved/shieldDepleted`，移除快照保留旧余额。存活的受损盾发布 `modifierChanged/shieldDamaged`，快照为新余额。两种事件的 `amount` 各自表示负的实例扣减量，不能相加计算吸收。到期、驱散和父级清理保留各自原因。
- 授盾判断使用 `isShieldGrant`，白厄、大丽花和阿哈只将实际施加或重施视作授盾。伤害源为友方时也不会把护盾损耗误认为增益。
- `damageCredit` 仅为生命条恢复机制预估可归因伤害，使用同一最大护盾查询。普通、欢愉、击破和超击破的 `shieldAbsorbed` 来自实际扣血步骤返回值。独立缓冲机制的 `absorbedDamage` 保留原义。固定伤害走 `Fact.hp.absorbed`，全额吸收无需伪造 HP 变化。

## 角色及展示审计

- 锁定版 `Config/ConfigAbility/Avatar/Avatar_DanHengPT_00_Ability.json` L5929–5954 的 StackShield 包含单次增量和上限，L6402–6530 为丹恒·腾荒各授盾入口，L6687–6759 和 L6840–6906 为龙灵行迹的 Shield 排序和补盾。继续共用腾荒施加的同一实例及上限，龙灵群盾后按有效保护量最小者补盾，同量沿用站位顺序。
- 血脑屏障按专属键读取本体余额，耗尽回调仍由原状态触发。仅按层数或剧情标记表达的屏障没有 hpShield，不参与数值护盾聚合。
- `BattleSnapshot.modifiers` 保留每个实例，避免冗余总量和回放漂移。检查器将单盾余额显示在效果明细，正值有效护盾显示为 `effective-shield` 资源。UI 的 `Resources.svelte` 直接展示资源列表。验证投影保留 `hpShield:<key>`，增加快照 `effectiveShield`，逐击和固定伤害用 `shieldAbsorbed`。历史回放身份由主组升级，未绕过校验。

## 验证

单并发 Vitest 共 17 文件 256 项通过。覆盖 shield-stacking、gluttony、phase-six-four-support-profiles、dahlia、aeon-aha、fallen-profile、cyrene-profile、temporary-departure、arbitration-rules、break-damage、special-damage、damage、damage-presentation、battle-verification、pearl-eidolons，以及 portable-replay 和 stat-damage 集成。TypeScript 检查通过。

关键反例包括 70 与 80 受 105，逆序创建，连续受击中途重施，父子盾同时耗尽，父盾耗尽而子盾尚有余额，满额挡下首段再穿透第二段，缓冲结算在实际受击前撤销一份盾，吞噬共享血条及龙灵补盾排序。UI 验证针对检查器输出与组件读取路径，未单独进行浏览器截图比对。
