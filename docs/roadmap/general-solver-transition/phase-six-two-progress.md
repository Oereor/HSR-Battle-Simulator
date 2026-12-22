# Phase 6.2 · 既有角色机制进度

实施从 `4dc6bdecfddb53d83a72b703bc1a618607197dc2` 开始。基线规则为 `endgame-node-7/stable-av-1/portable-1`，Portable Replay 使用 Schema 4。锁定上游为 TurnBasedGameData `957e082a26122ad5a9f41d7b7746a363c7fcef25`（4.7.0）和 HSR-Database `7c14aacfafed74592ecb6cef682a8bbc35a8071c`。开始前模拟器工作树干净，两份锁定提交均在本地可用。

[实施计划](phase-six-two-plan.md)给出批次依赖。表中的支持范围取自基线注册表。各条缺口的原始证据及分档状态由链接中的审计承接。

| 审计 | 角色形态及基线支持范围 | Phase 6.2 进度 |
| --- | --- | --- |
| [A](audits/phase-six-one-characters-a.md) | Archer E0–E1、加强花火 E0、刻律德菈 E0 | 核对战技点和替代支付、资源上限、军功与复制。嵌套攻击目标和军功附伤的濒死目标资格沿审计证据复核。 |
| [A](audits/phase-six-one-characters-a.md) | 风堇 E0–E2、遐蝶 E0、长夜月 E0–E2 | 核对召唤代次、动态继承、生命资源、治疗与忆质账本。 |
| [B](audits/phase-six-one-characters-b.md) | 昔涟 E0 | 核对追忆、首次终结技、花与箭、德谬歌及已注册角色的专属诗歌。 |
| [B](audits/phase-six-one-characters-b.md) | 加强流萤 E0–E1、大丽花 E0、忘归人 E0 | 核对真实击杀和两类韧性，复核额外回合门控、多目标增益及超击破归属。 |
| [C](audits/phase-six-one-characters-c.md) | 灵砂 E0 | 核对浮元的攻击、治疗及额外回合与击破语义。 |
| [C](audits/phase-six-one-characters-c.md) | 银狼 LV.999、火花、真珠、星神★阿哈均为 E0–E2 | 核对有效笑点、独立累计、免死预算、增伤次数、全弱点和相变负债。 |
| [D](audits/phase-six-one-characters-d.md) | 开拓者·同谐 E0–E6 | 保留已开放档位并纳入组合回归。 |
| [D](audits/phase-six-one-characters-d.md) | 黄泉 E0、千冶·刃 E0 | 优先确认附加攻击分类、目标属性及真实施放语义，再接入高星魂。 |

## 共享攻击分类证据

- 黄泉 `Avatar_Acheron_00_Ability.json:9508–9598` 为 `Normal` 和 `BPSkill` 增加 `Ultra` 资格。E6 通过 `ByAttackType Ultra` 计算抗性穿透，E4 的易伤也按该条件结算（同文件 9461–9481）。
- 千冶·刃 `Avatar_MortenaxBlade_00_Ability.json:4838–4879,7039–7189` 在我方角色实际对敌施放终结技时，将该技能的 `Ultra` 攻击兼视为 `Insert`。忆灵使用单独的光环分支，可获得已有追加攻击的伤害加成。上述行为均需分别验证攻击及伤害资格、技能施放、次级结算与实际行动类型。

本阶段公开档位以实现、正式组装和回归结果为准。未确认的规则记录最小区分场景及维护者裁定。装备 Q2 继续由[维护者问题](maintainer-questions.md)追踪。

## 维护者裁定

| 角色 | 结论 | 回归 |
| --- | --- | --- |
| 加强流萤 E2 | 强化攻击单独打破忘归人的虚韧性也可预约额外回合。 | [流萤测试](../../../tests/unit/firefly.test.ts)覆盖只有虚韧破裂、无死亡及前后档位。 |
| 加强花火 E6 | 终结技选剩余持续时间最长的梦游鱼，按花火当前暴伤重算，所有目标获得完整时长。 | [战技点与军功回归](../../../tests/unit/phase-six-two-skill-points.test.ts)覆盖不同快照和剩余时长、原持有者刷新与光环不叠加。 |
| Archer E6 | 自然回合开始恢复 1 点战技点。独立额外回合无此返还。 | [战技点与军功回归](../../../tests/unit/phase-six-two-skill-points.test.ts)比较自然和额外回合的账本。 |
| 灵砂 E1 | 单独打破忘归人的虚韧性时也施加减防，当次虚韧击破伤害享受该减防。 | [灵砂回归](../../../tests/lingsha.test.ts)分别检查普通命中与虚韧击破当次使用的减防。 |
| 忘归人 E2 | 单独打破忘归人的虚韧性时恢复 3 点能量。 | [忘归人回归](../../../tests/unit/fugue.test.ts)对照真实和虚韧性两条结算事实。 |
| 大丽花 E1 | 共舞者的固定削韧可以扣除已破真实韧性目标的剩余虚韧性。 | [大丽花回归](../../../tests/unit/dahlia.test.ts)验证固定削韧独立计入攻击及虚韧破裂。 |
| 长夜月 E6 | 以施放忆灵技时实际支付的全部忆质为退款基数。 | [长夜月回归](../../../tests/unit/evernight-eidolons.test.ts)在伤害段注入独立忆质收入，分别核对支付、退款和自爆。 |
| 真珠 E1 | 共享复苏额度按目标实际受到致命命中的先后顺序消耗。 | [真珠回归](../../../tests/unit/pearl-eidolons.test.ts)以两段攻击和反站位目标顺序检查最后一次复苏。 |

## 正式战斗

四支队伍均为全 E6，以种子 1 在正式 Stage Catalog 合法清完两波。下列 Replay 保存在本地 `dist/phase-six-two`。每份分别通过独立进程 `pnpm battle verify`，结果为 `verified: true`，规则身份为 `endgame-node-8/stable-av-1/portable-1`，Schema 为 4。[正式组合回归](../../../tests/integration/phase-six-two.test.ts)

| 阵容 | Stage | 周期 | AV | 输入 / 随机抽样 | Replay 文件 |
| --- | --- | --- | --- | --- | --- |
| 加强流萤、大丽花、忘归人、开拓者·同谐 | 30127121 | 0 | 146.05246 | 38 / 174 | `representative-break-victory.json` |
| 黄泉、加强花火、千冶·刃、灵砂 | 30127122 | 0 | 219.70539 | 70 / 488 | `representative-acheron-victory.json` |
| 开拓者·记忆、遐蝶、长夜月、风堇 | 30127122 | 1 | 248.86274 | 48 / 511 | `representative-remembrance-victory.json` |
| 银狼 LV.999、火花、星神★阿哈、真珠 | 30127123 | 0 | 102.06558 | 41 / 1619 | `representative-elation-victory.json` |

## 正式支持矩阵

以下 18 个既有形态的正式上限均为 E6。同谐开拓者沿用原实现。开拓者·记忆、加强希儿和加强瓦尔特仍支持 E0–E6。正式矩阵覆盖包括记忆开拓者双 ID 在内的 22 个注册条目，逐档经 `assemble` 装配。

| 角色 | 本阶段补齐或复核 | 实现与验证 |
| --- | --- | --- |
| Archer | 连发支付和伤害、弹药与自然回合回点 | [Profile](../../../src/battle/profiles/allies/archer.ts) · [战技点回归](../../../tests/unit/phase-six-two-skill-points.test.ts) |
| 加强花火 | 谜诡、溢出、伤害属性和梦游鱼传播 | [Profile](../../../src/battle/profiles/allies/sparkle.ts) · [战技点回归](../../../tests/unit/phase-six-two-skill-points.test.ts) |
| 刻律德菈 | 军功、复制、附伤、跨目标增益及专属诗歌 | [Profile](../../../src/battle/profiles/allies/cerydra.ts) · [战技点回归](../../../tests/unit/phase-six-two-skill-points.test.ts) |
| 风堇 | 治疗、小伊卡、高档速度转暴伤与穿透 | [Profile](../../../src/battle/profiles/allies/hyacine.ts) · [星魂回归](../../../tests/unit/hyacine-eidolons.test.ts) |
| 遐蝶 | 死龙调度、生命资源、伤害门槛、无视弱点和两类引爆 | [Profile](../../../src/battle/profiles/allies/castorice.ts) · [角色回归](../../../tests/unit/castorice-profile.test.ts) |
| 长夜月 | 代次状态、转化系数、全场属性、实付余额和单次退款 | [Profile](../../../src/battle/profiles/allies/evernight.ts) · [星魂回归](../../../tests/unit/evernight-eidolons.test.ts) |
| 昔涟 | 追忆、赠诗、首大、弹射与减防。补齐刻律德菈及双 ID 记忆开拓者的专属诗歌 | [Profile](../../../src/battle/profiles/allies/cyrene.ts) · [角色回归](../../../tests/unit/cyrene-profile.test.ts) |
| 黄泉 | 逐目标暴击、残梦、附加终结技伤害资格、穿透和剩余星魂 | [Profile](../../../src/battle/profiles/allies/acheron.ts) · [星魂回归](../../../tests/unit/phase-six-two-acheron.test.ts) |
| 千冶·刃 | 结界光环与倒计时、对敌终结技兼具追加资格、受伤充能与回合门控 | [Profile](../../../src/battle/profiles/allies/mortenax-blade.ts) · [角色回归](../../../tests/mortenax-blade.test.ts) |
| 灵砂 | 浮元治疗目标、减防窗口及弹射。待结败目标的直接击破沿用窄伤害修正 | [Profile](../../../src/battle/profiles/allies/lingsha.ts) · [角色回归](../../../tests/lingsha.test.ts) |
| 加强流萤 | 真实击杀、阶段耗尽及两类破韧预约额外回合，火穿和击破效率 | [Profile](../../../src/battle/profiles/allies/firefly.ts) · [角色回归](../../../tests/unit/firefly.test.ts) |
| 大丽花 | 共舞者固定削韧和重置、超击破、败谢、追击与拉条 | [Profile](../../../src/battle/profiles/allies/dahlia.ts) · [角色回归](../../../tests/unit/dahlia.test.ts) |
| 忘归人 | 狐祈效率及全体覆盖、破韧回能、击破增伤、终结技拉条 | [Profile](../../../src/battle/profiles/allies/fugue.ts) · [角色回归](../../../tests/unit/fugue.test.ts) |
| 开拓者·同谐 | 既有 E0–E6 和击破队组合回归 | [Profile](../../../src/battle/profiles/allies/harmony-trailblazer.ts) · [角色回归](../../../tests/unit/harmony-trailblazer.test.ts) |
| 银狼 LV.999 | 已提交笑点独立累计、逐段有效笑点、全属性弱点和底抗、盲盒派生等级 | [Profile](../../../src/battle/profiles/allies/silver-wolf-lv999.ts) · [星魂回归](../../../tests/unit/silver-wolf-eidolons.test.ts) |
| 火花 | 欢愉度作用时点、首段采样与最多 40 次后续弹射 | [Profile](../../../src/battle/profiles/allies/sparxie.ts) · [角色回归](../../../tests/unit/sparxie.test.ts) |
| 真珠 | 共享复苏次序、逐段抵御额度、附伤与强化普攻两种底本归属 | [Profile](../../../src/battle/profiles/allies/pearl.ts) · [星魂回归](../../../tests/unit/pearl-eidolons.test.ts) |
| 星神★阿哈 | 独立中立实体、首大笑点、普通相变继承比例、共享生命池和 E6 负债下限 | [Profile](../../../src/battle/profiles/allies/aeon-aha.ts) · [角色回归](../../../tests/unit/aeon-aha.test.ts) |

## 研究与支持边界

- 大丽花固定削韧以原始韧性计。锁定 `Avatar_Constance_00_Ability.json:3618–3710,3729–3890` 的范围为展示值 10 至 300，运行时使用 30 至 900。相变恢复后清理原目标与共享生命子体的本次资格。
- 银狼 E2 以实际提交的 `CurrentSpecialSP + CurExtraSpecialSP` 增量累积。额外回合开始扣阈值。参考锁定 `Avatar_SilverWolf999_00_Ability.json:7605–7690,12232–12561`。
- 真珠抵御定义见锁定 `TextMapCHS.json` 记录 `6815859176818038052`。抵御预算和复活次数分别记账，同批处理以实际命中顺序提交。强化普攻附伤参数与攻击者、属性读取者的区别来自 `Avatar_Pearl_00_Ability.json:461–541,853–938`。
- 星神★阿哈的普通相变继承读取负债比例乘保持系数并受上限限制。锁定 `Avatar_Nihilux_10_Ability.json:4387–4452,4681–4744` 区分普通相变和独立多血条原语。正式 Stage Catalog 的 22 个敌方定义未绑定原生 `ForPluralityHP` 分支使用的多层模板。
- 审计保留了原生时序的待证边界，包括 Archer 嵌套行动目标标记、刻律德菈军功附伤对短暂 Limbo 的资格及部分忆灵动态属性取样。刻律德菈附伤对已实际死亡目标的既有裁定继续适用。现有实机场景和区分方案见[审计 A](audits/phase-six-one-characters-a.md)及[忆灵机制研究](../../investigations/memosprite-mechanics/README.md)。
- 装备 Q2 的异叠影诊断继续适用。历史 Replay 使用各自对应规则的构建。这里的星魂范围以锁定配置、维护者裁定、自动回归和正式 Replay 复验为依据。

## 本地工程验收

- TypeScript、Svelte 和 ESLint 检查通过。
- 架构检查无违规边或未解析导入。游戏数据 4.7.0 的锁定摘要、关卡、敌方注册和资产检查通过。
- Headless 和 UI 生产构建通过。Chromium smoke 测试 7 项通过。
- `pnpm test --maxWorkers=2` 通过全部 103 个测试文件、1,359 项测试，覆盖原有六场景和装备叠影回归。默认并发在本机有 6 项超时，以两个 worker 复跑完整测试集，保留原断言和超时设置。
- `examples/basic-damage.json`、`examples/additional-damage.json`、`examples/bleed.json` 均通过伤害 CLI。
