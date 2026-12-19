# 开发与验证

## 环境与常用命令

从仓库根目录运行命令。项目使用 Node.js 22.13+ 的 22.x 或 Node.js 24+，以及 pnpm 11.9.0。普通构建和测试使用已提交的数据，无需兄弟仓库、私人 Enka 文件或实机录像。

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm build
```

`pnpm build:headless` 输出 ESM 库和 CLI 到 `dist/headless`。`pnpm build:ui` 构建网页到 `dist/ui`，可用 `pnpm preview` 查看。根路径和 `#battle` 打开战斗配置，`#damage` 打开单次伤害验证。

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

如需立即试运行已维护的队伍和关卡，使用 `assembleAcceptancePreset(id)`。两项亚婆离研究预设保留各自停止位置。现有 Web 战斗入口提供版本化预设、开场设置、战斗检查和 Replay 交换。旧研究关联的 UI 操作和截图见[战斗检查器记录](investigations/game-inspired-ui/report.md)。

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
```

UI 文本和图像分别由 `pnpm ui:text`、`pnpm ui:assets` 更新。资源维护按对应上游和许可证执行。[资源清单与授权](investigations/game-inspired-ui/assets.md)
