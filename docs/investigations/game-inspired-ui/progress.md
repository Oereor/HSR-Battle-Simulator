# 战斗界面升级进度

仅改模拟器。基线 main 28777a64，工作区干净，Node 26.5.0、pnpm 11.9.0。每阶段以本目录中的验证记录和 git 历史衔接。未推送。

## 0 · 已核对

42 个测试文件、437 项通过。三个默认注册场景 schema 2。按下表顺序，自动操作通过 examples/wave-one.mjs --scenario <id> --auto --out <file> 生成。未跟踪的原始输入和摘要位于 .video-evidence/ui-before/。摘要对 JSON.stringify 结果计算 SHA-256，最终快照比较排除新增的只读投影字段。

| 场景 | 规则 | inputs-1 | 输入 | Trace 节点 | 终局 |
|---|---|---|---:|---:|---|
| archer-moc | wave-one-17 | c418fa3e13bff030 | 78 | 3619 | waveCleared |
| remembrance-moc | remembrance-32 | 9d78ac740ee19280 | 118 | 15694 | scenarioCompleted |
| break-moc | break-3 | d8c8c922e0396b20 | 124 | 6356 | victory |

已拒绝本机历史规则 A v15/16、B v30/31、C v2 的六份旧输入。不得修改版本或放宽校验。未找到 energy-3bd60f1 目录。观测对照与功能回放分开记录。

## 迁移核对表

| 原功能 | 目的地 | 权威接口 |
|---|---|---|
| 场景、种子、观测模式、重启、单步 | 顶栏和实时操作区 | 注册场景工厂、step、advance |
| 选技、目标、分支、插入和继续 | 操作区和战场 | window、submit、ultimateOptions、queueUltimate |
| 队伍、召唤、阵型、战技点 | 主战场 | snapshot、formationOccupants |
| 执行、挂起、后续、等待、同 AV 和先手 | 左侧序列和调度详情 | actionOrder |
| 单位、属性、贡献、资源、可见和内部效果 | 单位抽屉 | inspectEntity |
| 筛选、最新、检查点、因果和资源变化 | 历史 | actionHistory、inspectionCheckpoints、checkpoint |
| 逐目标和整次伤害、分段、乘区、标定 | 伤害和轨迹 | summarizeAttackDamage、history |
| 输入、候选、概率、执行栈、全部节点 | 轨迹和调度详情 | history、frames |
| 六项读数、容差、首差和定位 | 观测 | 对应版本快照或命中 |
| 纯回放、观测包、跨场景导入 | 回放 | exportReplay、BattleRuntime.replay |
| 单次伤害、实测和 JSON 交换 | #damage | 原计算器和伤害 API |

## 1–6 · 进行中

Svelte 组件消费无代理的只读快照。操作与历史选择分离，UI 不参与战斗结算。资源与文本使用离线生成清单。按阶段核对测试、截图和兼容性后在此记录。

## 1–5 · 迁移完成

- 接入 Svelte 5、Vite 插件、组件类型检查、ESLint 和单独使用浏览器解析条件的 Vitest 项目。Headless 只加载 Node 类型。保留原来的挂载入口与自定义场景。
- 资源、状态映射、来源及回退详见 [assets](assets.md) 和 [catalog](catalog.md)。检查扩展只读，默认及变体指纹经专项测试。轮次剩余 AV 直接取精确时钟。
- 主战场使用阵型位置，召唤物与敌方主体均使用完整立绘。德谬歌不占目标槽，独立展示与检查。输入成功后默认推进，可在设置取消，允许逐步研究。
- 单位抽屉、五个研究标签及原有计算器已联通。历史选中时战场与详情同版本，右下角保留实时控制。完整行动轨迹与明确选择的检查点截止位置分别处理。
- 原 9 个 Inspector 行为测试全部迁移通过。敌方展示顺序断言改为实际阵型，保留开场、三只铁鹰与行动槽断言。首次浏览器验收 5 项通过，复查后修正召唤物图片尺寸与同名目标标记。
