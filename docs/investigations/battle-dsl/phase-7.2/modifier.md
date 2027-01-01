# Modifier 与 Trigger

沿用 [Phase 7.1 的 SIM-B-01 至 SIM-B-03](../phase-7.1/domains/B.md) 和[状态派发契约](../phase-7.1/SEMANTICS.md)。下列默认值是模拟器的建模选择。

## 声明示例

把下列定义放在 Profile 的 `modifiers.mark`，通过 `{ kind: 'apply', key: 'mark', targets: { kind: 'self' } }` 施加。持有者每次受到攻击伤害时，实例记录一次，施加者获得 2 点能量。多段攻击只计一次。

```ts
const mark: DslModifier = {
  name: '刻印', match: 'source', reapply: 'stack', maxStacks: 2,
  values: { hits: 0 },
  lifetime: { clock: 'source', turns: 2, first: 'next', boundary: 'end' },
  triggers: [{
    event: 'damage', scope: 'target', timing: 'sync', oncePerAttack: true,
    tasks: [
      { kind: 'value', key: 'hits', amount: 1 },
      { kind: 'energy', targets: { kind: 'source' }, amount: 2 },
    ],
  }],
};
```

## 匹配与寿命

- 定义以 Profile ID 和声明键标识。实例按持有者与定义匹配。`source` 还区分施加者，`holder` 允许跨来源匹配，`independent` 每次新建。新 ID 由定义、持有者、来源、战斗修订号和任务路径确定。移除不会复用 ID。
- `stack` 加层，默认每次 1，`maxStacks` 限制总量。`refresh` 保持已有实例的层数，`replace` 重新创建。切换来源时使用新 ID 和初始变量，只有 `stack` 沿用旧层数继续累加。指定 `own: true` 只移除当前施加者的实例。
- 同实例默认重算寿命，满层也刷新。`refresh: false` 保留剩余寿命和首次扣时。首次扣时 `current` 包含当前时钟尚未经过的自然回合边界，`next` 从下一回合开始。补偿时钟沿用现有 `substituteTurn`，插入行动不自行扣时。
- `stats` 在施加和重施时读取提交前视图，生成持有者的固定加法贡献，不自动乘层数。`values` 由实例持有，写入触发 `modifierChanged`，不会重算属性或刷新寿命。
- `parent: true` 绑定当前活跃实例，拒绝祖先循环。父状态移除后，子状态收到 `parentRemoved`。所有移除运行 `onRemove`，仅 `expired` 另追加 `onExpire`。二者读取移除事实中的最终变量，不能回写已移除的实例。

## 事件顺序与验收

Profile 的 `scope` 相对实体，Modifier 的 `scope` 相对持有者。默认 `any`，`actor` 和 `target` 比对事件同名字段，`instance` 比对实例 ID。Modifier 的 `self` 始终是施加者。执行时按实例 ID 重查最新变量，保留原事件载荷及已选中的监听版本。

引擎按优先级从高到低派发，同级保留登记顺序。`sync` 在一个快照上生成效果并立即提交，后续监听可见结果。依赖前一任务写入的操作使用 `steps`，待事件队列排空后由引擎执行。每次攻击的限次键区分施加者、触发器路径及实例，只有非空反应占用额度。缺少攻击上下文时按事件处理。

实现位于 `src/battle/dsl/modifier.ts` 与 `trigger.ts`。运行 `pnpm exec vitest run tests/unit/dsl-modifier.test.ts tests/unit/phase-seven-one-modifier.test.ts` 对照监听复核、满层刷新、跨来源匹配、父子清理和多段攻击。独立层时钟、自动追踪属性依赖和全套上游叠加策略留待具体机制需要时扩展。
