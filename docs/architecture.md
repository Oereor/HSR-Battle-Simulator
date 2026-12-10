# 模拟器架构

## 战斗运行时

CLI、Inspector 和外部策略使用同一 Headless Runtime。BattleState 在一次提交中更新实体、Modifier、属性面板和自然时间轴。时间轴模块管理未来自然行动、AG 与 AV、拉推批次和精确平局。Runtime 管理执行栈、请求、输入边界及因果记录，并从同一调度器生成行动序列。Inspector 用行动投影和检查点组织历史，可同时检查历史并控制实时战斗。 [运行时契约](design/battle-runtime.md) · [行动序列](design/action-order.md)

`BattleDefinition.enemyCapacity` 可为场景声明敌方阵型容量。阵型层计算在场名额与相邻关系，Profile 按空间生成召唤效果。BattleState 在初始化和原子提交时校验容量。Inspector 使用同一阵型占位规则显示实时或历史检查点中的单位，行动槽位取自运行时投影。

## 单次伤害计算

`src/index.ts` 是公共入口。核心使用纯 TypeScript 计算一次命中，按固定顺序返回各乘区和最终理论伤害。CLI 在 Node.js 中读写 JSON，Vite 页面负责表单、单位转换、实测对比和记录交换。两者均调用同一公共入口。Headless 构建只编译公共入口、核心与 CLI，可独立于网页使用。

### 请求

| 字段 | 含义 |
| --- | --- |
| `kind` | `skill` 普通技能、`additional` 常规附加、`dot` 非击破持续伤害 |
| `base` | `components` 模式接收有效属性参照、基础倍率、每分量的倍率加算及固定加算。仅固定加算时显式传入空参照列表。 `evaluated` 模式传入已算好的非负基础伤害 |
| `critical` | `normal` 或 `special` 均接收 `didCrit`、`critDamage` 和可选 `critRate`。 `disabled` 仅需 `mode` |
| `original`、`boosts`、`vulnerabilities`、`reductions` | 已筛选的原伤害、增伤、易伤、独立免伤修正列表 |
| `effectiveWeaken` | 已确定生效的虚弱比例。无虚弱时填 `0` |
| `attackerLevel` | 攻击者实际等级，正整数 |
| `defense` | 目标基础 DEF，以及可选的固定修正、防御提高、减防和无视防御列表 |
| `resistance` | 目标对当前伤害属性的基础抗性，以及可选的抗性提高、降低和穿透列表 |
| `toughness` | `unbroken` 有韧性免伤且未击破，`broken` 已击破，`none` 无韧性免伤 |

修正列表成员采用 `{ value, name? }`，省略列表等同于空列表。有效参照值由调用方计算，目标基础 DEF 直接填写。可显式调用 `ordinaryEnemyBaseDefense(level)` 求普通敌人基础 DEF。只有这个辅助函数使用 100 级上限。录入有效属性与条件修正时，参见[游戏内伤害验证](game-verification.md)中的输入核对流程。

输入校验拒绝非有限数值、缺失必填字段、未知字段、冲突模式及数值溢出。基础伤害的固定加算可为负，参照值、基础倍率、倍率加算和最终基础伤害须非负。固定 DEF、基础抗性和暴击率支持带符号数值。虚弱和单个免伤效果的比例在 0 至 1 之间，增伤、易伤、暴伤以及按提高、降低或穿透分类的修正量须非负。超过 100% 的减防、无视防御和抗性修正仍按公式叠加。该校验范围是当前公共接口约定。

### 结果

`DamageResult` 包含基础分量与累计值，以及原伤害、暴击、增伤、虚弱、防御、抗性、易伤和免伤的系数。暴击区返回普通系数、持续伤害系数、实际选用项和可选暴击率对应的判定概率。防御和抗性返回截断前后的数值。免伤返回普通免伤原始乘积、韧性系数、合并前后系数和下限状态。

最终乘法顺序依次为基础伤害、原伤害、选用的暴击区、增伤、虚弱、防御、抗性、易伤、合并免伤。所有计算使用 JavaScript Number。只有规格定义的边界规则会改变乘区原始值，结果保留浮点精度。调用方可用相同请求重放计算。
