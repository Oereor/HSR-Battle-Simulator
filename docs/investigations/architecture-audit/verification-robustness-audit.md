# 测试检错能力与验证技术债

## VERIFY-001　主轨与备选轨混用

**Medium，已确认比较器契约不一致。** src/index.ts:26 导出的 compareObservations 允许同源独立分支。src/battle/verification.ts:138–174 只记录尚存的备选索引，主轨在某个观测已失败后，仍可为同一帧下一指标贡献 matched。此行为起于 62d9107，d399b16:158 为共享前缀增加条件，但没有记录主轨是否尚存。

`pnpm build:headless` 后执行 `node scripts/audit/verify.mjs`。脚本使用种子 1、observed、B 默认敌方定义。在 natural:7 后分别提交长夜首击狮鹫和天马，下一次均选天马。取第一代长夜 turnEnded 已提交的两组 HP，按整数截断：

| 分支 | 天马 | 狮鹫 |
|---|---:|---:|
| 主轨，击狮鹫 | 3631240 | 4038068 |
| 备选，击天马 | 3584163 | 4085145 |
| 合成反例 | 3584163 | 4038068 |

反例只为检验比较器构造，不属于实机观测。单轨各错一项。按天马、狮鹫顺序，合并得到 compatibleRandomBranch、matched，0 差异；交换顺序得到 matched、mismatched。第一项相容时 actual 还显示主轨的 3631240，无法据此复核相容见证。tests/unit/battle-verification.test.ts 中 common surviving random branch 用例的主轨两项全错，能抓住备选间拼接，漏掉主轨回流。

建议把主轨和所有备选统一参与约束求交，显式保留共享前缀错误及其定位，区分未到达与读数不符，报告主轨实际值和相容见证 ID。回归要求同一帧指标重排后全组可满足性相同，且能导出一条共同见证。CLI 当前在随机分歧前停止主轨，以 primary 最后 Trace 作共享前缀（scripts/verify-scenario.mjs:228）。本例针对导出接口的完整主轨输入，未发现历史 A/B 计数受此缺陷影响。

## 覆盖与盲点

| 样本 | 检错价值 | 后续增补 |
|---|---|---|
| tests/unit/composition.test.ts:19–78 | 独立入场、错误星魂、去来源、错命途、舞舞舞 ID | 检查换装后真实拉条、负例、两穿戴者与新生忆灵。直接替换 path 只能验证命途门控 |
| tests/integration/wave-one.test.ts:37–61,81–135,160–220 | 容量和自然槽位、早晚插、能量、回放历史与终态。保留这些回归 | AV 37.401820475823655 和面板 8 位小数适合锁定配装。独立游戏证据另按 [实机显示](../../first-wave-verification.md) 比较，换装时验证先后、实际能量接收者及状态计时，避免把旧小数当通用常数 |
| tests/integration/composable-runtime.test.ts:12–118 | B 开场忆质和追忆、指定敌方技能模式、合成跨波和阶段身份、真伤阈值 | 加入 B 跨波资源和第九代前盾量检查。全程实机候选在本地，默认 CI 没有执行录像 CLI |
| tests/unit/battle-runtime.test.ts:161–245 与 tests/unit/action-order.test.ts:93 | 目标过期、恢复新选项、等待窗口、同 tick 排队 | 继续通过动态窗口和行动身份定位。检索未见大量固定 window:数字 或硬编码 tick 索引，不建议全面替换 |
| tests/unit/moc-turbulence.test.ts:21–95 | 命中分配、累计伤害、回能、笑点清空 | 48214/105482 同时是标定对象。增加未标定余额的支持能力断言，独立伤害验证需另一批观测 |
| tests/integration/battle-inspector.test.ts:53–69,181 | 读数、输入和检查点分离 | 补失败导入后 Inspector 与实时状态不变。已导出回放再由相同实现重建只能证明自洽 |

## 技术债优先级

1. 正确性。先为 VERIFY-001 固定不可满足的联合约束测试，再处理 VERIFY-002 的调用方身份风险。见 [回放审查](scenario-and-replay-audit.md)。两者都能在默认 CI 外复现。
2. 扩展及测试成本。录像差分按多个指标共享同一锚点，194 不能按独立样本数理解。加入按规则、锚点和路径统计，分列整数吻合与区间吻合。保留当前证据不足和差异。
3. 维护及性能。scripts/verify-scenario.mjs:65,121 每个候选从头重放，verification.ts:83–86,142 逐观察扫描轨迹。若扩大预算，先测重复前缀开销，再评估按锚点索引。不能以剪枝跳过负例。first-wave-verification.md 保留早期 v6/v7 的诊断说明，复用时应绑定对应版本，避免误作当前实机结论。

本轮使用真实双路径和合成矛盾观测评估检错能力。没有修改源码注入故障，未估算变异检出率。
