# 工作单元日志

> **PAUSED** · 06f04f5 · 第一波 Q-E011 聚合阶段通过。第二波待恢复，全局共同见证未完成。以[最新交接](handoff.md)的 449 输入为准，以下旧进度按历史保留。

E9.1 默认种子第 56 个输入触发空场互动陷阱及银狼续射循环。处理无目标选择及执行前资格后，84 输入首次抵达二波 victory，保存 functional-inputs 并移除缺轨迹时跳过的临时分支。开始逐窗及全量验证。

E6.2/E9.1 首次默认种子功能路径第 48 个输入后缺 alloy-nanny Profile。补回敌方保姆，接阶段重置、抗菌及蓄力锁韧，继续验证。

2026-12-17 解除暂停。E7.1/3 in-progress，恢复 30 项与类型检查通过。修复三项兼容失败和误用 30149 的接线。
- E0.1 in-progress 建立任务档案，原始 TASK.md 已复制。
- E0.1 verified cmp 通过。E0.2、E0.3、E5.1–4 研究 in-progress。
- E0.2 verified 见 implementation/capabilities.md 和 validation-log。E1、E2.1–4、E3.1–7 in-progress。
- E1 implemented 初版；E3 复合帧及 E2 资源字段已改，tsc TS7030 待修。E4.1、E5.5、E6.1–2 in-progress 分项见 mechanics。
- E0.3 verified 见 mechanics/data.md；E2/3 implemented TS7030 已修正，初测因波次重置和 additional 无攻击边界而失败，合成用例改成保留进度与正常攻击后 3 项通过。E4.1 verified 6 项。E5 角色与 E7 组合 in-progress。
- E6.3 in-progress。查 StageInvasionConfig 和 GlobalModifier。
- 恢复于 2026-12-17：引用线程末尾工作转向 E6.3 污染/生命压制机制，当前进入 E6.3 in-progress。保留所有既有源码修改。恢复最小验证 `pnpm exec vitest run tests/unit/elation.test.ts tests/unit/payment.test.ts` 通过（2 文件、9 测试）。上一次有记录的扩展回归为 61 文件、576 项，但新增 compoundEnded/currentDamage 后尚未复验。下一步核实 GlobalModifier 参数绑定和原生表达式，再实现/测试 E6.3。
- E6.3 调查增量已写入 mechanics/gluttony.md：明确 StageMonsterInvasionParam 与 MazeBuff/ChallengePeakBattle 的两组参数不可混读，并定位原生 HP 回调及 Runtime 已有两个 HP 限制字段。尚未完成参数表达式解码和场地注入链，E6.3 仍 in-progress。
- 恢复时 typecheck 初次发现 Trace.svelte 未覆盖新增 `elation` 类别，补充中文标签“欢愉技”。复测 `pnpm typecheck`、六个 Scenario E 专项测试（23 项）、`pnpm exec eslint src/app/research/messages.ts`、`pnpm check:architecture` 均通过。此次未提交。
- 恢复后 `pnpm test` 全套通过（headless 构建、65 文件、590 测试）。`pnpm lint` 暴露 E6.2 `pam-king.ts` Profile 尚未接线，报告 6 个 unused 问题；不压制，后续接入 Profile 时一并闭合。E6.3 已闭合 MazeBuff→场地能力→Modifier 参数传递链，表达式/StageInvasion 独立消费仍待查。
- 继续工作（2026-12-17）：进入 E5/E7.1 接线单元。检查确认四名欢愉 Profile 尚未注册，`scene.ts` 也无 `elation-moc` 场景；帕姆王文件仅含 helper 函数草稿，不能仅靠移除 unused 修复 lint。先核对场景/Profile 接口与敌方原生 AI 后接线并补测试，保留机制未证边界。
- E5 接线进展：ProfileRegistry 已注册银狼LV.999、火花、真珠、星神★阿哈（星魂支持至 E2），挂载银狼被动、火花秘技、真珠指定目标秘技。新增 `tests/unit/elation-profiles.test.ts`，四个真实提取 Build 均通过 `composeBuild` 装配。typecheck、check:architecture、该测试 4 项及改动文件 ESLint 通过。角色虽可装配，场景开场/字段、敌方集成及专项行为验收仍未完成。
- 维护者回复 ELA-D010 站位问题，确认实际队伍为银狼LV.999/火花/星神★阿哈/真珠。记录 ELA-D012，修改提取脚本 slots 并按 Node 24.19.0 重新生成 `elation-moc.json`。新数据测试 1 项、角色装配 4 项和提取脚本 `--check` 均通过。此为可独立提交的配装/场景输入修正，等待落 commit。
- 继续 E6.2 研究：锁定 Pam 的两阶段 AIFlag/OneMore 表并写入 `mechanics/enemies.md`。AI 决策配置静态验证完成，runtime 对 OneMore 中断/击破生命周期的等价性仍待合成测试。
- ELA-D012 输入与快照修正已原子提交 `a229fdf`（无 push）。新增 `scripts/check-elation-pam-ai.mjs`，在上游锁定 commit 下断言两阶段 17 个 AIFlag/OneMore 转移。发现 `MCommon_Pam_ElationControl` 默认 `ByCurrentSkillType` 无 SkillType 的分支语义未知，已向维护者提问并登记 Q8，继续推进其他敌方链。
- 维护者已回答 Q8 核心分流：Skill04 劳动状态下普攻→ToMonster（对受击敌方目标真伤），战技→ToPlayer（恢复战技点）。记录 ELA-D013；特殊行动类别及范围/多段触发粒度继续待核。
- E6.2 增量：追踪 `ToMonster.OnAfterAttack → Retarget(AttackTargetList, ByRandom=true) → ToMonster_02`，并与 Audit 中显式 `MaxNumber=1` 的案例对照。配置未指定 MaxNumber，数量缺省仍 Unknown，但较支持未限量目标集合；暂按多目标均附真伤、每次攻击回调只加一次笑点实现。新建 `pam-labor.test.ts` 覆盖单体/群体普攻伤害和笑点、战技回复战技点，2 项通过；`pnpm typecheck` 通过。后续须完成全仓 lint、架构与场景集成，并保留多目标缺省语义为待录像确认。
- 检查点更新：`pnpm test` 68 文件/597 项通过；`pnpm lint`、`pnpm check:architecture`、目标 ESLint 和 `git diff --check` 通过。D013 是可复现功能切片，未提交；因 `pam-king.ts` 仍同时含尚未完成的敌方技能/召唤草稿，暂不把该整体文件作为“完整帕姆功能”提交。
- 维护者补充实机观察并确认 ELA-D014：群体普攻每个目标受到 2% 最大生命真伤（昔涟强化普攻对合金保姆 26186），记录于 decisions/mechanics；当前实现与观察一致。此为文字观察，无录像文件，不能替代本轮目标配装录像验收。Pam `Retarget` 的多目标数量不再是 Q8 未决项。
- E6.2 继续：`pamKingDecision` 现显式覆盖配置核实的 17 个阶段/AIFlag/OneMore 映射；新增单测逐项断言，并通过 `check-elation-pam-ai.mjs` 对照锁定上游。新增 `pamKingWave` 组装两阶段 Boss、会场秩序维持事件及 scheduler/helper profiles。技能轮转、蒸汽抗菌、劳动状态等功能仍需 runtime 场景级回放验证。
- 维护者确认 ELA-D015：MOC 30150 的阿哈与共享自然行动阿哈是同一行动单位。已新建 `mechanics/turbulence.md` 记录集成约束。接下来 E7 注册时需合并 MOC 的 cycle 监听/反应技能和共享阿哈 Profile、共用唯一 Aha Opening；自然时刻与场地反应并发顺序列为待验证。
- 恢复于 2026-12-17：已读取 Scenario E 恢复文档及帕姆王/生命压制报告、欢愉 Design SPEC。HEAD `9c1e63b`，main ahead 2；保留全部既有 dirty worktree。恢复最小验证 `pnpm exec vitest run tests/unit/elation.test.ts tests/unit/payment.test.ts tests/unit/elation-enemies.test.ts` 通过（3 文件、11 项）。维护者再次确认 ELA-D013 的行动分流核心，E6.2 从配置研究转入帕姆王实现及集成测试；原生配置的 `OnAfterAttack` 目标重定向与真伤链仍需对照 Runtime attack boundary 验证。当前未提交修改涵盖共享 Runtime、角色、装备及敌方草稿，不得回退。
- ELA-D014：维护者实机确认群体普攻每个目标均受 2% 最大生命真伤，并举例昔涟强化普攻对合金保姆的 26186 跳字。更新机制状态为维护者实机观察，未收到录像文件，不能视为 Scenario E 录像验收。
- ELA-D015：维护者确认 30150 场地阿哈与共享阿哈是同一行动序列单位，已记录于 `mechanics/turbulence.md`。
- E7.1 场景接入增量：在 `scene.ts` 注册 `elation-moc`，合并共享阿哈与 30150 fallback 反应技能，唯一 `aha` opening；加入两波敌方/Profile/帕姆王下一波 opening。新增 `elation-scenario.test.ts` 验证队伍/波次/唯一阿哈/初始最低笑点；与 Pam、Elation、turbulence 专项合计 30 项通过；typecheck、目标 ESLint、check:architecture 通过。
- 暂停前全量回归 `pnpm test`：headless build 通过，69 files / 621 tests 中 66 文件、618 项通过，3 项失败。`tests/integration/legality.test.ts` 硬编码名单数 14，现注册队伍后期望应更新；`tests/integration/opening.test.ts` 迭代所有场景时缺 `scenarios/elation-moc/operations.json`；`tests/unit/ui-art.test.ts` 新角色头像/技能在 `src/app/art.generated.json` 尚无离线资源映射，且其头像总数断言仍为 14。尚未运行本次改动后的最终 `pnpm lint`/`pnpm check:architecture`（本次场景专项 lint/architecture 已通过）。用户要求暂停，以上均未修复。
- 当前 HEAD 仍为 `9c1e63b`，分支 main ahead 2，无新增 commit、无 push。工作区除原有 Scenario E 改动外新增 `src/battle/scene.ts`、`tests/integration/invariants.test.ts`、`tests/unit/elation-scenario.test.ts` 及相关 ELA-D014/015 文档。保留所有修改。

2026-12-17 已恢复。main 代码检查点 95932d0，未 push。4321c02 第一波、ad3d0f8 帕姆王、95932d0 共享阿哈和双波集成。旧三项失败已修复。默认种子 84 次合法输入到第二波第二阶段胜利，序列化重放一致，终局拒绝额外输入。仅功能验证。

E5.3 真珠开场、阿哈时刻、技能与抵御共用永久池，按 150304 / 150329 配置读取上限，临时层隔离。抵御零头及超额抵御仍待核实。

当前断点 E6.3。cb7239f 真珠永久池修正，e854ea0 共享阿哈换轮测试已通过。维护者要求稍等，等待贪饕血条截图。见 ELA-D016 和 mechanics/gluttony.md。贪饕尚未实现，接入后需重新验证双波路径。
2026-12-17 E6.3 in-progress 从 3fb5778 恢复，截图已收到。核实阈值与转换算式，接入压制及复活，再验双波。
E6.3 implemented 初稿，修改 state/types/hit/break/runtime、scene 和星神 Profile，开始检查双波与类型。
E6.3 合法路径追加 enhancedBasic / continue / enhancedBasic 后 87 步胜利。进入 pnpm test 全量回归。
E6.3 verified 功能检查点，pnpm test 70 文件 631 项，包含五场景与 87 步 Replay。pnpm typecheck、lint、check:architecture、git diff --check 通过。
b3b5afd E6.3。E7.3 in-progress，Inspection 展示阈值与灰血，使用浏览器验证 87 次选择。
E7.3 implemented 初版，CLI --auto 种子 1 路径为 86 次（与 87 步 fixture 独立）。启动类型、构建及浏览器。
E6.3b in-progress 维护者提供 BWiki 2026-12-08 详细数值机制。优先核对独立血条、溢出与等级。保留 E7.3 进行中改动。
E6.3b implemented 独立等级工厂、按阶段重建 HP、I 立即/II–III 锁血、分离理论与统计。开始专项复测。
E6.3b 12/12 含实际 Runtime 多段、无首杀能量及截断统计。E8/E9 in-progress 启动工程验证。
b291700 E7.3 双波基本展示 verified。E6.3b verified，见 D019 及 validation-log。

E8.1 从 b8f5f77 恢复，贪饕与不变量 17/17。发现共享部件受击未查宿主污染，盲盒累计读取理论值。开始结算边界回归。
a9f656d 通过，E8.2 开始补非法输入、离场与控制，E9 开始旧场景证据回归。
eb86688 后补测发现 dispellable 只接受 false 或省略，已改正。历史诊断选择银狼参演行。开始全量门禁。
E9 643 项、类型、lint、架构、性质 7、不变量 24、探索 7、素材均通过。浏览器新增测试选中无伤害银狼参演，改选有伤害的火花参演。E10 追加行迹 1511102 友方授盾与治疗共用上限，单测 4 项通过，重新验证。

bfaefb9 浏览器 10/10，E10.2/3 完成当前功能报告、SPEC 同步及恢复入口。录像待提供。
E11–14 开局已取证到解码帧 816。839–842 四个样本丢失，后续解码帧号加 4 查源 PTS。实际银狼开战被校验拒绝。

- E12/E14 in-progress。恢复 main eb7fa1e。上条开战拒绝是实施前红测，继承修改后针对性 21 项通过。从解码帧 820 接续。已批准的录像计划已落盘。E15 搜索尚未启动，前一轮只有未持久化开局探查。

- E14 in-progress。解码帧 820–2424 完成首轮行动和重点总伤裁切，确认约 01:40 进入第二波。第二波已建立至 4748 的粗粒度动作索引，预约、精确读数及阶段结束仍待细化。

- E12 verified。确认真珠开场底本持有者与星神第一次令使均为银狼，Q-E001、Q-E002 已记录。
- E14 in-progress。已索引至帧 5316 的 0 轮胜利画面，存有两波独立可读数据。逐窗录像输入和数值归属尚未闭合。
- E15/E16 blocked。固定豆盒及入场、固定时刻结算的人数加点已修复。第一波 00:18 盲盒总伤与当前合法机制不相容，16 个前缀穷尽，另保存已重放的最近候选。后续搜索等待该伤害根因或证据重新对齐。

E16 resumed · 复验旧指纹 8e5a646a，16/16 排除。Q-E003 与帧 648/652/656 的生命显示锁定独立活动援助 3034013。先红测再修场地。

E16 Q10 fixed · 3034013 使帧 436 有 4/16 条匹配。保留 search-progress.json，新的 search-support.json 为后续搜索父节点。首次回归发现功能路径第 39 项输入失效。

E16 令使与首次互动 · 已保存 search-968.json，118 项输入、57 项比较通过。定位真珠额外回合中银狼隐藏分、原伤害区和分组差异，新增独立读数。

E15/E16 · Q-E004 已答，补充虚数击破 5029。新检查点 search-box-final → search-968 → search-salvo。当前匹配至解码帧 1464，最早未解差异 1480，原 436 阻塞已解除。202 输入回放与诊断后缀均已重新验证。功能路径保留旧前 26 项，最终 63 项胜利。E17 录像验收未完成。

E16 Q-E005 · search-box-supreme → search-968-supreme → search-supreme。保留旧文件，诊断至 1624，严格前缀仍至 1464。

2026-12-18 E16 resumed · HEAD 759790a，main 工作区干净，无适用 AGENTS.md。本机资料为 ../Game-Video/MoC-SW999.mp4 与被忽略的 static/sw999-team-config.json。三段只读复验成功，指纹 dab0a6ba → a419cb22 → c6c97c3c，保留 202 输入、64 项比较通过及原始前沿。从 1480/1544 的 +1 差异继续查累计精度与单击语义，不重做已有录像取证。当前 Python 缺 OpenCV，尚无本机抽帧缓存。

E16 in-progress · 独立补取解码帧 1632–1780 后发现普通 Item3 的加笑点顺序疑似反向。原生 Skill11_Item3_Phase02.OnStart 与 Item3_AfterBox 都先 JDOLDFECMPL 再伤害，现实现普通盒先伤害再随机选种与发放笑点。开始建立合成红测，修复后另存检查点，严格前缀仍为 1464。新画面先保存于 followup-observations.json，不以候选数值补录。

2026-12-18 · E16 resumed checkpoint · ELA-D027 合成红绿测试通过。新 lineage 4af5333c → 07459fe7 → cc3dbdcf 保存严格202输入/64比较。七种累计策略均未联合解释首轮七个边界。第二轮诊断9a78b39e，307输入，8个伤害读数、3个末资源及两名天人存活相容。Q-E008确认盒种1/3/1，保存6个已排除盒种备选和66个待搜选敌备选。Q-E007边界据逐帧原图解决，自主946515修正为946513，958402在后续弹射。严格前缀不扩展，1480/1544各+1未解决。

2026-12-18 · 第二轮66个选敌备选按单次改选、其余后缀固定完成检查，66/66满足8个伤害读数、末资源及两天人存活。限定范围pending0，但多处改选组合、先前目标分配及预约窗口未穷举。新检查点search-second-salvo-targets.json，c1221c8f，保留原66个种子及每个候选trace，不扩展严格前缀。

E16 resumed after Q-E009 · 维护者接受先前两处累计1点误差并提供01:14韧性图、01:16盒杀双天人行为。仅对1480/1544另设接受口径，保留零容差历史。第三次强化的首盒试探发现首目标死亡分裂立即加笑点，第二目标同盒伤害被提升；准备原生任务顺序复核及合成红测。旧beans-order检查点暂不更改。

Q-E010 in-progress · 已实现Profile逐笔保留弹射计数、全场致命暂停、额外回合续射及剩余分组重算；天人分裂改为现有reaction请求。发现waveEnd召唤后clearingWave未取消会阻塞保留请求，已在通用drainWaveEnd检测敌人再现时清除。合成续射测试初版错误地对确定性第二目标提交多余输入，已修fixture；原功能fixture也出现合法窗口变化，需保留最远有效输入后续建并全量复验。当前不宣布验证完成。

2026-12-18 · D029/D030 verified。盒伤批次及中断→行动完成→双分裂→额外回合恢复通过合成与Replay。全量72文件653项及类型/lint/架构/性质/探索通过。70输入功能fixture合法胜利。当前continuation链及66条备选只读复验通过。接受前缀1820，原零容差1464保留。约01:19–01:25新增原图读数和9种盒组合诊断已保存，继续校准边界。全局共同见证未完成。

E16续射检查点verified。`verify-elation-resumed.mjs`写入及只读复验通过，search-resumed-prefix为412输入至2048、PTS7613550，约01:24.595，新增5项累计全部匹配。固定合法选敌是一条候选，剩余盒种1/3完成66发及终击。帧1952动画内累计未对齐，保留为证据不足，不改变原读数。9种盒组合诊断及Replay持久化，下一步第一波收尾。

Q-E011 in-progress。已持久化第一波聚合验收新口径，开始检查01:25四天人血量/韧性分布与火花阿哈时刻清场。旧逐发固定目标候选只是历史起点，不能仅凭总伤相同通过分布要求。

Q-E011 verified · search-wave-one-aggregate.json保存449输入同一路径。01:24总伤2299713匹配，01:25四敌HP约33%–38%、韧性约34%，原图定性为四条接近的部分血量/韧性条。阿哈时刻火花一次欢愉技击杀四敌，四个entityDied均归属同一action，Replay一致。逐发轮流分配与后续暴击/同AV选择为合法候选。真珠791561及画面火花累计4174867未精确对齐，保留差异，不阻塞维护者授权的第一波聚合阶段端点。全局共同见证未完成。
