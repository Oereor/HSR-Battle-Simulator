# Phase 2 · 敌方、关卡与战斗组装

版本 4.7.0。关卡可以独立选择队伍。四个节点已进入 Stage Catalog，22 个敌方条目逐一接入锁定静态数据。六个历史预设可以用通用装配器建立独立会话，同时保留原 Schema 3 适配器和历史文件。[实施计划](phase-two-plan.md) · [敌方清单](audits/enemy-support.tsv) · [场景矩阵](audits/scenario-matrix.tsv)

## 入口

```ts
const preset = acceptancePreset('acheron-moc');
const result = assemble({ ...preset.configuration, seed: 1 });
if (result.ok) {
  result.value.runtime.advance();
  const outcome = result.value.runtime.nodeResult();
}
```

`stageCatalog` 支持 StageID 或完整模式、赛期、层、节点和 StageID 查询。`assemble` 接受 1–4 名规范化角色配置、开战选择、均衡、随机种子、用户 AV 预算和引擎 tick 预算。调用方使用 `nodeResult()` 读取正式结果、累计 AV、轮次索引和已完成波次数。

`assembleAcceptancePreset(id)` 使用同一个 Stage Catalog 和规范化队伍。Archer 首波停止和遐蝶第二阶段入场停止由预设传入，研究停止前照常结算请求、召唤与清波义务。原 `createScenarioDefinition` 和 `definitionForReplay` 仍能按历史规则构建 Schema 3 场景，无场地首波入口也保留。

## 节点支持度

| StageID | 可运行的范围 | 正式目标 |
| --- | --- | --- |
| 30127122 | 两波，黄泉与遐蝶预设共享同一个关卡定义 | 正式支持。黄泉队与遐蝶队的功能验收均清完两波 |
| 30127121 | 两波，场地紊流、黑日弓手及黑萨姆阶段 | 正式支持。流萤队的功能验收清完两波 |
| 30127123 | 两波，Tierce、天人裂变、帕姆王和共享阿哈 | Phase 2 时待裁定；Phase 3 已使用统一全波清除目标 |
| 30126122 | Archer 首波研究与遐蝶第二阶段入场研究 | 亚婆离后续机制欠缺，两个预设都停在正式胜利前 |

**普通 MoC 单场在全部波次敌人消灭、阶段与清波义务结算完成后胜利。** 清除最终波次前，若参战队伍全员阵亡则失败。最终清波和队伍团灭在同一结算内成立时，完成清波即胜利。轮次和 AV 是结果统计，用户预算和引擎预算耗尽各自报告执行停止。

清波路径见锁定的 `Config/Level/StageCommonTemplate.json#/OnStartSequece/1/TaskList/43/FailedTaskList`。Maze 的整层计数仅保留为数据证据。Phase 3 的裁定将 Tierce 纳入同一胜利口径。[维护者裁定](decisions.md) · [验证记录](validation-log.md)

## 数据和生命周期

- `pnpm generate:stage --check` 使用 `scripts/scenario.lock.json` 固定的 TurnBasedGameData 和 HSR-Database 提交，验证 DB 已生成数据的摘要。生成器直接调用锁定 DB 的变体和召唤上下文解析，输出静态 `stage-manifest.json`。上游专用事件、层与波引用和技能参数记录来源。普通构建及运行使用已提交的产物。
- Enemy Registry 根据绑定的 occurrence 创建行为与实体。角色 Profile、敌方 occurrence、绑定 Profile 和运行时实体各有身份。召唤因果来源与随主清理独立，HP 与行动关联各有方向。波次与首领恢复仍通过 Runtime 原有调度。
- 30150 按当局实际欢愉参演者选择共享宿主。30149 合并场地的弹射与角色参演，使用同一笑点资源和宿主；组合缺少实机对照，覆盖限于当前组装及回归证据。Tierce 的入侵、支援和欢愉基础速度默认值来自历史验收配置，分别绑定。

## 交接

验收结果见 [验证日志](validation-log.md)。阶段完成后等待维护者审阅。Phase 3 可从数据、通用装配和版本化研究入口三个边界整理目录；保留旧 Trace、Replay、实机录像和版本身份。Replay 4、通用会话界面与求解器留在各自阶段。
