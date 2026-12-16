# Scenario D · 漆黑残响 12 下

**当前 acheron-3** 的 [新见证](../architecture-correctness-hardening/verification/acheron-3-witness.json) 通过全部 325 项约束。以下结果保留 acheron-2 历史版本。

**两波共同见证已通过。** [witness.json](video-verification/witness.json) 在同一条合法路径上通过 325 项约束并获胜。用 [复现命令](handoff.md) 独立加载后，完整事件轨迹及最终状态哈希一致。录像第 26881 帧结束战斗，本次消耗 4 轮。第 27121 帧的 3 轮为历史最佳。

参见 [计划](PLANS.md)、[进度](progress.md)、[裁定](decisions.md)、[待确认](unresolved-questions.md)、[验证](validation-log.md)、[交接](handoff.md)。

2026-12-15 基线 main 7e570310e5184621abde1b10612b192c03c2d84e，干净。4.7.0 TurnBasedGameData 957e082a26122ad5a9f41d7b7746a363c7fcef25，Audit f94da7eecc63deff048f51f92fe8029df119812d，Database checkout a577af4478d053fa1b71134076ffb5e4345e5b92。实际提取锁定 Database 7c14aacfafed74592ecb6cef682a8bbc35a8071c，对生成物执行 --check 已通过。
静态输入 static/acheron-team-config.json SHA256 cb781737efa651f05c6ff4e15f87a78ff5182c16c785f9f8a70d8c94b6f97b59。仅提取四名实际角色，不提交原始文件、视频、抽帧或完整搜索缓存。

## 交付清单

1. **数据来源**　[提取锁](../../../scripts/acheron.lock.json) 和 [场景数据](../../../src/battle/data/acheron-moc.json)。混沌回忆 1037 / 5612 / 30127122，等级 95、精英组 167，场地 30150。开战按灵砂 → 花火 → 黄泉，黄泉攻击进场。四人 80 级，缺省普通星魂按 E0，奇缘独立。见下表。
2. **角色**　[黄泉](mechanics/acheron.md) 记录行动去重、残梦与多段终结技。[千冶·刃](mechanics/blade.md) 记录结界、储能和充能。[灵砂与浮元](mechanics/lingsha.md) 记录独立召唤、治疗、驱散和转波。
3. **复用与配装**　沿用 [强化花火](mechanics/sparkle.md) 和 21018，修正光环子状态及新目标的负面施加。各光锥与套装的任务、动态参数、替换及其他持有人验证见 [装备](mechanics/equipment.md)。
4. **两波**　[第一波](mechanics/first-wave.md) 为 4013010 与 5023020。[第二波](mechanics/hearse.md) 由 4014020 控制。沿用 30150，场地伤害不触发攻击扣甲。
5. **关联 HP**　[实体关系表](mechanics/hearse.md)。天谴之矛与蛮神共享每阶段 15502606.542 HP。征服单位独立生命、无自然行动。击杀扣 13.5%，独立于直接伤害计入总伤，阶段不继承溢出。吸收走单独分支。
6. **额外战技**　[原生任务与支付](mechanics/blade.md)。按额外回合调度，同窗终结技按入队顺序，复检后自动施放。按战技并兼具追击和追击伤害身份，免战技点，基础回能 30 + 25。
7. **架构**　[共享契约](../../design/battle-runtime.md) 分离支付、调度、攻击和伤害分类。普通召唤物可独立占用行动条，关联实体可单独设置选敌和位置。状态、有效 HP、资源和因果关系进入事件及 Inspector。
8. **解耦**　角色 Profile 处理技能，装备按持有人装配。仇恨、HP 同步、攻击收束、按目标结算治疗等由共享层处理。敌方 AI 与战甲、征服写入敌方 Profile。操作、观察与排序提示仅在录像验收脚本读取。
9. **录像**　[原始证据与说明](video-verification/README.md)、[动作](video-verification/actions.json)、[观测](video-verification/observations.json)、[可见随机结果](video-verification/random.json)、[逐项检查](video-verification/matrix.md)。
10. **搜索**　[报告](video-verification/report.json) 与 [恢复流程](handoff.md)。按合法选项深度优先搜索，7 次尝试、6 次提前排除、1265 个前沿前缀。244 个操作窗口，1236 个回放输入。1183 次随机决策中暴击 894 次、其他 289 次。未穷举，未推断唯一随机序列。
11. **共同见证**　全部 325 项同一路径相容。按比较方式分为精确一致 79、显示精度一致 246、使用批准容差 0。仅局部相容 0，不一致 0，已编码约束中证据不足 0。另有第二刀一处暴击标志遮挡，保留 null，未对该项断言。自动动作按可见子序列验证。录像未逐帧逐像素比较。
12. **差异**　[最早偏差与修复过程](video-verification/prefix.md) 包括跨段死亡、治疗属性、战甲附伤、蓄力后 AV、关联扣血、煞火刷新、四相返还和首领存活显示。当前矩阵无剩余偏差。
13. **回归**　[旧场景基线与迁移](mechanics/regression.md) 和 [四场景结果](validation-log.md)。旧弓队仍有 1 项不一致。
14. **UI**　[四张截图、资源来源及浏览器步骤](mechanics/ui.md)。复用既有布局与回退图标，网页功能回放与录像路径分开核验。
15. **CI**　[验证日志](validation-log.md)。55 个测试文件、529 项通过，Playwright 8 项通过。工作流增加功能与严格录像验收。
16. **清理**　统一伤害总数计算入口，增量读取历史。保留旧基线逐项校验和版本保护。无原始配置、视频、截帧缓存、搜索前沿、临时调试脚本进入交付文件。现有 Vite 包体告警、未覆盖机制与旧录像差异仍保留。
17. **未决**　[后续验证](unresolved-questions.md)。首大回满候选现已否定，单空位选边及濒死手选仍为解释性假设。
18. **提交**　共 13 个本地提交，未 push。见下方清单。

|角色|普攻 / 战技 / 终结技 / 天赋|光锥及叠影|特殊项|
|---|---|---|---|
|黄泉|1 / 10 / 10 / 10|21044 × 3|奇缘 130801|
|花火|3 / 10 / 10 / 10|21018 × 1|强化版本 1|
|千冶·刃|2 / 10 / 10 / 10|22000 × 5|无额外字段|
|灵砂|4 / 9 / 9 / 8|21021 × 1|无额外字段|

## 两波结果

第一波 251.525459 AV 转场，首波敌人清空。第二波秘技前四人 HP 2868 / 4259 / 2304 / 3722，残梦 6、充能 6、浮元 5。最终 566.761688 AV 胜利，首领第二阶段 HP 归零，四人 HP 2242 / 3485 / 2481 / 2971，残梦 3、充能 1、浮元 4、战技点 7。独立种子功能回放用 207 个输入，733.589573 AV 获胜。

## 本轮提交（按依赖顺序）

- `ef7ac83 build(data): extract locked Acheron builds and two-wave encounter data`
- `5df0f64 feat(battle): support independent action identities and linked HP lifecycles`
- `3bf8ba7 feat(acheron): model Slashed Dream and multi-stage ultimate attacks`
- `2870b1b feat(blade): schedule automatic skills with follow-up damage semantics`
- `561dcb2 feat(battle): apply equipment effects and track Sparkle aura recipients`
- `6ed6e85 feat(lingsha): implement Fuyuan turns and emergency healing`
- `8c102df feat(enemies): model threat, armor and devouring in the first wave`
- `8a43aac feat(enemies): link Nikadory phases and conquest summons to Hearse`
- `207ea5e feat(scenario): register the two-wave Acheron encounter and opening`
- `112203d feat(ui): display summons, special resources and action identities`
- `b48ac80 feat(replay): search and verify the two-wave Acheron recording`
- `ce9f2b5 ci: verify Acheron replays and allow for slower regression runners`
- 本文所在提交 `docs(scenario): document the Acheron investigation and validation results`
