# 完整攻击与附伤

上游 957e082a，相对 Config/ConfigAbility。HSR-Battle-Engine-Audit/04-callback-trigger/callback-catalog.tsv 中核心 OnBeforeHit / OnAfterHit 各 213 / 132，OnBeforeHitAll / OnAfterHitAll 各 883 / 137，OnBeforeAttack / OnAfterAttack / OnAfterAttackEnd 各 274 / 825 / 62。频次不能证明顺序。

- Configured · Equip/Equip33.json 5–31、229–325。Sub 挂 CasterServant，OnAfterAttack 读取 ModifierOwnerEntity.GetSummoner 的 MEquip_23042_Main._LoseHPTotal，正值对 AttackTargetList 发起 Pursued，再清零。元素读取 Caster 不能单独证明归属。330–346 是独立易伤。
- Configured · Servant/Servant_{角色}Servant_00_Ability.json 的 Hyacine 658–698、Evernight 1351–1836、Castorice 965–1078、1881–1994 均有 Servant 伤害。Castorice 4970–4995 在 OnAfterAttack 重置 CL_PlayTimes 和 CL_EnterBattlePlayTimes。伤害任务数不能作为攻击数。
- Configured · Avatar/Avatar_{角色}_00_Ability.json 的 Cerydra 5889–6131、Robin 3347–3454、Tingyun 1964–2001 经 OnAfterAttack 和 Retarget 选 ParamEntity 结算 Pursued。表现延迟不能证明死亡时序。
- Confirmed · 死龙完整喷吐结束后触发一次虹光。Archer 一箭击杀后刻律德菈不追伤。
- Derived · runtime.ts 的 action 延迟路径绕过普通 afterAttack。P4 应共用完整攻击 ID、实际目标并集和召唤归属，按效果声明待阵亡资格，同一余额消费一次，禁止附伤递归。
- Unknown · 同源是否共享空血资格、Retarget 过滤时点。最小实测为群攻同时击杀一名并保留另一名，虹光正余额，有无刻律德菈各测一次，核对逐目标伤害及下次余额。

## 本轮实现
afterAttack 接收完整攻击 ID、命中目标并集和当前仍待阵亡的目标。显式连段结束、手动停止与清波收束均派发。每段已提交的死亡不重新开放；虹光只对存活或本段仍待阵亡的实际目标结算。没有合格目标时保留账本，属待实测边界。追加伤害及持续伤害不递归触发。未将来源比较推广为全局规则。
