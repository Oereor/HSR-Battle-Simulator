# 开发与验证

新增或审计单位、装备与关卡效果时，按 [Profile 开发指南](profile-development.md) 核对上游配置、事件时序、跨实体归属和验收证据。

## 环境与常用命令

从仓库根目录运行命令。项目使用 Node.js 22.13+ 的 22.x 或 Node.js 24+，以及 pnpm 11.9.0。普通构建和测试使用已提交的数据，无需兄弟仓库、私人 Enka 文件或实机录像。

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm build
```

`pnpm build:headless` 输出 ESM 库和 CLI 到 `dist/headless`。`pnpm build:ui` 构建网页到 `dist/ui`，可用 `pnpm preview` 查看。根路径和 `#battle` 打开通用战斗配置，`#research` 打开历史研究预设，`#damage` 打开单次伤害验证。

## Headless 使用

使用 `importLocal` 解析本地 Enka JSON 已解码对象，按条目检查诊断，再选择实际队伍。每个成员指定 1–4 中的一个槽位。以下函数接受已选好的 `PartyConfiguration`，开场配置省略时直接入场。

```js
import { assemble } from '../dist/headless/index.js';

export function start(party, worldLevel) {
  const result = assemble({ party, stage: 30127122, worldLevel, seed: 1 });
  if (!result.ok) return result;

  const { runtime } = result.value;
  const snapshot = runtime.advance();
  return { runtime, snapshot, result: runtime.nodeResult() };
}
```

示例脚本位于 `examples/` 时使用上述相对导入。也可从包名导入相同 API。`snapshot.window` 提供当前合法操作，选择后用 `submit(window.id, option.id)` 提交。单步推进用 `step()`。使用 `queueUltimate` 时以当前窗口和能力定义为准。区分实时输入和检查点，历史快照用于查看状态。输入字段、诊断粒度和会话边界见[架构说明](architecture.md)。

如需立即试运行已维护的队伍和关卡，使用 `assembleAcceptancePreset(id)`。两项亚婆离研究预设保留各自停止位置。通用 Web 战斗入口提供角色库、编队选关、开场设置、观察节点播放和 Schema 4 Replay 交换，历史研究入口保留版本化预设及 Schema 3。旧研究关联的 UI 操作和截图见[战斗检查器记录](investigations/game-inspired-ui/report.md)。

### 会话与 Portable Replay CLI

```sh
pnpm build:headless
pnpm battle start configuration.json > replay.json
pnpm battle verify replay.json
```

`start` 接受与 `assemble` 相同的规范配置，推进至首个输入窗口或终点，输出可恢复的 Schema 4 前缀。`verify` 在新会话严格重建，返回结果及重建后的 Replay。需要继续交互时通过 Headless 的合法输入提交，再调用 `exportPortableReplay(session)`。无效配置或校验失败返回非零退出码。

严格回放要求完整规则身份一致。当前基准为 `endgame-node-11` 和 `arbitration-node-5`，DSL v2 执行语义为 `dsl-runtime-2.2`。Phase 7.3.1 的 `endgame-node-10` 对应提交 `3e17059`，Phase 6.1 的 `endgame-node-7` 对应提交 `4dc6bdec`。Phase 5.2 收尾版本 `endgame-node-5` 对应提交 `2ca9693`，Phase 5.1 的 `endgame-node-3` 对应 `9986eb7`，Phase 5 的 `endgame-node-2` 对应 `e463148`。历史 Replay 及其搜索检查点用匹配构建恢复。需要比较新旧规则时，按 [Phase 5.2 的跨版本流程](roadmap/general-solver-transition/phase-five-two.md) 重投旧玩家操作。

公开重建接口为 `parsePortableReplay`、`restorePortableReplay` 和 `restorePortableReplayAsync`。异步接口接收 `AbortSignal` 与进度回调，运行时每 128 ticks 或累计 12ms 让出一次主线程，单个 tick 保持不可分割。前置限制为 64MiB、10 万输入、100 万随机记录和 200 万 ticks。UI 导入成功后默认只读，进度和取消不改变已有会话。

长回放测量可运行 `node scripts/verification/benchmark-replay.mjs`，也可通过 `--input <schema3.json>` 指定同一历史样本。报告解析、组装、重建、校验、检查点、投影、内存及定时器延迟，详细方法及结果见 [Phase 4 验收](roadmap/general-solver-transition/validation-log.md#phase-4-本地验收)。

Bits UI 锁定为 2.24.3，用于选择器、详情和清空确认弹窗、提示、标签页及秘技复选框。与当前 Svelte 5.57 和 TypeScript 5.9 组合时依赖声明触发 TS2590，因此启用 `skipLibCheck`，项目源码仍接受严格 TypeScript 与 Svelte 检查。锁文件保留 pnpm 为显式指定版本生成的单版本 minimumReleaseAgeExclude。

### 自动求解

```sh
pnpm build:headless
pnpm battle solve configuration.json --options search-options.json --out dist/solve/run-1
pnpm battle solve configuration.json --options search-options.json --resume dist/solve/run-1/checkpoint.json --out dist/solve/run-2
```

输入与 `battle start` 使用同一规范配置。搜索设置可省略。示例为带 0T 目标的两分钟搜索，战斗种子来自配置，`searchSeed` 用于搜索排序。

```json
{
  "targetCycle": 0,
  "searchOpening": false,
  "searchSeed": 42,
  "strategy": "hybrid",
  "sample": "boundaries",
  "budget": { "ms": 120000, "nodes": 10000, "branches": 20000, "frontier": 16 },
  "stabilitySeeds": [2, 3, 5]
}
```

省略 `targetCycle` 时目标为通关。未开启 `searchOpening` 时使用配置指定的秘技和开战方式。`strategy` 支持 `hybrid`、`rollout` 和 `frontier`。`sample` 支持 `boundaries`、`every-step` 和 `windows`。预算可限制时间、已扩展节点、分支数、深度、前沿宽度、前缀总字节和试跑次数。

CLI 将进度写入标准错误，将最终摘要写入标准输出及 `report.json`。按 Ctrl+C 让 Worker 在执行边界停下。检查点保留可重建的候选前缀，恢复时校验输入和规则身份。每次运行使用独立的输出目录，已验证胜利会生成 `replay.json`、`operation-axis.txt` 和 `independent-verification.json`。指定稳定性种子且达成目标时，还会生成 `stability.json`，列出同一条路线在其他种子上的结果或首个分歧。

浏览器入口位于「秘技与开战」。它将求解放在独立 Worker，可在页面上取消、查看进度和打开已验证回放。浏览器支持 1–120 秒的墙钟预算，长任务使用 CLI。

正式漆黑残响 12-2 盲测使用维护者指定的私有本地快照。下列准备命令只导出参战者的规范配置、预登记参数和规则身份，文件保存在 Git 忽略的 `dist` 目录。

```sh
node scripts/verification/prepare-solver-benchmark.mjs
pnpm battle solve dist/phase5-benchmark/configuration.json --options dist/phase5-benchmark/options.json --out dist/phase5-benchmark/run-1
```

### 伤害 CLI

```sh
pnpm build:headless
pnpm damage examples/basic-damage.json
pnpm damage examples/additional-damage.json
pnpm damage examples/bleed.json
```

CLI 接收一个 JSON 文件，在标准输出写入结果。无效输入写入标准错误并返回非零退出码。直接调用为 `node dist/headless/cli/damage.js <request.json>`。Headless API 用小数表示比例，例如 `0.2` 表示 20%。网页表单按界面标示的单位输入。[请求与乘区规格](design/damage-calculation.md) · [实机记录与核对](game-verification.md)

## 验收命令

| 命令 | 验证范围 |
| --- | --- |
| `pnpm typecheck`、`pnpm lint`、`pnpm check:architecture` | TypeScript、Svelte、静态检查和依赖方向 |
| `pnpm data:check`、`pnpm check:assets` | 离线核对生成物来源锁、摘要、关卡引用和资源完整性 |
| `pnpm test` | 核心机制、配置与组装、六预设功能、CLI 和 Replay |
| `pnpm build` | Headless 和 Web 生产构建 |
| `pnpm test:browser:smoke` | 代表性的 Chromium 交互 |
| `pnpm test:browser` | 完整的本地浏览器回归 |
| `pnpm test:research` | 见证搜索恢复的独立 Node.js 测试 |

浏览器回归使用 `dist/ui` 产物。先运行 `pnpm build:ui`，再用 `pnpm exec playwright install chromium --only-shell` 准备本地浏览器。Linux CI 同时使用 `--with-deps`。环境变量 `CHROMIUM_PATH` 可指定已有的 Chromium。测试预览使用 4198 端口。[CI 工作流](../.github/workflows/ci.yml) · [Playwright 配置](../playwright.config.ts)

用 `pnpm test:invariants` 或 `pnpm test:properties` 定位场景约束与属性测试。构建 Headless 后可用 `pnpm verify:scenario break-moc --functional` 跑固定种子的当前功能回归，也可指定其他有维护功能夹具的场景。历史前缀复验可用 `pnpm research:prefix --input <old-exchange.json> --output <new-exchange.json>`。实机见证、精确历史摘要和前缀搜索依据记录中的配置和版本执行。[机制状态与研究入口](mechanics.md)

## 数据再生

仅维护生成数据时需要相邻的 TurnBasedGameData 和 HSR-Database 工作区。使用锁定提交与对应 DB 产物，按维护脚本的校验结果确认来源。先运行带 `--check` 的命令核对提交产物。确需更新且来源已确认时，再移除 `--check` 写入。记录上游与 DB 提交、字段映射和生成物变化，并复跑实例化、关卡和资产相关检查。[数据基线](roadmap/general-solver-transition/baseline.md)

```sh
pnpm generate:player --check
pnpm generate:stage --check
pnpm generate:arbitration --check
```

异相仲裁使用独立的 v4.8 版本锁。王棋与绝境王棋的配置需提供关卡允许的数值型 `quadrant` ID，骑士无该字段。公开接口直接使用 Stage Catalog 返回的候选象限和固定特性。 [异相仲裁机制和版本来源](investigations/phase-six-three-arbitration.md)

UI 文本和图像分别由 `pnpm ui:text`、`pnpm ui:assets` 更新。资源维护按对应上游和许可证执行。[资源清单与授权](investigations/game-inspired-ui/assets.md)
