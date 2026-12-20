# Phase 4R 修复

Phase 4 基线为 `5bcebfedd`，维护者使用和视觉验收未通过。通用战斗自动进入历史位置，敌方立绘和 Timeline 头像退化为占位符，配置和战场堆叠表单与调试控制。原 CI 未覆盖连续浏览器操作。修复聚焦应用与展示层，保留通用组装、秘技规则、观察节点及伤害事实、版本化 Replay 和现有资源。

## 4R.1 连续战斗与静态资源

本地提交 `a99e72b`。

- 控制器区分实时窗口、当前结算的待展示节点、主动回看和独立 Replay。推进视图只移动结算游标，末节点与当前 Runtime 窗口同时展示。离开回看后从原位置继续。投影和游标不改动战斗序列及随机结果。
- 战场、Timeline、目标列表和 Inspector 根据实体自身的 Occurrence 得到关卡目录 MonsterID，再由资源 Manifest 定位 ImageID。历史场景保留有明确键的资源入口，战斗定义与 Replay 身份不变。
- 浏览器回归通过正式配置入口导入、选关和开战，检查图片实际加载，验证连续技能与目标选择和主动历史回看。保存状态显示最新草稿写入是否已完成。
- 本地验证通过 16 项控制器与资源测试、类型检查、Lint、生产构建及 4 项 Chromium 测试。浏览器中的裸装导入队用于验证导入与回放，流萤四人预设用于验证连续技能、选敌和自动结算。通关验收仍留给 4R.4。

## 4R.2 配置界面 · 维护者已通过

界面版本为 `f3281505d2a1eb688ac84765d19553d720d55d0b`。接入 shadcn-svelte 按钮、卡片、弹窗和复选框。配置界面使用范围受限的深色主题，Tailwind 未启用全局 Preflight。

桌面和 390 像素窄屏已通过 Chromium 操作。覆盖本地导入、四槽编队、站位调整、同角色配装切换、切换关卡后保留队伍、角色属性和光锥及套装、未支持配置诊断、四人秘技启用与重排、指定秘技目标和开战。还验证了历史战场、伤害计算器导航、只读 Replay 和连续战斗回归。

本轮通过 815 项自动化测试、9 项 Chromium 用例、类型检查、Lint、架构检查及生产构建。生产构建仍提示已有入口包超过 Vite 的体积提示阈值。以下截图由生产构建的 Chromium 实例生成，已实际查看。

- [空角色库](visuals/phase-4r2/01-empty-library.png)
- [关卡选择](visuals/phase-4r2/02-stage-selection.png)
- [四人编队和同角色多配装](visuals/phase-4r2/03-four-member-team.png)
- [有光锥和遗器的角色详情](visuals/phase-4r2/04-character-details.png)
- [未支持配置诊断](visuals/phase-4r2/05-support-diagnostics.png)
- [四人秘技、顺序与目标](visuals/phase-4r2/06-techniques.png)
- [390 像素窄屏编队](visuals/phase-4r2/07-narrow-team.png)

维护者已通过配置界面验收，并授权进入 4R.3 战场整合。

## 4R.3 战场整合 · 维护者已通过

界面版本为 `6c9c0f80a7fbadfad6ef5af53d7e41d2843a5a39`。已实际构建并查看 Phase 3 提交 `a5fe23faa681b438e22a6ec8520a8e55512ba89a`，保留其左侧行动序列、中央敌方舞台、底部队伍和右下操作区。

- 待选目标使用蓝色虚线，实际命中采用金色标记。主目标使用更清晰的边框与标签，无主目标的群攻只标记实际受击对象。弹射按记录顺序显示，可逐次查看。
- 伤害显示在受击单位旁，按实际属性着色，同属性多段在场上聚合。真伤为白字并标记【真伤】。右上角按来源分列当前节点总额，无伤害时隐藏。明细保留理论值、计入统计值、实际 HP 损失和伤害分析入口。
- 实时战斗在右下推进结算或提交合法选择。主动历史回看显示返回实时入口。独立 Replay 提供播放、暂停、倍速、进度和跳转。战场、行动序列、资源、Inspector 及伤害沿同一观察位置，结算未展示的检查点不会提前出现。

20 项 Chromium 用例通过，覆盖通用配置与战斗、历史场景、长回放重建和取消。已对照引擎记录核对单攻、扩散、无主目标群攻、弹射命中顺序、35 段聚合、真伤、自动追击、召唤物图片、共享 HP 的首领换阶段、击杀后离场伤害及胜利。815 项自动化测试、类型检查、Lint、架构检查和生产构建通过。Vite 构建仍有包体积提示。

已查看并保存以下 20 张实际运行截图。流程用例采用实时界面，稀有节点用正式 Replay 导入和历史界面复现。

- Phase 3 对照 [初始战场](visuals/phase-4r3/00-phase-three-initial.png)、[技能选择](visuals/phase-4r3/00-phase-three-skill.png)
- 实时界面 [初始战场](visuals/phase-4r3/01-live-initial.png)、[自动结算](visuals/phase-4r3/02-automatic-action.png)、[技能选择](visuals/phase-4r3/03-live-skill.png)、[待选目标](visuals/phase-4r3/04-pending-target.png)、[Inspector](visuals/phase-4r3/05-live-inspector.png)、[主动回看](visuals/phase-4r3/06-explicit-history.png)、[390 像素窄屏](visuals/phase-4r3/07-narrow-target.png)
- 目标与伤害 [单攻](visuals/phase-4r3/08-replay-single-target.png)、[扩散](visuals/phase-4r3/09-replay-blast.png)、[无主目标群攻](visuals/phase-4r3/10-replay-aoe.png)、[弹射和逐次命中](visuals/phase-4r3/11-replay-bounce-details.png)、[35 段伤害](visuals/phase-4r3/12-replay-many-hits.png)、[自动追击](visuals/phase-4r3/17-replay-follow-up.png)、[真伤](visuals/phase-4r3/18-replay-true-damage.png)
- 状态与回放 [敌方召唤物](visuals/phase-4r3/13-replay-summon.png)、[首领第二阶段与忆灵](visuals/phase-4r3/14-replay-boss-phase.png)、[敌方击杀](visuals/phase-4r3/15-replay-enemy-defeated.png)、[Replay 终局](visuals/phase-4r3/16-replay-victory.png)

## 4R.4 正式用户流程

维护者已通过最终使用及视觉验收，Phase 4 已完成。提交保留在本地。Phase 5 暂停，等待维护者另行授权。

代码版本为 `aaa97e649d972d99c8c6c76979c68b9b7a0ca16d`。选用黄泉、花火、千冶·刃和灵砂，随机种子为 1，场景为混沌回忆第 1037 期第 12 层节点 2（`30127122`）。这条路线在同一场战斗中覆盖实际秘技、两波、首领第二阶段与胜利。

Chromium 通过正式配置入口导入本地 Enka 文件、选择四人、交换站位并切换关卡。开战前按顺序启用灵砂、花火和黄泉的秘技，以黄泉秘技开战。从实时战场提交 190 次合法输入，其中 77 次为目标选择，35 次为终结技指令。期间继续展示结算 117 次，并观察到第二波与首领第二阶段。第 4 轮以累计 AV 671.01 通关。测试使用仓库原有的合法操作路线作为选择依据，通过浏览器可见控件提交每个操作。

通过战场底部「回放交换」中的「下载 Replay」导出了可直接导入的 Schema 4 文件。在角色库为空的新 Chromium 会话导入该文件，实际播放、暂停并跳到第 224 个观察节点。终局回放与现场显示的队伍、资源、波次、阶段、轮次和 AV 一致。校验同时覆盖完整合法输入、随机证据与终点。

本地 CI 对应流程全部通过。815 项自动化测试、6 项 Chromium smoke 用例、3 项配置与窄屏回归及 1 项完整通关用例均通过。CLI 独立验证导出文件的结果为 `won`。构建仍有 Vite 包体积提示。[本地验证记录](validation-log.md#phase-4r4-本地验收)

- 复现文件 [合成 Enka 配置](visuals/phase-4r4/review-acheron-enka.json)、[浏览器导出的胜利 Replay](visuals/phase-4r4/review-acheron-victory-replay.json)、[操作计数和战斗结果](visuals/phase-4r4/review-result.json)
- 配置与开场 [导入与编队](visuals/phase-4r4/01-import-and-formation.png)、[三项秘技](visuals/phase-4r4/02-opening-techniques.png)、[连续结算](visuals/phase-4r4/03-opening-resolution.png)
- 第二波 [首领入场](visuals/phase-4r4/04-wave-two.png)、[首领第二阶段](visuals/phase-4r4/05-boss-phase-two.png)
- 终局对照 [实时胜利](visuals/phase-4r4/06-live-victory.png)、[新会话回放终局](visuals/phase-4r4/07-replayed-victory.png)
