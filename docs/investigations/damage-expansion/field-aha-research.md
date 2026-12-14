# 物竞天择的场地阿哈

M2，锁定 4.7.0，TurnBasedGameData `957e082a26122ad5a9f41d7b7746a363c7fcef25`。适用于混沌 1036、第十二层 5512 节点二。A、B 均没有可接续的欢愉技。使用 [A 录像记录](../../../scenarios/archer-moc/observations.json)、[B 录像记录](../../../scenarios/remembrance-moc/observations.json) 和各自的合法操作候选复核，未重新解码视频。

**结论**　四次演出的敌方跳字和总伤均可用相同的欢愉计算器解释。原公共系数 1.3 来自两组不同的目标易伤。B 固定演出时又多了风堇光锥的 18% 易伤。旧实现将易伤限制给我方攻击者，中立阿哈漏读了这些效果。新实现移除场景系数和未知笑点回退。

## 配置调用链（Configured）

下列行号相对锁定 dump。数组从 0 开始计。

1. `ExcelOutput/StageConfig.json:301249` 的 30126122 取等级 95、难度组 3、精英组 164，`_CreateBattleEvent=30149`。紊流 3030149 对应 `BattleEventConfig.json:15559` 的 Month_49，参数 5、20。
2. `Config/ConfigAbility/BattleEventAbility_2.json:29592` 监听 TeamLight 的 Ultra 施放前事件，参数 0 增加 5 笑点。OnPhase1 调用 Elation_StartElationTime，以参数 1 覆盖有效笑点并置 NoConsume=1。见 `Config/ConfigGlobalTaskListTemplate/GlobalTaskListTemplate.json:5103` 与 `Config/ConfigAbility/BattleEvent/StageAbility_Elation.json:309–407`。固定演出计入 20，保留余额。自然演出按实际余额结算并消耗。自然行动跨波保留进度，固定演出不重置该行动。
3. `BattleEventConfig.json:12855` 的 70001 为 TeamNeutral、Elation、HardLevel=true，只覆盖基础 HP 10000、攻击力 100。沿用关卡等级读取 `ElationBasicLevelDamage.json:567` 的 9398.516。95 级击破基础值为 7494.3716，不能乘二代替欢愉表。`BattleEventSkillConfig.json:8372–8459` 的 7000102 首参数为基础速度 80，7000103【要有笑声】绑定 Skill41。
4. `Config/ConfigCharacter/BattleEvent/BattleEvent_Elation_Config.json:40,232–259` 把动态哈希 1383068658、1867120613、872720112、1154009272 依次映射至 Skill41 的参数 1–4，即 3、0.5、0.5、2。`StageAbility_Elation.json:1235–1412` 循环十次，先随机阵营，再由 Bounce_SelectTarget 选择该方目标。敌方分支为量子、ByElationDamage、ElationDamage，倍率 3。我方分支给固定 DamageValue=1 和 ModifySPNew=2。保留既有每段实扣 1 和按接收者回能效率缩放的处理。重复受击的内部扣血细节仍缺独立实机证据。
5. `Config/ConfigAbility/Monster/Monster_W5_Fallen_00_Ability.json:7285` 先对 ElationDamage 取反再应用屏障减伤。欢愉跳过这项额外减伤，仍扣屏障并保留未击破系数 0.9。并无额外屏障专属增幅输入。

## 易伤来源与独立复算

以下文件相对 `Config/ConfigAbility/`。配置与回放中实际生效的状态共同决定乘区。

- `Equip/Equip33.json:330–372,1449–1481` 的 23042「愿虹光永驻天空」在忆灵技前向敌方施加替换型状态，往持有目标写入 AllDamageTypeTakenRatio，叠影一为 0.18。没有要求攻击者必须属于我方。
- `Avatar/Advanced/Avatar_Advanced_Sparkle_00_Ability.json:3958–4055` 的【幻相】始终写入 Defender_AllDamageTypeTakenRatio。仅我方攻击者持有【谜诡】时进入增强分支。阿哈走基础分支，三层共 0.12。
- `Avatar/Avatar_Evernight_00_Ability.json:8607–8637,8736–8755` 的终结技光环对敌方生效，写入 AllDamageTypeTakenRatio。B 的参数为 0.30，跨波后在场。自然演出前新敌人没有光锥状态，固定演出前亚婆离已有光锥状态。

**Derived**　上述状态相加后进入目标易伤。四次均按 `9398.516 × 3 × (1 + 5P/(240+P)) × 1150/(1150+1149.9999) × (1−量子抗性) × (1+易伤) × 韧性系数` 复算。胚芽量子抗性 0.2，其余命中目标为 0。原始生命值和未取整合计来自模拟轨迹，录像读数为跳字与整数合计。

|录像总伤 PTS|演出及有效 P|目标易伤|敌方单段模拟值及次数|模拟合计|录像合计|
|---|---|---|---|---:|---:|
|A 13005157|固定 20，余额 25|0.12 + 0.18|破韧鹰 25375.99430，未破韧鹰 22838.39487|48214.38918|48214|
|A 14332590|自然 30|0.12 + 0.18|破韧鹰 28508.83311，未破韧 25657.94980 ×3|105482.68249|105482|
|B 16128049|自然 40|0.30|亚婆离 28276.10794 ×2，胚芽 22620.88635 ×6|192277.53398|192277|
|B 29988020|固定 20，余额 45|0.30 + 0.18|亚婆离 26000.63416 ×7|182004.43914|182004|

A 固定演出的两只鹰 HP 分别从 465555.91、560714.60 降至 440179.91、537876.20。自然演出前阿哈剩余 4.57354 AV。B 跨波后阿哈剩余 4.83830 AV，先于风堇行动。自然演出使亚婆离 HP 从 4481524.26 降至 4424972.04，两只胚芽各被命中三次。固定演出由屏障吸收，亚婆离 HP 保持 2683420.36。画面保留的 45 笑点属于排队中的自然行动。

**口径修订**　B 的 `b-wave-two-aha-2-total` 原用 actionDamage。旧系数 2.0492 令对敌结果 182001.70634 加上三次我方受击后截断为 182004。新公式对敌系数为 `1.48 × 18/13`，沿用旧口径将得到 182007。维护者确认屏幕仅统计敌方，故 a23809d 将该项改成与另三次相同的 enemyActionDamage。原 PTS、锚点、观测值 182004 和整数截断方式均保留。三次我方受击与回能照常结算。

**证据边界**　配置未见场地阿哈的额外欢愉度、增笑、双暴覆盖。当前模型取无额外加成、无暴击，与这四次一致。不能推断原生引擎所有场地对象的隐藏默认属性，也不能把 1.3 视为基础欢愉度。对敌弹射沿用附加攻击的收束身份，逐段结果为 elation。调试时若误改为独立主动攻击会额外发布 attackEnded，B 后续操作会失去对齐。

## 回归与复现

实现 282d3c6，Schema 2。旧版本直接重放均被拒绝。按旧候选的种子、模式、预算逐次检查窗口类型和有序选项，再提交原选择或终结技。A 58 次输入，B 277 次，重新导出再重放完全相同。B 分支搜索独立导出的见证与迁移结果 SHA256 均为 `919b799cf69ac869a61596187c9f355dead7661ec3238db502b51a15cd3b55f6`。候选保存在本地，未覆盖旧文件。

```bash
pnpm build:headless
node scripts/verify-scenario.mjs archer-moc --steer-enemies --branches 40
node scripts/verify-scenario.mjs archer-moc --steer-enemies --replay .video-evidence/archer-v16-prefix.json --strict
node scripts/verify-scenario.mjs remembrance-moc --steer-enemies --branches 256
node scripts/verify-scenario.mjs remembrance-moc --steer-enemies --replay .video-evidence/remembrance-v31-candidate.json --strict
```

- A wave-one-16，分支 90 一致、26 仅单项相容、1 旧差异，尚有 2 分支待查。严格前缀 90 一致、1 差异、26 未对齐。两次退出 1。首次差异仍为 PTS 6381072，trace 968，小伊卡首个技能 129093.24781，画面 129094。两次阿哈总伤均仅单项相容。
- B remembrance-31，分支退出 0，31 直接、163 联合相容、1 证据不足，有一个共同候选。严格候选到亚婆离第二阶段入场，194 一致、0 差异、1 首次窗口能量证据不足，退出 2。
- TypeScript 检查、改动文件 ESLint、moc-turbulence、fallen-profile、evernight-profile、wave-one 四个测试文件共 32 项通过。
