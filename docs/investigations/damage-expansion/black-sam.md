# 示死祸源：深魇蝗灾

读取锁定数据的 3024030 与 8022012。技能 04、06、07、09 分别提供天敌与复制、加速、侵蚀及虫群计数参数。采用同一实体进出复制状态，保留其 HP，不另造阶段血条。普通破韧会重置行动分支，幼蛰虫破韧移除速效进化。天敌由玩家窗口指定，幼蛰虫的攻击与死亡回调分开处理。

功能测试覆盖首动、第二动、召唤容量、天敌拉条、四次蛰亡语、解除复制与输入重放。行动分支、召唤落位和初始行动值、强制清韧及延后、侵蚀上限与恢复时点均需录像复核。未验证独立场地燃烧伤害和额外韧性锁定。不能用这组测试证明完整敌方 AI 或实机总伤。

## 回调复核

Monster_W3_Sam_01_Config.json 的 Skill04 参数 0–3 分别进入速度、易伤、延后和天敌击破特攻。Monster_W3_Sam_01_Ability.json 第 2676–2946 行先召唤 BeforeCaster 和 AfterCaster，再检查模板 3024031、3024032 及额外布尔开关。当前 3024030 走 First / Last 分支。MinionDelay 从 0.75 开始，每次增加 0.25。第 4337–4420 行在解除时附加 TakenDamage，未击破时调用 TriggerStanceCountDown，随后 ModifyActionDelay。Skill06 走 MCommon_SpeedUp，GlobalModifier_Common_Property.json 写入 SpeedDelta，因此是固定加速 20。

旋覆甲壳独立使用 Shield 的 OnBeforeBeingAttacked、OnHPChange 与 OnAfterBeingAttackedEnd，按 Attack 计入最多 1% 最大 HP，合计上限 15%。Skill05_Phase02 在第 3788 行先加 ShieldRecoverMark，第 3849 和 3909 行才进入 40% / 60% 群攻。Shield 回调按现有侵蚀量与最大 HP 的 10% 取小。原 break-1 将回复放在群攻后，break-2 修正顺序并测试一次攻击两段超过上限的情况。此结论来自配置，仍待实测。
