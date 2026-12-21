# Phase 5.2 · Profile 正确性审计与收尾

本轮使用 `TurnBasedGameData` 4.7.0 `957e082a26122ad5a9f41d7b7746a363c7fcef25` 和 HSR-Database `7c14aacfafed74592ecb6cef682a8bbc35a8071c`。规则身份为 `endgame-node-4/stable-av-1/portable-1`，便携 Replay 仍为 Schema 4。历史验收基线为 `9986eb7`，对应 `endgame-node-3`。

## 死龙可用性补正

`endgame-node-5` 更正了下文 `endgame-node-4` 对爪痕的生命值门控。相同的上游版本中，`Config/ConfigCharacter/Servant/Servant_CastoriceServant_00_Config.json` 54–75 行以 `Disable` 决定 `Skill01` 的可见性。`Config/ConfigAbility/Servant/Servant_CastoriceServant_00_Ability.json` 7004–7144 行的 `BPCost_3` 仍把 `ControlSkill02` 映射到喷吐。25% 阈值用于预备主动引爆，前两回合的起手与连喷续选均可在此血量选择爪痕。

寿命 Modifier 移除时添加 `TiggerKiller`，进而禁用 `ControlSkill01`。第三回合起手仅提供一次手动喷吐，后续按上游的自动连喷路径消散。目标全部耗尽时仍完成该次连喷的耗血与消散。相关链路见 Ability 配置 630–652、5801–5820、5959–5998、7146–7164、8121–8144 和 8357–8379 行。爪痕按 `Skill01_Phase02` 的 `BP_OneMore_Clean` 收束攻击并结束回合。

```sh
pnpm build:headless
node scripts/verification/compare-phase-five-rules.mjs dist/phase5-2/phase5-1-headless dist/phase5-1/final-boundaries/replay.json dist/phase5-2/netherwing-correction
pnpm battle verify dist/phase5-2/netherwing-correction/reapplied-replay.json
```

归档构建严格重现原版两波 0T。新版接受第 10 条操作在 `8,500 / 34,000 HP` 使用爪痕，保留第 16 条首喷和第 17 条终结技预约，并自动结算原第 18–20 条续喷。第 55 条预约风堇终结技时发生新的分歧，至此共重投 51 条输入。累计 `168.47558031463657 AV`，已清一波，第二波仍在第 0 轮。原轴第 74 条爪痕尚未到达。

原轴与新版在开场长夜自动选敌时即出现随机序列差异。第二波累计 `156.37140637140638 AV` 的「将生者掀入死水」在原轴两次命中小伊卡，为风堇转入约 `17.91591` 能量。新版两次命中昔涟。风堇在第 55 条操作处为 `137.467431425 / 140` 能量。新版合法前缀已通过 CLI 严格重建，Replay、操作轴和差分保存在 `dist/phase5-2/netherwing-correction`。

按维护者指定，将第 55 条风堇终结技预约移至同一回合小伊卡攻击完成后，累计 AV 仍为 `168.47558031463657`。这次预约成功，第 74 条爪痕也成功重投。新版接着停在第 78 条，昔涟强化普攻的原目标为第 2 批第 5 槽「征服或被征服」，此时的合法目标为蛮神和第 3 批第 2 槽的征服单位。累计 `229.39825456028277 AV`，已清一波，第二波仍在第 0 轮。改轴前缀已严格重建。

```sh
node scripts/verification/compare-phase-five-rules.mjs dist/phase5-2/phase5-1-headless dist/phase5-1/final-boundaries/replay.json dist/phase5-2/netherwing-correction/retimed --delay-hyacine-ultimate
pnpm battle verify dist/phase5-2/netherwing-correction/retimed/reapplied-replay.json
```

继续按实机差异调整第二波的两次主目标。原第 75 条长夜强化忆灵技和第 78 条昔涟强化普攻均改选蛮神，保留第 55 条风堇终结技的后移。新版两波胜利，`cycle: 0`，累计 `242.02330027395683 AV`，第二波 `148.7832070338636 AV`。战斗在第七代死龙行动前已结束，原第 89–92 条无需提交。通关 Replay 已通过 CLI 严格重建。

```sh
node scripts/verification/compare-phase-five-rules.mjs dist/phase5-2/phase5-1-headless dist/phase5-1/final-boundaries/replay.json dist/phase5-2/netherwing-correction/retargeted --delay-hyacine-ultimate --target-nikadory
pnpm battle verify dist/phase5-2/netherwing-correction/retargeted/reapplied-replay.json
```

## 专项修复

- 长夜的普通忆灵技在 Runtime 读取有效标记、敌方阵型和生效的优先级。维护者确认，长夜月未普攻且场上只有两只精英敌人时，普通忆灵技始终选择右侧。常规分支直接结算自动目标，强化忆灵技沿用其自身选敌流程。配置引用、候选与随机读数的待验项见[长夜专项调查](../../investigations/phase-five-two-evernight-ai.md)。
- 死龙喷吐后可在生命值严格高于 25%、寿命有效且存在合法敌人时用爪痕退出。`Skill01_Phase02` 在出伤前执行 `BP_OneMore_Clean`，伤害为以召唤者生命上限计算的量子群攻，并正常削韧。连喷的 `UseSkillOneMore` 显式跳过攻击结算。维护者确认风堇 E1 只在爪痕结束后治疗一次。Runtime 复用同一攻击 ID，继续喷吐和爪痕共同结算攻击后事件，期间预约的终结技等待合法边界。
- 死龙在不高于 25% 时仍可继续普通焰息，该次开始时预备主动引爆。期间生命恢复到阈值以上会清除预备状态。普通清波或首领阶段耗尽可结束喷吐段，寿命到期和受到致死伤害保留各自的消散入口。证据为 `Config/ConfigAbility/Servant/Servant_CastoriceServant_00_Ability.json` 118–307、5310–5430、7146–7285、7380–7415、7703–7792、7851–7874、8357–8417 行，以及 `Config/ConfigCharacter/Servant/Servant_CastoriceServant_00_Config.json` 的 Skill01 绑定和 Skill02 参数索引 4（54–75、787–792 行）。原生独立技能栏的低血按钮逻辑仍待实机覆盖。本轮的阈值门控适用于连喷的后续技能。

## 审计入口

| 范围 | 当前证据 |
| --- | --- |
| 角色、召唤物和阿哈 | [角色覆盖矩阵](audits/phase-five-two-characters.md) |
| 光锥和遗器 | [装备覆盖矩阵](audits/phase-five-two-equipment.md) |
| 敌人、关卡、战斗事件 | [敌方与关卡覆盖矩阵](audits/phase-five-two-encounters.md) |
| 实现与审计流程 | [Profile 开发指南](../../profile-development.md) |

## 历史基线及跨版本重投

保留 `dist/phase5-1/final-boundaries` 的原始文件。匹配构建已严格重建 92 条输入，两波胜利、第 0 轮、累计 242.02330027395683 AV。匹配的 Headless 构建已另存 `dist/phase5-2/phase5-1-headless`。若本机副本缺失，可在独立检出目录构建 `9986eb7` 后，把它的 `dist/headless` 作为以下脚本的第一个参数。

| 保留文件 | SHA-256 |
| --- | --- |
| `replay.json` | `d3016eb36c49ed26f1fbb561643605dd308a4d633f3080e49c113453deb95d8d` |
| `operation-axis.txt` | `cda77589c8ee7932d7509bc7c668ae51eb9608ae4cce5449837cff8af5dc592a` |
| `actual-targets.md` | `33ecd86369512da912f80820a31f0e569fb89481f9b20bab434bf85cd03f1a5a` |
| `report.json` | `8f59f82ad812fd11be3d32b25d7db0c7c289474ac4ac80d929a0ae6f2ebec073` |
| `stability.json` | `f10bba2056a2fbcd34499a8031037116d58820a698ef061d5da09b6b5c74beae` |

```sh
pnpm build:headless
node scripts/verification/compare-phase-five-rules.mjs dist/phase5-2/phase5-1-headless dist/phase5-1/final-boundaries/replay.json dist/phase5-2/compare
```

源序列中的两个旧「结束焰息」操作按窗口语义映射为 `claw`，在新规则实际提供该选项时才提交。原序列前 9 个输入匹配。第一波开场时，普通忆灵技目标由天谴先锋改为吞神子嗣。第 10 个旧输入在 AV 46.6200 尝试让第一代死龙收尾。此时死龙为 `8,500 / 34,000 HP`，恰好 25%，只可继续焰息。`comparison.json` 记录源输入位置、迁移状态、生命值、自动目标、伤害、攻击结束及行动事件的首次分歧。`reapplied-replay.json` 和 `reapplied-axis.txt` 保留合法重投前缀。

## 限时补搜与复现

最终构建固定原开场和种子 1，用 150 秒、10,000 节点、20,000 分支和深度 340 的预算补搜。实际探索 584 节点、584 分支，无不支持诊断，预算内取得两波 **1T**。第二波用时 150.4709741491 AV，超过该波 0T 阈值约 0.471 AV。累计 235.3680261127 AV，104 条输入。阶段中间构建的 90 秒补搜也到达同一结果。Phase 5.1 的实机 0T 继续对应其历史规则和 Replay。

最终产物位于 `dist/phase5-2/final`。`replay.json`、`operation-axis.txt`、`actual-targets.md` 保存可重建路线和实际命中。`report.json`、`independent-verification.json` 保存返回结果和预算。检查点需用对应配置、规则和采样策略恢复。配装与 Replay 留在本地 `dist`，仓库提交保存公开的机制证据、命令及结果摘要。

CLI 已严格复验新版 Replay。Chromium 导入了 161 个观察节点，播放后在第 160 个索引确认第二波第二阶段胜利，结束窗口没有可提交输入或页面错误。本机一次 Headless 严格重建耗时旧轴 29.39 秒、新轴 36.05 秒，两条路线分别执行 60,104 和 68,037 ticks。新轴更长，单次耗时含宿主负载，因此这组数据只用于记录此次验收。

另在同一本机进程测量六预设中的记忆队与漆黑残响组合。从当前合成策略走完并严格重播，旧版共 56.11 秒、56,465 ticks、109 条输入，新版共 71.34 秒、69,762 ticks、120 条输入。按 ticks 归一化的总耗时增加约 3%。保留完整两阶段回放和原断言，将该用例的 CI 超时上限由 60 秒增至 120 秒，覆盖本机负载下的完整运行。

```sh
pnpm battle solve dist/phase5-1/configuration.json --options dist/phase5-2/final-search.options.json --out dist/phase5-2/rerun
pnpm battle verify dist/phase5-2/final/replay.json
node scripts/verification/compare-phase-five-rules.mjs dist/phase5-2/phase5-1-headless dist/phase5-1/final-boundaries/replay.json dist/phase5-2/compare dist/phase5-2/final/replay.json
```

搜索选项使用 `targetCycle: 0`、`searchOpening: false`、`searchSeed: 931567`、`strategy: hybrid`、`sample: boundaries`、`frontier: 32`、`prefixBytes: 12000000`、`rolloutCount: 12`。`stabilitySeeds` 为 `[2,3,5]`，CLI 只在达到搜索目标时产出这三份稳定性检查。本次 1T 由同版本、同种子严格独立重建。

## Phase 1–5 交接

| 阶段 | 已交付能力 |
| --- | --- |
| [Phase 1](phase-one.md) | 规范养成、实例化、实际技能等级、装备门控和本地 Enka 导入。 |
| [Phase 2](phase-two.md) | 敌方发生位置与行为分离、四个节点、关卡与波次目录及通用装配。 |
| [Phase 3](phase-three.md) | 共用 Runtime、单节点结果、研究预设适配及仓库审计。 |
| [Phase 4](phase-four-remediation.md) | 自由配置、手动战斗、严格 Replay、实际目标与伤害检查点。 |
| [Phase 5](phase-five-one.md) | CLI 与 Web Worker 有限预算求解、可读操作轴、独立重建和维护者实机 0T 验收。 |

当前支持上限及需要实机补证的情形见覆盖矩阵。规范配装和历史原件保留在本地 `dist`，若接手使用其他检出目录，请先复制这些原始产物或沿 [Phase 5.1 保存路径](phase-five-one.md) 找到本地归档。下一阶段从 [Phase 6 扩充入口](handoff.md#phase-6-扩充入口) 开始。工作计划与实机裁定记录见 [Phase 5.2 计划](https://chatgpt.com/space/page_5e5af80bfb308191bd2ff546c91fcd58)。
