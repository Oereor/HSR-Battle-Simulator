# Phase 7.2 声明式战斗机制

在现有 BattleRuntime 中执行 JSON 声明。开发从 [架构](DESIGN.md)、[执行规格](SPEC.md) 和 [能力边界](CAPABILITIES.md) 开始。亦可查看 [校验](validation.md)、[状态](modifier.md)、[行动恢复](waves.md)、[决策](DECISIONS.md)、[进度](PROGRESS.md)、[问题](OPEN-QUESTIONS.md) 和 [交接](HANDOFF.md)。

## 最小示例

在项目外从构建后的包导入。仓库内测试直接导入各模块。下面的攻击在命中结算时使用当前攻击力，攻击结束后回复能量与战技点。

```ts
import {
  compileProfile, createEntityProfile, defineProfile, expr, target, task,
} from 'hsr-battle-simulator';

const declaration = defineProfile({
  dslVersion: 1, id: 'unit',
  skills: [{ id: 'basic', name: '合成普攻', category: 'basic',
    targets: target.livingEnemies(), ability: 'hit' }],
  abilities: { hit: { tasks: [
    task.attack({ targets: target.selected(), element: 'physical',
      scaling: { stat: 'atk', multiplier: expr.constant(1) } }),
    task.energy(target.self(), 20),
    task.points(1),
  ] } },
});
const profile = createEntityProfile(compileProfile(JSON.parse(JSON.stringify(declaration))));
```

将 profile 纳入 BattleDefinition.profiles，实体的 profile 指向 unit。装配角色时在 CharacterDefinition.profiles 工厂里绑定实际 build.id 和数值参数。仅附加监听时将 createProfileBehavior 的结果放入宿主 behaviors。宿主必须提供被请求的技能。每个声明使用独立 ID。

## 可运行样本

- [普攻、局部变量、双波弹射、装配和预算](../../../../tests/unit/dsl-runtime.test.ts)
- [重施与移除](../../../../tests/unit/dsl-modifier.test.ts)
- [请求优先级、取消与恢复](../../../../tests/unit/dsl-waves.test.ts)
- [搜索与观察模式](../../../../tests/unit/dsl-solver.test.ts)
- [结构与引用](../../../../tests/unit/dsl-validation.test.ts) 及 [纯求值](../../../../tests/unit/dsl-evaluate.test.ts)

在仓库根执行 `pnpm exec vitest run tests/unit/dsl`。新增指令时同步修改 AST、结构规则、引用与作用域检查、解释器分支、示例及行为断言。
