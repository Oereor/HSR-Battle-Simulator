# Scenario E 当前交接

> **PAUSED** · 当前版本请使用 [Profile 审计交接](../profile-semantic-audit/handoff.md) 中的 449 输入第一波聚合路线。下列旧脚本使用 086b372。

> **PAUSED** · 06f04f5 · 第一波 Q-E011 聚合阶段通过。第二波待恢复，全局共同见证未完成。以[最新交接](handoff.md)的 449 输入为准，以下旧进度按历史保留。

## 当前恢复入口

- 使用 video-verification/search-wave-one-aggregate.json，key 为 `d301edc04d0f481b10c5389acf3d0eb2dd302c80ba52a7ba7ac027b0d0f5060a`，父候选 search-accepted-prefix.json（343 输入）。412 输入的 search-resumed-prefix 是另一条历史路线。
- Replay 版本 `elation-30150:957e082a26122ad5a9f41d7b7746a363c7fcef25:ec9a83803df11f64:2f7f4bcfe6b95b69:e29cd8e6b8b66196:inputs-1-f5cf5fc2b95a88f3`。D027、D029、D030 见下方机制记录。
- 01:24 显示 2299713。01:25 候选四敌 HP 约 33%–38%、韧性约 34%，仅定性对齐。阿哈时刻火花同一次欢愉技击杀四敌。逐发分配未唯一确定。真珠 791561、火花累计 4174867、帧 1952 仍未对齐，Q-E009 容差不外推。
- 在仓库根执行下列只读复验（暂停时均通过），再从聚合文件的 449 输入 Replay 恢复第二波，核对第一个稳定窗口与原片。保留全部旧搜索、观测及严格前缀。

```sh
pnpm build:headless
for v in envoy salvo accepted resumed wave-one; do
  node scripts/verify-elation-$v.mjs || exit 1
done
```

## 以下为暂停前历史交接

main。机制资源顺序提交为 `43d19ce`，中断续射与延迟分裂提交为 `52cf22f`，其余提交以 `git log -4 --oneline` 为准。未 push。无适用 AGENTS.md。E15/E16 持续进行，E17 全局共同见证未完成。

## 本地资料与证据

- 原片 `../Game-Video/MoC-SW999.mp4`，SHA256 `54388a1d30f77fc3250ce3259695004a603b07850ee9ce1056ed51c112219f1b`。
- 私人配装 `static/sw999-team-config.json`，被忽略，不提交。归一化等价检查已通过。
- 锁定正式服4.7.0 TurnBasedGameData `957e082a26122ad5a9f41d7b7746a363c7fcef25`。
- 原尺寸缓存 `.video-evidence/sw/native/PTS.png`。动作粗索引至5316胜利页。`followup-observations.json`与`continuation-observations.json`保存新增独立读数。
- Q-E001–010已答。Q-E006为近似跳字，Q-E007在1647定位958402，1644自主读数纠正为946513。Q-E009仅接受1480/1544的±1，并允许相同状态天人的合法等价分配。截图未反推精确韧性。Q-E010支持行动完成后分裂再续射。

## 当前机制与恢复链

- D027普通豆盒/炸蛋先授资源再伤害。
- D029同盒全部目标先伤害再死亡，防止死亡笑点改变同盒后续目标属性。
- D030全场致命即停止当前强化普攻，保存实际已发数及剩余盒数。actionEnd或空场waveEnd执行天人分裂，再额外回合续射。恢复按剩余弹射/盒数重分组，完整100发/3盒/终击后消费强化层。
- Runtime只修正waveEnd反应召唤后排空同边界请求并取消清波，不含角色身份分支。
- 首次中断延长限时正面状态的分类以lifetime、来源、dot、breakEffect、debuff标记判断，完整性仍待验证。
- 当前默认 lineage 为 `search-box-continuation` → `search-968-continuation` → `search-continuation` → `search-second-continuation` → `search-accepted-prefix`。supreme、beans-order、group-order及旧随机搜索全部保留为历史，不能冒充当前指纹结果。
- 零容差前缀仍1464，202输入/64比较。原1480/1544各+1保留，七种仅累计策略均不能解释，不再重复枚举这七种。
- Q-E009接受口径至1820、PTS6769260，343输入，早期57项及新增28项同一路径匹配。第三次首盒前15/19发分配只是合法候选，首盒后保留66发/2盒。91/206/7为两次分裂之间，最终96/211/7。
- 当前版本66条单次改选搜索 `search-second-continuation-targets.json`，a29de934，66/66相容，限定范围pending0。未覆盖多处同时改选。

## 验证与后续

复验命令见 video-verification/README.md。最新全量72文件653项、类型、lint、架构检查/审计、UI构建、性质7、探索7通过。功能fixture已保留有效前26项并合法续建为70输入双波胜利，Replay一致。UI保留大块体积警告。D030后旧四录像回归与此前结果相同，A保留既有1点差异，B/C各一项证据不足，D仍完整共同见证。最新共享Runtime改动后浏览器10/10通过，52.5秒，沙箱监听EPERM后获准沙箱外复验。

约01:19–01:25原图已独立登记。`search-resumed-diagnostic.json`保存9种剩余盒种组合与固定合法目标分配，不能把值碰巧相等当作视频边界证明。最新接受前缀 `search-resumed-prefix.json` 已通过只读复验，412输入至2048、PTS7613550，约01:24.595，同一路径新增5项累计匹配。候选完成66发/2盒/终击，逐发选敌仍为假设。1952读数579613处于群体盒伤动画内部，尚未对齐稳定边界。优先读取该诊断和 `search-resumed-prefix.json` 及对应验证脚本，再从保存Replay继续，不重新取证已稳定的读数。逐发目标不唯一，后续应结合画面破条与死亡边界约束。

系统AVFoundation沙箱内Cannot Decode，获准沙箱外提取成功，按actualTime校验PTS。包下载曾被自动审批拒绝，禁止绕过。原图、原片、私人配装及本地诊断日志不提交。当前源码和文档变更应检查Git状态，保持原子提交，不push。


最新后续原图索引已扩展2060–2424，登记 `wave-end-observations.json`。真珠强化普攻后可读791561，敌方笑雷及再次行动可见，火花欢愉期间可读4174867。尚未对齐或计入共同路径。412输入恢复后的下一合法窗口为真珠选择技能，支持enhancedBasic/skill。不得沿用忽略目录next-window.mjs的任意选项作为录像输入，它仅为未验收探针。下一步从search-resumed-prefix按原画面建立真珠暴击、敌方行动与阿哈时刻的有界候选，逐分支保存。当前无已知失败测试，帧1952仍未对齐，全局见证仍未完成。

## Q-E011 最新优先恢复点

维护者新授权第一波聚合验收，已完成阶段核验。当前使用 `search-wave-one-aggregate.json`，449合法输入，父为343输入的search-accepted-prefix。旧412输入固定目标候选及全部搜索保留。01:24总伤2299713匹配，01:25四敌HP约33%–38%、韧性约34%，仅作原图定性分布相似判断，没有像素校准。剩余66发在合法目标间轮流分配，盒1/3。阿哈时刻内火花一次欢愉技击杀四敌，四个死亡均属于同一action，之后进入第二波，Replay一致。

先执行 `node scripts/verify-elation-wave-one.mjs`，随后可从该Replay继续第二波。无需再追逐第一波逐段目标。后续真珠暴击取yes、同AV首选、行动后continue均为合法候选输入。真珠候选总伤1010952.854556与原图791561未精确对齐，火花单技能2098480.090567与画面4174867的累计范围未对齐，均在检查点保留。第一波按Q-E011阶段口径通过，不能称为完整精确共同见证。源码与653项测试、10项浏览器验证均未因本次口径更新而变化。
