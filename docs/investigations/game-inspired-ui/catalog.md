# 简体中文状态目录与覆盖核对

## 数据来源和更新

游戏文本取自 [DimbreathBot/TurnBasedGameData](https://github.com/DimbreathBot/TurnBasedGameData) 的[本地镜像](https://github.com/Oereor/TurnBasedGameData) 4.7.0，提交 `957e082a26`。游戏文本与标识的权利归各自权利人所有，项目的 MIT 许可仅适用于本项目代码。角色、敌人和技能沿用已锁定场景提取时确定的中文名称，开拓者保留命途。装备名另查 EquipmentConfig 和 RelicSetConfig。未导入完整 TextMap。

运行 `pnpm ui:text`，或 `node scripts/ui-text.mjs <TurnBasedGameData 目录>`。默认输入为同级仓库。脚本检查场景记录的 TextMapCHS SHA-256，通过 JSON.parse reviver 的 context.source 保留数字 Hash 的十进制原文，读取 AvatarStatusConfig、AvatarStatusConfigLD、MonsterStatusConfig、StatusConfig 和 StatusConfigLD。输出到 [目录快照](../../../src/app/catalog.generated.json)，记录表摘要、原始 Hash 字符串、StatusID、ModifierName、标签、图标路径、参数顺序和所需模板。常规构建使用已提交快照。

目录包含 25 个实体 Profile、153 条技能、25 件光锥或套装和 107 个状态映射入口。角色按 Profile 和 AvatarID 校验，技能按 Profile 和操作键映射到游戏 ID。召唤代次共享名称，场景中的单位选择仍由实例控制。普通流萤的转化状态是 10013106，本轮场景使用 form 1，故取 100131012（同名同描述）。开拓者 8006 的四魂文本按 TextMap 写作「袒护白鸽的冠冕」。

## 参数边界

- ReadParamList 的顺序对应描述中的一基下标。例如「完全燃烧」按 1、4、2、3 引用，另有未引用的第 5 项。参数名可能是动态变量、计算结果或装备配置键，不能直接把键或整个技能数组当作数值。脚本为每个已核准的键记录具体读取方式。
- `InspectionValue.value` 仍为当前检查对象的实际贡献。白值倍率另存 `whiteRatio`。减速 20% 和速度减少 40.92 点有不同含义。攻击转化、四魂共享和大丽花快照使用各自的击破特攻贡献，不复算转化公式。
- `InspectionEffect.parameters` 由当前检查点的只读角色及装备 inspection 回调提供，仅附加到相同来源且实例仍存在的效果。用于「共舞者」、大丽花结界、流萤强化条件、溃败和持续伤害提高。「溃败」注明只对装备者的即时击破伤害生效。完全燃烧的额外击破特攻贡献另行显示。
- 支持 `#n[i]`、`#n[f1]`、`#n[f2]`、百分号、施放者和换行。沿用模拟器截断显示语义。仅移除已知的颜色和换行保护标签，拒绝未解析的标签/参数，组件使用转义文本。
- 参数缺失时优先保留正式名称，使用当前贡献、真实条件和站点文案。花火光环分列普通易伤和持有谜诡的额外易伤。单层数值与层数上限不足时仅展示当前总贡献。状态面板和解除、计时语义仍由 Runtime 决定。
- 对三个注册场景分别核对默认和敌方干预模式，另核对流萤录像秘技及干预组合。八个有效输入指纹均未改变。单元测试验证检查历史、主动读取参数前后的回放、事件和快照一致性。

## 实测覆盖

使用三个注册场景的种子 1 自动回放，在每个输入检查点检查有生命且未离场的全部单位。忽略隐藏效果，按 Modifier key 去重，投影生成的光环受益效果以父键加 recipient 区分。下表是这些具体路径的覆盖，其他选择可能出现更多状态。

| 场景 | 可见键 | 正式名称 | 完整官方模板 | 正式名称及替代说明 | 未映射 |
|---|---:|---:|---:|---:|---:|
| Archer | 32 | 28 | 19 | 9 | 4 |
| 四忆灵 | 50 | 41 | 31 | 10 | 9 |
| 流萤 | 37 | 33 | 31 | 2 | 4 |
| 跨场景去重 | 106 | 91 | 72 | 19 | 15 |

未确认原生状态身份的键有 after-rain、bone、castorice-torch-speed、chargingAction、cyrene/demiurge-hp、fallen-ritual、hunger、ica-wound、netherworld、point-limit、seer、soft-thunder、sprout-feedback、sting-vulnerability、wither-fire。使用运行时名称及站点说明。

部分状态分类与原生配置不同。例如共舞者在官方表为 Buff，Runtime 归为其他。完全燃烧为 Other，Runtime 归为增益。侵蚀为 Other，Runtime 归为负面。19 个出现差异的键可由下列报告复查。仅记录差异，未修改分类。配置中的 CanDispel 不作为可解除性判断。

以下命令在一个空的本地证据目录重新生成报告。已有基线时可直接执行 `node scripts/ui-text-report.mjs`，默认读取 `.video-evidence/ui-before`。命令行输出不会覆盖已存在的回放。

```sh
pnpm build:headless
node -e "require('node:fs').mkdirSync('.video-evidence/ui-report', {recursive:true})"
node examples/wave-one.mjs --scenario archer-moc --auto --out .video-evidence/ui-report/archer-moc.json
node examples/wave-one.mjs --scenario remembrance-moc --auto --out .video-evidence/ui-report/remembrance-moc.json
node examples/wave-one.mjs --scenario break-moc --auto --out .video-evidence/ui-report/break-moc.json
node scripts/ui-text-report.mjs .video-evidence/ui-report
```
