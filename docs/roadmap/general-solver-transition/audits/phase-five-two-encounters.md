# Phase 5.2 敌方、关卡及事件审计

基线为 HSR-Battle-Simulator `9986eb7`。上游为 TurnBasedGameData `957e082a26122ad5a9f41d7b7746a363c7fcef25`（4.7.0），面板继承沿用 HSR-Database `7c14aacfafed74592ecb6cef682a8bbc35a8071c`。生成器通过数据库解析模板、变体、难度、精英组、技能覆盖和召唤继承，再输出关卡 occurrence。共享血池仍以显式主从关系表达。以下表格中的 Excel 指针可在生成的 `src/battle/data/stage-manifest.json` 的 `source` 字段复核。

注册表、四个关卡的 occurrence 和旧清单各覆盖同一组 22 个 MonsterID。六个验收预设复用这四个关卡。预设的研究停止点、目录的单节点目标以及实机的整层星数规则各有独立用途，一并列入关卡矩阵。

## 关卡与事件

| 关卡或事件 | 核对范围和来源 | 测试及支持边界 |
| --- | --- | --- |
| 30126122 · 1036 第 12 层第 2 节点 | StageConfig `/6747`，ChallengeMazeConfig `/626`，EliteGroup `/139`。两波先天马、狮鹫及其铁鹰，再亚婆离及胚芽。普通入口为两波目标，目录返回 `STAGE_MECHANISM` 部分支持。 | `stage-manifest`、`stage-assembly`、`fallen-profile`。Archer 预设首波结束、记忆预设二阶段入场结束均为研究边界。亚婆离二阶段持续战斗仍不支持。 |
| 30127121 · 1037 第 12 层第 1 节点 | StageConfig `/6771`，ChallengeMazeConfig `/638`，EliteGroup `/141`。风化、侵蚀、复制前后均由敌方发生，战斗保留召唤者归属。 | `break-moc-data`、`black-sam`、`break-moc`。目录单节点清两波。 |
| 30127122 · 1037 第 12 层第 2 节点 | StageConfig `/6772`，EliteGroup `/142`。天谴先锋／吞神子嗣与天谴之矛／蛮神两波。阶段证据见 [Phase 5.1](../../../investigations/phase-five-one-battle-semantics.md)。 | `stage-assembly` 验证换队、波次切换和共享血池。`endgame-node-6` 另覆盖先锋裂甲击杀后的斗士随主清理和战甲回调复检。[黄泉队实验](../acheron-team-optimization.md) |
| 30127123 · 1037 第 12 层 Tierce 第 3 节点 | StageConfig `/6773`，ChallengeMazeTierce `/4`，EliteGroup `/150`。第一波两级裂变，第二波帕姆王和保姆事件，入侵和支援各自可配置。 | `stage-assembly` 覆盖无欢愉角色队伍、共享阿哈宿主和两类活动等级独立变更。整层计时、跨节点和 Tierce 星数不支持。 |
| 30149 · 记忆紊流 | MazeBuff `/2005` [5,20]，BattleEventConfig `/499`，阿哈事件 `/408` 和 `StageAbility_Elation.json#/AbilityList/5`。终结技产生笑点，跨波保留阿哈行动进度；轮次插入用固定笑点，阿哈自然行动走自己余额。 | `moc-turbulence`、`stage-assembly`。当前随机侧权重与弹射次数从上游读入。 |
| 30150 · 记忆紊流 | MazeBuff `/2027`，BattleEventConfig `/512`，`Config/ConfigAbility/BattleEvent/BattleEventAbility_2.json` 29704–30346 行。普攻增伤、按技能行为记数、15 层上限，轮次按敌方阶级随机命中。 | `break-turbulence` 和 Phase 5.1 的跨波记录。支持与参演共用阿哈实体。 |
| 20041 · 破胞分生及稳态失衡 | BattleEventConfig `/511`，亚婆离 Skill05（MonsterSkillConfig `/3032`）及 `Monster_W5_Fallen_00_Ability.json` 屏障回调。不可选、不占位，独立行动；屏障撤销或换阶段时清理。 | `fallen-profile` 覆盖两只胚芽、独立行动、屏障和固定损失。 |
| 20033 / 20032 · 帕姆会场事件 | BattleEventConfig `/406`、`/407`，BattleEventSkillConfig `/19`–`/21`。指令为中立事件，帮手为友方事件，敌方 5012120 是另一个 occurrence。 | `stage-manifest` 保存事件面板和技能，`pam-labor` 覆盖劳动结算。 |
| Tierce 贪饕入侵及支援 | `StageMonsterInvasionParam.json` 与 MazeBuff 3034011–3034013，`gluttony.ts` 维护等级与属性数组。两者等级独立，支援附在友方实体，入侵作用在第二波首领的恢复和打断。 | `stage-assembly`、`gluttony`。只覆盖目前目录的第三节点。 |

引擎将关卡组成和队伍组成分别处理。`composeStage` 校验初始 occurrence 与模板和位置，再由 `bindEnemyWave` 注册关联与宿主。切波、胜败和研究停止采用各自的运行时结果。两种关卡互换、同一关卡换队、同种敌人的独立状态及跨波注册均已有运行时测试。

## 敌方覆盖

下表的 MonsterConfig、MonsterTemplateConfig 指针按 `配置行 / 模板行` 表示。技能表的每条指针由同一 manifest 保留，Ability、AI 和 Character 均通过模板引用追踪。配置核对和测试通过只覆盖表述的行为。

| MonsterID 与单位 | 配置行 / 模板行 | 机制程序与证据 | 已知限制和测试 |
| --- | --- | --- | --- |
| 402302001 月夜天马 | 1662 / 367 | `enemies.ts`，`Monster_W4_Unicorn_00_AI` 与 Ability。量子锁定、破韧或控制打断、月印清理和组内联动。 | 实机记录覆盖历史队伍。`enemy-profiles` 涵盖印记和行动窗口；独立登场与多标记同名来源待证。 |
| 402301001 正阳狮鹫 | 1653 / 363 | `enemies.ts`，`Monster_W4_Griffin_00_AI` 与 Ability。二动、火印、首轮增援和蓄力重选。 | `enemy-registry` 验证两个同形召唤者身份和代次独立。非标准阵型的重锁处理待证。 |
| 402201001 流星铁鹰 | 1648 / 361 | `enemies.ts`，`Monster_W4_Harpy_00_AI` 与 Ability。攻击、风授队友、随所属狮鹫退场。 | `enemy-profiles` 验证退场；选风授对象及 AV 冷却的完整 AI 待证。 |
| 5034010 堕神之血•亚婆离 | 2091 / 533 | `fallen.ts`，`Monster_W5_Fallen_00_AI` 与 Ability。P1 仪式、锁韧屏障、辅助事件及 P2 恢复。 | `fallen-profile` 覆盖锁韧、固定收入和伤害溢出。P2 后续缺失，目录诊断保留。 |
| 503201002 狂兽的胚芽 | 2074 / 521 | `fallen.ts`，`Monster_W5_Witch_00_AI` 与 Ability；治疗取首领最大 HP，咬击、标记、阵亡损失见 [上游及录像核对](../../../investigations/composable-runtime/fallen-profile.md)。 | `fallen-profile`。旧验收入口保留可指定选技能的历史行为；通用入口自动选技，完整 AI 需逐分支复核。 |
| 5013010 摇滚狂徒 | 1962 / 470 | `break-wave.ts`，`Monster_W4_Claymore_02_AI` 与 Ability。左右扫击及退化、蓄力响应、加速、自身排程。 | `break-moc` 穿过关卡；死亡空位及连续控制下的完整序列待证。 |
| 4033030 黑日狮鹫 | 1780 / 402 | `break-wave.ts`，`Monster_W4_Griffin_01_AI` 与 Ability。两空位门槛、弓手派生、独立侵蚀和四段攻击。 | `stage-manifest` 确认弓手技能倍率只套一次。`break-moc`；非常规容量和控制插入待证。 |
| 403205002 黑潮朽弓 | 1744 / 385 | `break-wave.ts`、`rally.ts`，`Monster_W4_Shooter_01_Ability`，顺序表 403205001。随狮鹫攻击、施加侵蚀，无自然行动。 | `break-moc`；独立在场主动技不支持。 |
| 3024030 示死祸源：深魇蝗灾 | 1444 / 281 | `black-sam.ts`，`Monster_W3_Sam_01_AI` 与 Ability。复制、二动、进化击破、按攻击限额回复和群体计数。 | `black-sam`；四虫布局、完整伤害和燃烧边界见 [配置追踪](../../../investigations/damage-expansion/black-sam.md)。 |
| 8022012 幼蛰虫 | 2641 / 636 | `black-sam.ts`，`Monster_SW_Minion01_00_Config_SamMinion`、顺序表 802201201。天敌目标、风化、队友死亡反应与易伤。 | `black-sam`；此变体的独立自我复制不支持。 |
| 4013010 天谴先锋 | 1566 / 328 | `acheron-wave.ts`，`Monster_W4_Claymore_00_AI` 与 Ability。斗士召唤、吸收、锁韧、横扫与碎甲。 | 复用 Phase 5.1 配置与实机证据。极限阵型下的重选仍无独立实测。 |
| 4012010 天谴斗士 | 1463 / 293 | `acheron-wave.ts`，`Monster_W4_Strongman_00_AI` 与 Ability。召唤者独立、护甲、震荡及破甲伤害。 | Phase 5.1 和 `stage-assembly`；其他模板独立登场未验。 |
| 5023020 吞神子嗣 | 2052 / 513 | `acheron-wave.ts`，`Monster_W5_Eater_00_AI` 与 Ability。吞噬、惩罚、行动恢复、释放及返还。 | Phase 5.1；不同形态受害者及同时有多个吞噬者的优先级待证。 |
| 4014020 天谴之矛 | 1612 / 345 | `hearse.ts`，`Monster_W4_Hearse_00_Ability.json` 242–265、3446–3713、7611–7810 行。隐藏主池、阶段插入、四段发起者及受击者。 | `hearse`、`stage-assembly` 和 Phase 5.1。竞争反应与阶段插入的所有优先级缺少实机对照。 |
| 4014012 蛮神，疯王，纷争的化身 | 1597 / 339 | `hearse.ts`，`Monster_W4_Nikadory_00_Config_WithHearse`、`Monster_W4_Nikadory_00_AI`。共享 HP、二动后的关联行动、护甲和十段重选。 | `hearse` 验证共享 HP、重选、护甲恢复和阶段清理。代理从属队列见 Phase 5.1。 |
| 4012060 征服或被征服 | 1527 / 310 | `hearse.ts`，`Monster_W4_HearsePart_00_Config`、`Monster_W4_HearsePart_00_Ability`。绑定队伍成员、限疗、自毁、普通死亡和换阶段释放。 | `hearse` 的死亡、自毁和两阶段清理用例。无独立自然行动。 |
| 5023010 乐变化天人 | 2043 / 507 | `elation-enemies.ts`，`Monster_XP_Elite02_03_AI` 与 Ability。两动、随机命中、极乐和裂变。 | `enemy-registry` 测试末敌分裂。Skill02 协攻身份见下方偏差。 |
| 5023011 乐变化天人•始 | 2045 / 508 | 同族 Ability 的 `Deathrattle_LV1`；独立 HP、韧性、AG 与后续裂变。 | `stage-manifest` 保护继承，`enemy-registry` 检查阵亡仍可生成；异容量待证。 |
| 5023012 乐变化天人•终 | 2047 / 509 | 同族 Ability 的 `Deathrattle_LV2`；复用技能映射，死亡不再裂变。 | 目录保留变体独立技能倍率和 HP；异容量待证。 |
| 3003050 「醉于盛会的此刻」 | 1258 / 226 | `elation-enemies.ts`，`Monster_W3_Figure_01_AI_Solo` 和 Ability。按持续伤害选择技能、两类周期伤害、引爆与击破打断。 | 混合来源持续伤害是否全部结算及倍率需要单独证据，不能以关卡通关替代。 |
| 5014020 合金机铠•帕姆王 | 2021 / 496 | `pam-king.ts`，`Monster_W5_Pam_00_AI` 和 Ability。两阶段 AI、劳动、泡泡、蓄力清理、锁韧、蒸汽与会场事件。 | `pam-labor` 保护普攻真伤、战技返还、伤害与劳动时机；原生 AI 部分分支由 `check-elation-pam-ai.mjs` 校对。 |
| 5012120 「合金保姆」 | 1958 / 469 | `pam-king.ts`，`Monster_W5_PamPart_00_AI` 和 Ability。敌方交替攻击，死亡奖励与随主退场分开。 | `stage-manifest` 锁定派生面板；友方事件 20032 的独立身份已确认。 |

## 偏差与待验

- **P1 · 已修复 · 天人协攻。** Skill02 用旧快照的 Profile 字符串识别同类，正式关卡入口按 occurrence 命名，因此裂变后会漏协攻。现以实体怪物 ID 识别，检查控制、禁用和击破。锁定 Ability 248–306 行提供协攻条件，1350–1728 行提供第四组命中，4111–4338 行提供次目标与 0.35 倍辅助伤害。`enemy-registry` 验证正式绑定、候选失格、独立次目标与共享攻击边界。
- **P1 · 已修复 · 黑潮朽弓协攻与恢复。** `Monster_W4_Griffin_01_Ability.json` 3242–3312 行在宿主攻击后按弓手是否可行动决定射击或 Abort，2988–3014 行的 Abort 净化控制并退出击破。补齐请求入队及实际执行时的资格检查，使用独立的击破退出步骤。`enemy-registry` 验证受控且击破的弓手不射击、移除控制并恢复韧性。
- **P2 · 已接入 · 黑萨姆基因复制低优先级。** `Monster_W3_Sam_01_Ability.json:5477` 给处于该阶段的实体附加候选低优先级标志，交由长夜 Skill01 的评分读取。其他敌人中只有声明而缺少附着证据的标志继续待证。
- **暂缓 · 整层计时与星数。** 四个目录条目只表达单节点清波，`ChallengeTargetConfig` 的星数和跨节点目标仍超出现有支持范围。保持亚婆离第二阶段的明确诊断。
