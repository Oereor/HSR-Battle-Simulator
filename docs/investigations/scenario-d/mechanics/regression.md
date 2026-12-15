# 三个既有场景的 UI 回放基线迁移

## 对照来源

旧 [baseline.json](../../game-inspired-ui/baseline.json) 由提交 `b15729a` 生成。用 git archive 独立导出该提交的 src、tsconfig.json、tsconfig.build.json、examples、scripts、scenarios 与旧基线，独立编译并重跑命令行。三场共 27 项比较全部复现，包括完整检查点。再核对工作起点 `7e570310`。该版本已从 Replay Schema 2 迁至 3，新增 scenarioKey、opening、enemySteering，输入身份纳入场景与配置。比较结果仅有三场的 replay 哈希与旧基线不同。详细比对使用独立的三套编译结果，未修改旧 Replay 的版本或输入。

| 场景 | b15729a 导出 SHA-256 前 16 位 | 7e570310 | Scenario D 修订后 |
|---|---|---|---|
| archer-moc | 63b8634de62ed7e3 | 1b1d9fe4ecdd70f6 | c08f6de8946556bc |
| remembrance-moc | e7daa6d4aee0ad6a | 16cfd0f0129188d2 | 16cfd0f0129188d2 |
| break-moc | fe1bd96bda9c5f0b | 4510601621775a1d | 4510601621775a1d |

## 机制变化与排除项

1. 司铎的 MRelic_121_Main 在 OnBeforeSkillUse 施加。将原先 after 改至 before。独立测试在技能执行时读取同一目标的暴伤，普攻为 50%，战技为 68%，单体终结技为 86%。旧弓队对应的施放者是刻律德菈和花火，状态提交顺序及来源实例 ID 改变。详见 [equipment.md](equipment.md)。
2. 花火的敌方易伤获得独立受益实例。弓队在 AV 37.401820475823655 对 unicorn、griffin 和三只鹰批量提交，新增 1 个 commit、5 条 modifierAdded（序号 183 至 187）和 5 条 modifierRemoved（1631、1636、1641、1646、3591），恰好解释轨迹新增的 11 行。战斗末端修改器实例编号、修订号和检查点随之变化。弓队由 wave-one-17 升至 wave-one-18，输入指纹从 3b5f67c10d8fc29d 变为 2b0943641c700739。旧文件被版本保护拒绝，复核使用相同种子重新生成的合法输入。
3. 共享治疗改为提交基础量并在结算时读取治疗属性。逐字段比较记忆队与击破队的 history，变化均在提交的治疗指令。记忆队 330 条新增 scaling=base，其中 290 条另含 bonus 并更改 amount，首条位于序号 148。击破队 15 条只增加 scaling，首条位于序号 475。两队的结算量、检查点摘要、完整检查点及最终快照哈希与旧基线完全一致，7e570310 的两份 Replay 也能直接由新 Runtime 回放。

## 逐项比对

下列各列为 JSON.stringify 结果的 SHA-256 前 16 位。7e570310 与新结果逐项相同，无额外容差。输入列按 Replay.inputs 依次取 [kind,selected,actor,skill,window?.kind,window?.options]，不含受修订号影响的窗口 ID。随机列取 history 中 decision 的 [av,label,detail]，包含分布、随机数和结果。伤害列取 damage 的 [av,label,detail.actor,detail.target,detail.result]，治疗列取 healed 的 [av,detail.amount,detail.nominalAmount,detail.hp]。另核对最终 entities 和 av。上述投影只用于解释差异，CI 继续严格比较完整轨迹。

| 场景 | 输入 | 随机 | 伤害 | 治疗 | 最终实体 |
|---|---|---|---|---|---|
| archer-moc | 0cf3646cfbb41929 | c773852e48918f43 | e6f72869591a4f48 | 3e7f6b216724db60 | 55ad45a5f293a038 |
| remembrance-moc | 8f027160b308c40e | f7c45cb23de315ea | 87ae9db24c02a02c | d6bd58ec1449cf6a | b5db5a3e0651503f |
| break-moc | 5a565fec1cecabb1 | e0361b3061c26695 | 6659c23291f4c3dc | 6491442f76917646 | 4ea0eca543fdef9e |

## 复现

在每个版本的模拟器目录用下列命令生成独立回放。命令行输出文件要求不存在。7e570310 自带的历史基线尚未记录 Schema 3 的 replay 摘要，需对照上表区分。保留原检查器的全部断言与唯一既有排除字段 actionOrder.cycleRemainingAV，未在 CI 代码中增加豁免或自动更新步骤。

```powershell
pnpm build:headless
$dir = New-Item -ItemType Directory -Path (Join-Path '.video-evidence' ([guid]::NewGuid().ToString()))
foreach ($id in 'archer-moc','remembrance-moc','break-moc') {
  node examples/wave-one.mjs --scenario $id --auto --out (Join-Path $dir.FullName "$id.json") > $null
}
node scripts/check-ui-replays.mjs $dir.FullName
```

当前脚本检查已通过。共 320 项输入、25,680 条事件、697 个检查点。

| 场景 | 输入 | 事件 | 检查点 | 随机决策 | 伤害 | 结束状态 |
|---|---:|---:|---:|---:|---:|---|
| archer-moc | 78 | 3630 | 159 | 215 | 168 | waveCleared |
| remembrance-moc | 118 | 15694 | 277 | 1978 | 1823 | scenarioCompleted |
| break-moc | 124 | 6356 | 261 | 543 | 663 | victory |

这里验收延续原 UI 基线的默认种子 1 自动回放。三场各自的录像见证及 Scenario D 的录像验收另列。
