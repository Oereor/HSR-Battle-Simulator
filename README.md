# HSR-Battle-Simulator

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

当前 Archer 规则为 `wave-one-16`，四忆灵为 `remembrance-31`，流萤队为 `break-2`。回放 schema 为 2，版本字段同时绑定有效输入指纹。参见[加固验收与兼容边界](docs/investigations/architecture-hardening/report.md)。常规敌方阵型容量为五，敌人阵亡或离场时释放位置。旧输入需要在生成它的规则版本上重放。具体操作见首波验收。 [行动序列规格](docs/design/action-order.md) · [首波验收](docs/first-wave-verification.md)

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

## Web 验证工具

运行 `pnpm dev` 开发网页，或在构建后运行 `pnpm preview` 查看生产构建。页面预载 **6480** 理论示例。编辑各乘区并点击「计算伤害」。网页用百分数输入，填 `20` 表示 20%。

打开「战斗检查器」可按单位与行动类型筛选历史。选中行动后，右侧展示该历史检查点，顶部保留实时执行控制。填写游戏实测伤害即可查看误差。展开「原始计算结果（JSON）」查看未格式化的结果。展开「JSON 导入与导出」，粘贴请求或实测记录后可导入，也可生成并复制完整记录 JSON。 [游戏内验证指南](docs/game-verification.md)

## 验证与文档

用 `node examples/wave-one.mjs --scenario archer-moc` 选择 Archer 录像场景，或用 `--scenario remembrance-moc` 选择遐蝶队伍。流萤队使用 `--scenario break-moc`。三个场景共用 Headless Runtime、战斗检查器和回放校验。执行 `node scripts/verify-scenario.mjs <场景>` 可以比较已录入的录像观察。录像及原始 Enka 文件用于本地提取。 [实施和验收记录](docs/investigations/composable-runtime/README.md)

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

- [当前架构与公共接口](docs/architecture.md)
- [游戏实测记录模板](examples/observation-template.json)
- [单次伤害工具历史交付](docs/delivery.md)
- [旧引擎历史归档](docs/archive/README.md)

### 超击破与欢愉单次计算

运行 `pnpm build:headless` 后可用 `pnpm damage examples/super-break.json` 和 `pnpm damage examples/elation.json`。公共函数 `calculateSuperBreakDamage` 接收已筛选的原始削韧量（显示值 ×3），`calculateElationDamage` 接收已解析的有效笑点。详见[类别和乘区](docs/design/damage-calculation.md#特殊伤害与类别)。


### 漆黑残响功能回放

运行 `pnpm build:headless` 后，以下命令按固定种子 1、无秘技、默认能量和 3 战技点推进两波。第一条列出伤害与终局，第二条验证输入重放和完整事件序列。录像未提供时，去掉 `--functional` 会返回 unavailable 和退出码 2。详见[阶段报告与待验范围](docs/investigations/damage-expansion/progress.md)。

```sh
node examples/wave-one.mjs --scenario break-moc --auto
node scripts/verify-scenario.mjs break-moc --functional
```
