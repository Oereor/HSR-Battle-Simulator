# HSR-Battle-Simulator

[离线 Enka 导入与通用角色实例化](docs/roadmap/general-solver-transition/phase-one.md) · [当前支持范围与交接](docs/roadmap/general-solver-transition/handoff.md)

提供单次伤害计算、战斗内属性求值和可离线推进的 Headless 战斗运行时。混沌回忆【物竞天择】第十二层节点二提供两个锁定场景，Archer 队推进至第一波清除，遐蝶队可推进至亚婆离第二阶段入场。【漆黑残响】第十二层节点一支持流萤队两波功能回放。命令行与网页检查器使用同一运行时，可记录输入、重放战斗并查看任一检查点的角色、忆灵和敌方状态。 [录像验收矩阵](docs/investigations/composable-runtime/acceptance-matrix.md) · [战斗运行时](docs/design/battle-runtime.md) · [伤害计算规格](docs/design/damage-calculation.md)

## 安装与构建

使用 Node.js 22.13+ 的 22.x 版本或 Node.js 24+，以及 pnpm 11.9.0。本机联网安装使用项目指定的代理。

```sh
HTTP_PROXY=http://127.0.0.1:7890 HTTPS_PROXY=http://127.0.0.1:7890 pnpm install --frozen-lockfile
pnpm build
```

`pnpm build:headless` 单独构建 ESM 库与 CLI，输出至 `dist/headless`。`pnpm build:ui` 将网页构建至 `dist/ui`。

## Headless API

在项目内使用包名导入，也可直接导入 `./dist/headless/index.js`。百分比使用小数，例如 `0.2` 表示 20%。

```js
import { calculateDamage } from 'hsr-battle-simulator';

const result = calculateDamage({
  kind: 'skill',
  base: {
    mode: 'components',
    components: [{ name: '攻击力', referenceValue: 3000, baseMultiplier: 2 }],
  },
  critical: { mode: 'normal', didCrit: true, critDamage: 1 },
  boosts: [{ value: 0.5 }],
  effectiveWeaken: 0,
  attackerLevel: 80,
  defense: { base: 1000 },
  resistance: { base: 0.2 },
  toughness: 'unbroken',
});

console.log(result.damage); // 6480（理论用例）
console.log(result.defense, result.mitigation);
```

TypeScript 调用方可以导入 `DamageRequest` 和 `DamageResult`。解析 JSON 得到 `unknown` 后可用 `assertDamageRequest` 检查。无效输入抛出带字段路径的 `DamageError`。 [请求与结果说明](docs/architecture.md)

### 普通弱点击破

`calculateBreakDamage(request)` 分别计算直接击破、击破 DoT、解冻伤害和纠缠。输入使用原始韧性单位，标准普攻削韧为 30。输出包含等级基数、各乘区及未舍入伤害。[击破规格](docs/design/break-mechanism.md)

### 战斗运行时

`BattleRuntime.step()` 和 `advance()` 返回同一状态机的快照，包括实时行动序列和合法输入窗口。用 `queueUltimate(actor, skill, window.id)` 在当前窗口排入终结技。行动后窗口允许多笔入队，再用 `submit(window.id, 'continue')` 开始调度。无窗口的单步执行位置可省略窗口 ID。用 `actionHistory()` 查行动、伤害及检查点 ID，用 `checkpoint(id)` 和 `inspect(entity, id)` 读取当时的状态及属性贡献。完整底层记录通过 `history()` 读取。

当前 Archer 规则为 `wave-one-19`，四忆灵为 `remembrance-35`，流萤队为 `break-4`，黄泉为 `acheron-7`，欢愉为 `elation-30150-3`，漆黑残响四忆灵为 `remembrance-echo-6`。回放 Schema 为 3，版本字段绑定有效输入指纹。常规敌方阵型容量为五，敌人阵亡或离场时释放位置。旧 Replay 应在生成它的规则版本上重放。 [行动序列规格](docs/design/action-order.md) · [首波验收](docs/first-wave-verification.md)

### 战斗内属性

`evaluateStats(seeds, resolved, live)` 返回当前属性面板。`read` 读取指定属性视图，`explain` 给出战斗外输入、修正来源和取值明细。可直接传入规范化种子，或用 `createStatSeedFromPropertyContributions(entity, properties)` 汇总 HSR-Database 已提取的静态属性条目。

```sh
pnpm build:headless
node examples/stat-damage.mjs
```

示例使用同一份属性面板分别计算战技、终结技和已击破目标上的战技。目标白值 DEF 为 1000，面板 DEF 为 1300，请求仍保留固定防御、百分比防御和无视防御各项。 [属性接入示例](examples/stat-damage.mjs)

## CLI

```sh
pnpm build:headless
pnpm damage examples/basic-damage.json
pnpm damage examples/additional-damage.json
pnpm damage examples/bleed.json
```

CLI 接收一个请求 JSON 文件，在标准输出写入完整结果。输入错误写入标准错误，并返回非零退出码。需要在脚本中直接调用时，可运行 `node dist/headless/cli/damage.js <request.json>`。

## Web 战斗模拟器

运行 `pnpm dev`，或在构建后运行 `pnpm preview`。根路径和 `#battle` 打开[开战配置](docs/investigations/opening/report.md)，`#damage` 打开单次伤害验证。两个工具在同一页面切换，保留各自的操作进度。

![流萤强化形态与双韧性](docs/investigations/game-inspired-ui/screenshots/combustion.webp)

1. 选择队伍，按需修改录像预设、目标、秘技顺序、开战方式和随机设置。点击「开始战斗」，再点击「推进到输入」。在操作区选技能，再点带准星的单位或目标按钮。连发可用「结束连发」收尾。可用的终结技会出现在角色卡和操作区，行动后可以排入多次，再点击「继续」。
2. 点单位旁的 `i` 或左侧行动序列查看状态，不会提交目标。抽屉顶部可换人，按 Esc 关闭。「完整属性」可展开每项来源，「单位诊断」保留内部状态与精确值。
3. 「战斗设置」中的「重新开战」沿用当前配置。点击「返回配置」可修改秘技、种子及决策模式，当前战斗会话随之结束。取消「提交后推进到下一输入」即可逐步推进，也能在两个输入窗口之间排入终结技。
4. 底部可展开行动历史、伤害分析、结算轨迹、实机观测和回放交换。查看历史时，战场显示历史检查点，操作区仍显示实时战技点和实时选项。使用「返回实时」退出历史。回放可读取原始 Replay 或含 `battle` 与 `observations` 的交换包。

「单次伤害验证」预载 **6480** 理论示例。各乘区使用百分数，填 `20` 表示 20%。支持输入实测伤害、核对原始结果和导入导出请求或实测记录 JSON。详见[游戏内验证指南](docs/game-verification.md)。

[战场与验收截图](docs/investigations/game-inspired-ui/report.md) · [素材来源及许可](docs/investigations/game-inspired-ui/assets.md) · [状态文本与覆盖](docs/investigations/game-inspired-ui/catalog.md)

## 验证与文档

用 `node examples/wave-one.mjs --scenario archer-moc` 选择 Archer 录像场景，或用 `--scenario remembrance-moc` 选择遐蝶队伍。流萤队使用 `--scenario break-moc`。黄泉与千冶·刃使用 `--scenario acheron-moc`，见 [节点二研究与录像验收](docs/investigations/scenario-d/README.md)。另见[欢愉队暂停记录](docs/investigations/scenario-e/handoff.md)与[遐蝶队漆黑残响人工验收](docs/investigations/scenario-f/manual-verification.md)。六个场景共用 Headless Runtime、战斗检查器和回放校验。执行 `node scripts/verify-scenario.mjs <场景>` 可以比较已录入的录像观察。录像及原始 Enka 文件用于本地提取。 [实施和验收记录](docs/investigations/composable-runtime/README.md)

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm check:architecture
pnpm test
pnpm build:ui
pnpm damage examples/basic-damage.json
pnpm damage examples/additional-damage.json
pnpm damage examples/bleed.json
pnpm check:assets
pnpm exec playwright install chromium --only-shell
pnpm test:browser
```

`pnpm typecheck` 同时运行 TypeScript 和 Svelte 检查。`pnpm test` 构建 Headless 并执行六场景、引擎、CLI 和 Replay 测试。浏览器测试依赖生产预览，使用端口 4198。Linux CI 用 `--with-deps` 安装 Playwright 所需系统依赖。可用 `CHROMIUM_PATH` 指定本地 Chromium，用 `UI_SCREENSHOTS=test-results/review pnpm test:browser` 保存截图。 [CI 工作流](.github/workflows/ci.yml)

验证分三层。常规 CI 强制检查当前版本的机制、合法性、功能和确定性。专项验证按改动选择合成反例、事件次序、数值复算和局部实机证据。历史录像完整复现、全局共同见证、迁移摘要与跨版本前缀归入人工研究。相同规则、种子与合法输入应确定性重放。 [历史研究入口](docs/investigations/action-scheduling-audit/handoff.md#历史研究入口)

- [当前架构与公共接口](docs/architecture.md)
- [游戏实测记录模板](examples/observation-template.json)
- [单次伤害工具历史交付](docs/delivery.md)
- [旧引擎历史归档](docs/archive/README.md)

### 超击破与欢愉单次计算

运行 `pnpm build:headless` 后可用 `pnpm damage examples/super-break.json` 和 `pnpm damage examples/elation.json`。公共函数 `calculateSuperBreakDamage` 接收已筛选的原始削韧量（显示值 ×3），`calculateElationDamage` 接收已解析的有效笑点。详见[类别和乘区](docs/design/damage-calculation.md#特殊伤害与类别)。


### 漆黑残响功能回放

运行 `pnpm build:headless` 后，下列命令按固定种子 1 推进两波，并比较同版本回放、事件和检查点。需要保存输入时使用 `--out-replay <新文件>`。

```sh
node scripts/verify-scenario.mjs break-moc --functional
node scripts/verify-scenario.mjs acheron-moc --functional
node scripts/verify-scenario.mjs remembrance-black-echo-moc --functional
```

### 架构和合法性检查

- `pnpm audit:architecture` 输出模块边与循环、扇入扇出。用 `pnpm check:architecture` 执行规则和反例测试。新增例外需明确源与目标、理由及回归用例。
- `pnpm test:invariants` 覆盖全角色负例与六场景状态，`pnpm test:properties` 执行固定预算模型和游走，二者均随 `pnpm test` 运行。高预算本地使用 `pnpm test:explore`。
- 随机失败见 test-results 下的场景 failure.json。使用相同命令及环境变量 HSR_SEED、HSR_PATH，按失败场景筛选重放；默认种子 150703。
- [架构强化记录](docs/investigations/architecture-correctness-hardening/README.md) 保留 acheron-3 见证。旧版录像研究保留原版本。
