# Scenario E 当前交接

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
