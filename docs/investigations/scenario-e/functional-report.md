# Scenario E 功能交付报告

**Scenario E 已完成机制调查、实现及功能验证，但尚未完成真实录像差分验收。**

范围为 4.7.0 的【漆黑残响】十二层节点三，1037 / 5612 / 30127123。数据锁、提取边界及账户输入见 [数据报告](mechanics/data.md)。上游参数、维护者裁定、社区例题与模拟结果分别见 [证据](evidence.md)、[裁定](decisions.md)、[贪饕研究](mechanics/gluttony.md) 和 [验证日志](validation-log.md)。三张无星神截图仅支持灰条与复活现象。

## 机制与工程边界

[正式规格](../../design/elation-mechanism.md) 定义速度、行动资格、计点和结算。中立阿哈与场地共用行动条，本队基础速度 94，实时叠加降序速度贡献并保持剩余 AG。无笑点退出，欢愉队保底 1。普通时刻后续成员可使用新增笑点，固定时刻独立。成功参演发放独立计时的好活当赏。合成跨波案例依次读取 40、50、65、65，第二人清波后不重放前两人，时刻后释放排队追击。

Runtime 管理复合行动身份、排他执行及跨波恢复。Profile 提供技能、监听与支付，场景负责组合。生命容器独立处理护盾、压制、重建血条与复活，伤害公式保留理论值。架构检查未新增例外。修复了空场选目标、永久与临时层混计、共享部件绕过压制、溢出伤害进入派生统计及受盾回愿力缺失。

|站位|交付及依据|
|---|---|
|1 [银狼LV.999](mechanics/silver-wolf-lv999.md)|隐藏分、强化形态、盲盒、分段续射与额外回合|
|2 [火花](mechanics/sparxie.md)|爆点优先支付、互动陷阱内部输入、礼物保底与追加入队|
|3 [星神★阿哈](mechanics/aeon-aha.md)|愿力、令使、末位累计、升格返还与负债|
|4 [真珠](mechanics/pearl.md)|美学底本、额外回合、临时资源清理与升格留存|

[实装装备](mechanics/equipment.md) 按光锥 21064、23053、23054、23057 和遗器配置接入，区分静态面板与战斗触发。账户解锁按输入处理，实机仓库能力尚待核对。

[敌方研究](mechanics/enemies.md) 覆盖首波 celestial、reveler 和第二波两阶段帕姆王、合金保姆召唤与离场、20 点充能强化、长效抗菌和核心分流。核心普攻按各目标最大生命 2% 附伤。共享场地同刻顺序见 [场地报告](mechanics/turbulence.md)。

贪饕 III 多阶段新条为末阶段上限的 144%。欢愉伤害按 1 比 3 分摊直接伤害与额外流失，其他为 1 比 1。剩 100 万时 500 万欢愉伤害只记 25 万，另流失并压制 75 万。达到 60% 压制后再归零即死。首开无击杀回能。三档通用参数和原生比较符见 D019。负债按直接损失 25% 计算，转阶段最多 10%。跨新条按比例保留、群攻只拦截该目标、无攻击边界立即恢复均为待实测选择。

## 验证范围

- 五场景功能路径通过。E 固定 87 输入确定性胜利，CLI 自动路径 86 输入胜利。复现用 pnpm build 后执行 node examples/wave-one.mjs --scenario elation-moc --auto。
- pnpm 冻结安装、typecheck、lint、build（含 headless 和 UI）、test 70 文件 644 项、架构检查及审计、素材检查通过。不变量与合法性 24 项、性质 7 项、探索 7 项通过。包括非法技能、目标、随机选择、资源耗尽、控制与离场、跨波及贪饕 14 项。专项探索在授盾补丁前执行，补丁后重跑完整单测与浏览器。以上均为本机结果。
- 浏览器 10 项通过，含角色资源、共享行动条、技能内部选择、历史检查点、逐击诊断、双波及导入导出。截图见 [队伍](verification/elation-party.png) 与 [灰条](verification/elation-recovery.png)。
- 旧录像分支回归保留 Archer 小伊卡 1 点差异，未调容差。遐蝶和流萤找到兼容分支，各有一项证据不足。黄泉找到完整见证，未穷举。命令与数量见验证日志。
- 仍需核对段内动态计点、返还取整、盲盒权重与续射、同光锥接管、护盾刷新、负债濒死截断、群攻中断范围及同刻优先级。见 [待证问题](unresolved-questions.md) 和 [31 张观测卡](video-validation-pending.md)。功能测试未证明所有组合或概率与实机相同。

## 提交与恢复

基线 0d0a0b0。以下列出至浏览器验收的本地提交。含本报告的完整列表用 git log --reverse --oneline 0d0a0b0..HEAD 获取。下一轮从 [交接](handoff.md) 进入。

```
a229fdf fix(scenario): apply confirmed elation party positions
9c1e63b docs(scenario-e): verify Pam King AI transitions
91d5f16 feat(ui): index offline Scenario E portraits, skills and enemy art
a682b97 feat(runtime): support compound performances and shared elation resources
f2b69e7 feat(equipment): bind elation loadout effects
84ea604 feat(profiles): compose the four elation party members and handle empty targets
4321c02 feat(enemies): model the node-three opening wave
ad3d0f8 feat(enemies): implement Pam King phases, helpers and per-target labor damage
95932d0 feat(scenario): integrate node three with shared Aha and two-wave replay
a7f2863 docs(scenario-e): persist mechanics evidence and two-wave recovery checkpoint
cb7239f fix(pearl): unify permanent echo awards and isolate temporary stacks
e854ea0 test(elation): verify shared Aha gauge and cycle ordering
3fb5778 docs(scenario-e): record level-three Gluttony recovery and suppression ruling
b3b5afd feat(battle): resolve final-phase recovery, capped erosion and allied damage debt
b291700 feat(ui): project recovery threshold and Elation resources with browser replay coverage
b8f5f77 feat(battle): parameterize three Gluttony tiers and separate credited damage from HP loss
a9f656d fix(battle): settle recovery on shared HP owners and propagate credited damage
eb86688 test(elation): reject illegal casts and verify performer eligibility across waves
ce5fca9 fix(aha): share wish limit across allied healing and shield grants
bfaefb9 test(ui): inspect Elation performance history and document video checks
```
