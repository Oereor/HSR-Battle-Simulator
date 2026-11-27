# HSR-Battle-Simulator

TypeScript headless 战斗引擎。统一调度器处理自然行动、额外行动和追加能力，运行时用 Ability、Modifier、Task 和 Callback 组合效果。CLI 提供两个原创战斗场景。

## 运行与测试

使用 Node.js 22.13 及以上版本和 pnpm 11。联网安装使用规格指定的本地代理。

```sh
HTTPS_PROXY=http://127.0.0.1:7890 HTTP_PROXY=http://127.0.0.1:7890 pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
pnpm battle 41
pnpm battle --pack fixtures/hardening/arena.json 41
```

第一个场景展示多段命中、召唤、支付与阶段切换。第二个场景从原创 Arena JSON 转换，输出合法行动驱动的完整战斗及来源记录。JSON 包含结束状态、状态快照及带因果 ID 的轨迹。相同配置、种子和输入可以重放。

## 程序接口

```js
import { BattleEngine } from './dist/src/index.js';
import { chooseSyntheticAction, syntheticBattle } from './dist/src/synthetic.js';

const engine = new BattleEngine(syntheticBattle, { seed: 41 });
const result = engine.run(chooseSyntheticAction);
console.log(result, engine.snapshot().phase);
```

交互式执行使用 `step()` 或 `run()` 推进。收到 `input` 后可查 `legalActions(actor)` 并提交 `submit({ skill, targets })`。插入使用 `request`，可用 `cancel` 或 `updateRequestPriority` 控制待处理请求。`inspectExecution()` 返回分离的执行帧和队列视图，`trace()` 与 `diagnostics()` 提供观察和错误数据。

本轮 Hardening 的引擎、原创配置和证据覆盖见交付报告。指定商业游戏角色的执行与战斗验证仍未完成。 [交付报告](docs/hardening/final-report.md) · [验收矩阵](docs/hardening/acceptance-matrix.md) · [架构](docs/architecture.md) · [语义契约](docs/hardening/semantic-contracts.md) · [假设](docs/assumptions.md)
