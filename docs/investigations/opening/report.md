# 开战配置与回放验收

基线为 `d599a5b`。原网页在创建和重启时都只传场景名，流萤场景的 `breakTechniques` 因而始终为空。另两队的固定开场也不能在网页编辑。本轮移除了这个专用选项和 `hyacineTechnique`，保留原战斗规则版本、观测数据及容差。

## 操作与能力

根路径和 `#battle` 先显示开战配置。默认展示录像预设，便于直接核对已验证的联动。可以选择无秘技、逐人开关、上下排序、设置目标及开战方式，再选择决策模式和种子。「开始战斗」才创建 Runtime，进入战场后点击「推进到输入」查看结算。「重新开战」沿用当前生效配置。「返回配置」保留配置副本并结束旧会话。需保留读数时先导出回放交换包。

![流萤开战配置](screenshots/config-1440.webp)

[Archer 配置](screenshots/config-archer.webp) · [四忆灵配置](screenshots/config-remembrance.webp) · [平板](screenshots/config-820.webp) · [手机](screenshots/config-390.webp)

| 角色 | 已接入的进战效果 | 额外约束 |
| --- | --- | --- |
| 风堇 | 治疗与生命上限提高 | 两队共用 |
| 刻律德菈 | 自动战技、军功 | 指定在队角色，排除忆灵，录像目标为 Archer |
| 花火 | 战技点与自身能量恢复 | 无需目标 |
| Archer | 群体量子攻击、充能 | 最后使用并开战，读取入场光锥增益 |
| 昔涟 | 展开战技结界 | 特殊领域互斥 |
| 长夜月 | 忆质与忆灵暴击伤害增益 | 入场召唤独立于秘技 |
| 遐蝶 | 冥茫与死龙召唤、战吼、耗血 | 开启冥茫须由本人场景攻击，未召龙时保留新蕊 |
| 开拓者·同谐 | 全队击破特攻提高 | 无需目标 |
| 忘归人 | 行动提前、逐个敌人判定减防 | 按已满足秘技触发条件结算 |
| 大丽花 | 结界与开战超击破 | 特殊领域互斥，共舞者按实际开战者或原有回退逻辑确定 |
| 流萤 | 每波火弱点与群体攻击 | 最后使用并开战 |

依据为锁定场景的数据、角色 Profile、同源 StarRailRes 中文技能文本及三份 operations.json。当前 11 人均只支持一次使用。未模拟大世界移动、持续时间、秘技点、任意普攻伤害或场景外的目标选择。直接进战没有主动开战者，按已启用的进战效果结算。遐蝶场景攻击仅触发现有入场逻辑。装备按原初始化条件生效，未发现需要额外指定开战者的装备。新增角色应先注册能力、目标和限制，再提供实际回调与测试。可叠加秘技还需要实现重复操作的编辑与结算，不能只增大次数上限。

## 公共接口与调度

```ts
const id = 'break-moc';
const opening = openingPreset(id);
const definition = createScenarioDefinition(id, { opening, enemySteering: false });
const battle = new BattleRuntime(definition, { mode: 'seeded', seed: 1 });
battle.advance();
const replay = battle.exportReplay();
const restored = BattleRuntime.replay(definitionForReplay(replay), replay);
```

- `scenarioTeam(id)` 从角色注册表读取规则。共享 `validateOpening(team, input)` 校验并复制有序的 `techniques: {actor,target?}[]` 与 `initiation`。直接进战为 `{kind:'entry'}`，场景攻击和秘技攻击分别为 `{kind:'attack',actor}` 和 `{kind:'technique',actor}`。绑定到定义的配置深度冻结。
- Headless 省略开战参数时，Archer 与四忆灵保留录像开场，流萤保留无秘技功能基线。网页始终显式传入配置。首波研究入口使用 `createWaveOneDefinition({ opening })`，可从 `waveOneOpening()` 修改。
- 录像顺序分别为风堇 → 刻律德菈 → 花火 → Archer，昔涟 → 风堇 → 长夜月 → 遐蝶，开拓者·同谐 → 忘归人 → 大丽花 → 流萤。遐蝶另有场景攻击。主动开战者通过 `starter` 传给回调，与秘技目标分开。
- 组合层保留被动、装备、场地与自动入场。刻律德菈自动战技延后到攻击之后，遐蝶场景攻击替代普通入场。继续由原有 initialize、start、enter 阶段及优先级调度。流萤植入和大丽花结界先于攻击结算。

## 回放迁移

Schema 3 增加 `scenarioKey`、`opening` 和 `enemySteering`。保留 `scenario` 数据标识、版本指纹、执行参数、终点和逐笔输入。即使结算顺序相同，秘技使用顺序或目标变化也会改变指纹。导入按文件重建定义，校验后才替换当前战斗。自定义外部定义使用空工厂元数据，由调用方提供匹配的原定义。

旧格式不接受直接导入。用 `node scripts/verify-scenario.mjs <场景> --out-replay <新文件>` 从已登记操作生成新回放。Archer 录像需加 `--steer-enemies` 以沿用敌方操作。流萤完整见证使用 `node scenarios/break-moc/diagnose-opening.mjs <新文件>`。四忆灵完整候选依赖本机研究记录，逐窗核对类型、操作者、选项后重新提交 277 个操作并导出，没有修改旧文件或替换版本字符串。

## 验收证据

| 队伍 | Headless 自动路径与导入 | 录像核对 |
| --- | --- | --- |
| Archer | 78 个输入，首波清除 | 默认 86 项匹配、30 项未对齐、1 项差异。指定敌方并搜索 40 分支后 90 项匹配、26 项仅局部匹配，仍有 1 项差异 |
| 四忆灵 | 118 个输入，达到验收终点 | 默认 31 项匹配、163 项未对齐、1 项证据不足。256 分支下 163 项相容。完整候选严格重放 194 项匹配、1 项证据不足 |
| 流萤 | 无秘技 124 个输入，两波胜利 | 默认录像前缀 16 项匹配、82 项未对齐、1 项证据不足。383 输入共同见证确定性重放至第二波胜利，98 项匹配、1 项证据不足 |

Archer 的 `a-ica-first-skill-total` 约 129093.25，录像 129094，保留原有差异。流萤去掉批准整数容差后 97 项匹配，`total-190.9` 为 2758918.018364175，录像为 2758917。未把局部分支当作完整回放，也未更改观测。

流萤开战检查点确认全队各一次 30% 击破特攻，持续 2 回合。忘归人提前 40%，逐敌减防持续 2 回合。固定配装下概率达到 100%，另用低命中测试验证观察模式的成败分支和固定种子的可重复性。大丽花与流萤为共舞者，结界覆盖四人及两名敌人。流萤对两个目标植入 2 回合火弱点，速度仅提高一次 30%（31.2）。每个目标的秘技基础削韧 60 原始单位（显示 20），效率修正后为 90，另结算固定 60，触发开战超击破。默认能量已在 50% 阈值，单独构造消耗 60 能量后的测试确认回能 24。两波各有一次流萤秘技攻击。

[Archer 战斗](screenshots/archer.webp) · [四忆灵历史检查点](screenshots/remembrance.webp) · [流萤战场](screenshots/technique-break.webp) · [流萤速度及击破特攻](screenshots/technique-firefly.webp) · [火弱点及减防](screenshots/technique-implant.webp) · [同场景回放恢复](screenshots/replay-restored.webp)

在 Windows 上使用 Node 24 和 pnpm 11。冻结依赖安装、类型检查、Lint、构建、资源核对通过。Vitest 首轮全量通过，后续并行复测 3 项超时。使用 `pnpm test --maxWorkers=3` 重跑 47 个文件、460 项全部通过，未调整超时或断言。Playwright 7 项通过。浏览器覆盖 390、820、1280、1440、1920 像素宽度。未在 macOS 实机复测。
