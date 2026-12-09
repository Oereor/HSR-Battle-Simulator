# 单次伤害计算交付报告

## 清理与实现

已移除旧战斗引擎、Ability／Modifier／Task／Callback 运行时、行动调度、适配与扩展层、游戏配置探针、原创场景及对应的测试和过程报告。旧 TypeScript 构建输出已清理。Ability 运行时、复杂案例、PostfixExpr 和转波次调查及其证据保存在历史归档。原始伤害计算规格按维护者提供的内容纳入版本控制。 [历史归档](archive/README.md) · [权威规格](design/damage-calculation.md)

新的公共 ESM 提供请求校验、伤害计算和普通敌人 DEF 辅助函数。CLI 和网页通过公共入口共享计算模型。网页负责百分数输入、修正项编辑、原始结果及实测记录的校对。 [架构与 API](architecture.md)

```js
import { readFileSync } from 'node:fs';
import { assertDamageRequest, calculateDamage } from 'hsr-battle-simulator';

const request = JSON.parse(readFileSync('examples/basic-damage.json', 'utf8'));
assertDamageRequest(request);
console.log(calculateDamage(request).damage); // 6480
```

## 公式与验收

- 14 条规格用例全部通过，涵盖多参照基础伤害、预求值裂伤、原伤害乘算、虚弱覆盖、暴击隔离、防御和抗性截断、独立免伤与韧性共用下限，以及完整伤害公式。
- Node.js 26.5.0 与 pnpm 11.9.0 下通过冻结安装、类型检查、ESLint、Vitest 和两项构建。Vitest 共 63 项，含数值边界、非法输入、独立 ESM 导入、CLI 和网页交互。
- 执行三个 CLI 示例，普通技能为 6480，附加伤害为 220，裂伤为 676，裂伤基础伤害为 1690。均为理论结果。
- 通过本机浏览器验证生产预览。完整示例显示 6480，手动填入测试值 6400 后显示 +80 与 1.25%。导出记录后导入带旧理论值的记录，页面按原输入重算为 6480。将增伤从 50% 改到 25% 后显示 5400，并核对了窄窗口中的结果位置。
- GitHub Actions 工作流已检查语法与执行步骤，包含冻结安装、类型检查、ESLint、测试、两项构建及 CLI 示例。托管运行结果待远端触发。

## 实测与下一阶段

固定基础伤害加算可为负，倍率和最终基础伤害须非负。虚弱和单项免伤限制在 0% 至 100%，负增伤和负易伤报错。这些是当前接口约定。抗性极限、游戏内部精度与显示舍入、恰好引发击破的命中时点，仍需通过游戏内记录核对。

实测模板的 `observation.damage` 为 `null`。下一步可先采集基础直伤和单乘区对照，再用同一接口增加属性读取与适用修正筛选。 [人工验证指南](game-verification.md) · [空实测模板](../examples/observation-template.json)
