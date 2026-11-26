# HSR-Battle-Simulator

纯 headless 战斗引擎。使用 TypeScript 数据定义实体、Skill、Ability、Modifier 和 Task，由统一调度器处理自然行动、额外行动和追加能力。仓库包含一场可完整执行的人工战斗。

## 运行与测试

使用 Node.js 22.13 及以上版本和 pnpm 11。联网安装使用规格指定的本地代理。

```sh
HTTPS_PROXY=http://127.0.0.1:7890 HTTP_PROXY=http://127.0.0.1:7890 pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
pnpm battle 41
```

CLI 输出 JSON，包含种子、结束状态、实例快照及结构化轨迹。种子 `41` 会完成从外壳到核心阶段的人工战斗。构建后也可以直接执行 `node dist/src/demo.js 41`。

## 程序接口

```js
import { BattleEngine } from './dist/src/index.js';
import { chooseSyntheticAction, syntheticBattle } from './dist/src/synthetic.js';

const engine = new BattleEngine(syntheticBattle, { seed: 41 });
const result = engine.run(chooseSyntheticAction);
console.log(result, engine.snapshot().phase);
```

交互式调用可执行 `run()`，在返回 `input` 时用 `submit({ skill, targets })` 提交输入，再继续推进。用 `request` 和 `cancel` 在步骤之间控制插入请求。`trace()` 提供带因果 ID 的事件，`diagnostics()` 提供结构化错误。观察者与轨迹开关可通过构造参数设置。

相同配置、种子及输入顺序可重放状态与轨迹。语义以人工测试验证的模拟器契约为准。 [架构](docs/architecture.md) · [战斗语义](docs/battle-semantics.md) · [调度](docs/scheduling.md) · [假设](docs/assumptions.md) · [证据登记](docs/RUNTIME_SEMANTICS.md)
