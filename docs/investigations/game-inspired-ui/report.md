# 游戏式战斗界面交付与验收

2026-12-15，基线 `main@28777a64`。改动限于 HSR-Battle-Simulator，本地提交，未推送。三套默认场景均已在 Chromium 通过实时操作走到各自终点。网页导出的 Replay 与 CLI 生成的对象逐项相等。已有录像读数仍有一处差异和两项证据不足，详见下文。

[分阶段进度与功能迁移清单](progress.md) · [架构边界](../../architecture.md) · [图片来源与授权](assets.md) · [文本覆盖](catalog.md) · [完整截图目录](screenshots/)

![Archer 连发与合法目标](screenshots/chain.webp)

## 使用与实现

- 根路径和 `#battle` 进入战斗模拟器，`#damage` 进入原有计算器。点击「推进到输入」开始操作。选技能后，准星指示当前窗口接受的单位，点击即提交。连发结束、敌方行为和随机分支保留独立按钮。角色卡与操作区共用终结技选项，行动后可以先排入多次再继续。
- 左侧按运行时的行动序列显示执行、挂起、排队、后续和自然行动。悬停查看精确 AV。中间显示阵型、弱点、双韧性和状态，下方并列展示每位忆师和自己的忆灵。右下角始终显示实时战技点和操作。窄屏压缩序列，队伍换行，操作区下移。
- 从行动序列或独立详情按钮打开单位抽屉。默认查看关键属性与可见状态，可再展开有效值、来源、原始贡献和内部诊断。打开历史检查点后，战场和抽屉读同一快照。历史目标无法提交，实时操作区可继续使用。
- 底部五个标签默认收起。保留单位、行动种类及随机筛选，最新定位，逐步及逐次攻击的目标汇总、分段、乘区和标定，资源与行动量，因果、暂停恢复、栈、请求、同 AV 关系，选择、概率、分支和原始轨迹。实机观测支持 HP、能量、韧性、战技点、累计 AV、单次命中，保留容差、首差与跳转。支持纯 Replay 或带 observations 的交换包。
- 使用 Svelte 5、TypeScript 和 Vite 8。组件按快照更新局部视图，复用现有 ESM、pnpm、Vitest 和独立 Headless 编译，无需第二套路由或应用框架。BattleController 管理唯一当前实例和展示投影。原挂载接口及场景注入保留。检查回调只投影既有参数，轮次读精确时钟，未增加结算步骤。
- 删除旧战斗 DOM 渲染与被替代的战斗样式，原 9 项集成测试迁移到组件入口。保留计算器表单、JSON 交换、实测与计算代码。Headless 输出只有公共入口、battle、stat、damage、cli，不依赖网页和素材。

## 文本与美术

站点文案使用类型化的 `t()`，校验键和插值参数。研究工具、状态替代文案分模块维护。游戏文本离线提取自 TurnBasedGameData 4.7.0，按原始数字文本保存 64 位 Hash。浏览器只接收所需条目。模板按 ReadParamList 解析白值比例、实际贡献、转化、条件及来源限定参数，无法确定时给出替代说明。只渲染转义文本。

- 107 个状态映射入口。种子 1 的三条自动路径在输入检查点共出现 106 个不同可见键，91 个匹配正式名称，其中 72 个使用完整模板，19 个使用替代说明。余下 15 个保留通用名称与说明。[逐场景数字及未映射键](catalog.md)可复查。另有 19 个键的分类与上游不同，遵循 Runtime。流萤当前形态使用同名状态 100131012，开拓者按 TextMap 使用「袒护白鸽的冠冕」。
- StarRailRes 4.7.0 提供 11/11 普通角色、7 种属性、9 条命途及 109 个技能 ID 对应的 75 个图标。10/10 敌方模板均有卡图与立绘，原始来源 nanoka.cc，取自 HSR-Database 的 schema 5 快照。4 种忆灵用关联技能图标。当前上游缺少对应 BuffIcon 图集，优先解析已知属性，其余显示分类 SVG。清单、摘要、许可和再生成方法见[素材署名](assets.md)。生产页面没有远程素材依赖。

## Chromium 验收

[Playwright 用例](../../../e2e/battle.spec.ts)在本机 Chromium Headless Shell 153.0.8010.12 执行，使用 CHROMIUM_PATH 指向已有安装。6 项通过，耗时 32.2 秒。按浏览器实际输出保留 21 张原分辨率 WebP，长页保留整页。目检后修复了敌方召唤物误用忆灵图片尺寸、同名单位目标标记不一致的问题，再次完成全套验证。

| 范围 | 实测结果和截图 |
| --- | --- |
| Archer | 从[开场](screenshots/opening.webp)到[首个输入](screenshots/archer.webp)，覆盖[五敌阵型](screenshots/formation.webp)、连发、战技点变化、终结技插入和小伊卡。复制行动中五次消耗和一次复制对应六次独立攻击。首波清除 |
| 四忆灵 | 实时验证长夜离场与新代次，三次关闭自动推进，在输入窗口之间排入终结技。到达第二阶段。跨场景导入并回查[八实体同场](screenshots/remembrance.webp)、[忆灵资源归属](screenshots/servant.webp)、早期代次与韧性锁定 |
| 流萤 | [普通形态](screenshots/break.webp)、[完全燃烧与倒计时](screenshots/combustion.webp)、[双韧性](screenshots/enemy.webp)、[弱点植入](screenshots/enemy-effects.webp)、[增益说明](screenshots/effects.webp)和[第二波](screenshots/wave-two.webp)，两波胜利 |
| 详情与诊断 | [角色抽屉](screenshots/character.webp)、[完整属性和来源](screenshots/attributes.webp)、[历史](screenshots/history.webp)、[逐次伤害](screenshots/damage.webp)、[结算轨迹](screenshots/trace.webp)。另测键盘关闭、历史期间实时输入、实测锚点、拒绝旧版本和计算器 6480 示例 |
| 窗口 | [1920×1080](screenshots/width-1920.webp)、[1440×900](screenshots/chain.webp)、[1280×720](screenshots/width-1280.webp)、[820×960](screenshots/width-820.webp)、[390×844](screenshots/width-390.webp)。检查可见图片解码和页面横向溢出，窄屏通过纵向滚动使用下方操作区 |

当前流萤场景第二波的 `sam` 在运行时显示为「示死祸源：深魇蝗灾」，没有独立的多阶段切换或韧性锁定。阶段与锁定展示使用四忆灵场景的真实数据验证。本轮没有为截图新增战斗机制。

## 回放与构建

Replay Schema 保持 **2**。基线取自升级前已保存的种子 1 自动回放，并从原提交独立编译取出所有完整检查点。旧基线输入与当前 CLI 新生成输入均通过[比对脚本](../../../scripts/check-ui-replays.mjs)。使用 [SHA-256 基线](baseline.json)逐场景比较导出对象、完整事件序列、检查点摘要、依序逐行序列化的完整检查点及终局快照。每份快照只排除新增的 `actionOrder.cycleRemainingAV`，该字段有单独的精确时钟测试。共 320 次输入、697 个检查点、25,669 条事件，无差异。

| 场景 | 规则 | 有效输入指纹 | 输入 | 检查点 | 事件 | 终局 |
| --- | --- | --- | ---: | ---: | ---: | --- |
| Archer | wave-one-17 | `c418fa3e13bff030` | 78 | 159 | 3,619 | waveCleared |
| 四忆灵 | remembrance-32 | `9d78ac740ee19280` | 118 | 277 | 15,694 | scenarioCompleted |
| 流萤 | break-3 | `d8c8c922e0396b20` | 124 | 261 | 6,356 | victory |

本机 Node 26.5.0、pnpm 11.9.0。冻结锁文件安装、TypeScript、svelte-check（0 错误、0 警告）、ESLint、Vitest（46 文件 452 项）、完整构建、独立 Headless 和 UI 构建、资源校验全部通过。CLI 三个伤害示例依次为 6480、220、676。三个场景交互入口均能启动。流萤自动两波与 `--functional` 重放一致，累计 AV 598.4970437874206，663 个伤害实例，272 次超击破。CI 已配置相同的核心校验及浏览器检查，本轮未触发远程 CI。

按 [README](../../../README.md)安装和构建后，可用下列命令在空目录重建自动输入。已有升级前输入时可直接对其所在目录运行比对脚本。

```sh
evidence=$(mktemp -d)
for id in archer-moc remembrance-moc break-moc; do
  node examples/wave-one.mjs --scenario "$id" --auto --out "$evidence/$id.json"
done
node scripts/check-ui-replays.mjs "$evidence"
node scripts/ui-text-report.mjs "$evidence"
node scripts/verify-scenario.mjs break-moc --functional
UI_SCREENSHOTS=test-results/review pnpm test:browser
```

## 已有录像记录核对与待确认项

六份早期版本文件均被严格拒绝，涵盖 Archer v15/v16、四忆灵 v30/v31 三份、流萤 v2。没有改写版本或放宽容差。另按当前定义逐窗口核对 Archer v16 前缀和四忆灵 v31 已验证记录的窗口类型、选项顺序和可用终结技，分别重新提交 58 和 277 次输入，再验证当前规则下的重放。流萤使用当前规则搜索 271 个分支预算并重新验证生成的见证。中间产物仅留在本机 `.video-evidence/ui-validation/`。

| 录入观测 | 核对结果 |
| --- | --- |
| Archer，敌方干预，40 分支预算 | 90 项一致，26 项仅单项随机相容，未得到联合见证。70.90080 秒小伊卡首次施技总伤害，节点 968 实算 129093.24781212742，截断 129093，记录 129094。与[此前记录](../damage-expansion/progress.md)相同，待原片复核 |
| 四忆灵，敌方干预 | 194 项一致，0 差异，1 项证据不足。15.00104 秒首次可控窗口只有能量图标，缺逐角色精确读数 |
| 流萤，当前见证 | 98 项一致，0 差异，1 项证据不足。12.80012 秒流萤能量圆环没有精确数字 |

本机找到 2026-12-14 的 Enka 数据，沿用已锁定场景。未找到原始录像与 `energy-3bd60f1` 见证目录，未重新逐帧提取。上述录像核对仅使用已录入观测。后续若有原片或专用状态图集，可复核既有差异、缺失读数和未确认的状态映射。

## 提交记录

| 提交 | 内容 |
| --- | --- |
| `8045509` | 迁移清单及基线 |
| `2b43254` | Svelte、Vite、组件检查和浏览器工具 |
| `ff46849` | 轮次时钟投影 |
| `6d4f356` | 状态目录、动态参数与检查投影 |
| `b040ff3` | 离线图片、授权、索引和降级 |
| `85778d3` | 主战场、抽屉、研究工具与旧实现替换 |
| `b15729a` | 浏览器、检查点和回放回归及 CI |
| `12a96ee` | 浏览器验收截图 |
| 本报告所在提交 | README、架构、进度及验收报告 |

执行 `git log --reverse --oneline 28777a64..HEAD` 可查看本次交付的全部提交编号。
