# 初始基线

本目录的当前代码坐标均相对模拟器根目录，未标版本时取下表。JSON 路径按零基数组，行号按工作树源码。审计起始 main 与 origin/main 同步，四库 git status --short 均为空。

|仓库|HEAD|
|---|---|
|HSR-Battle-Simulator|15fc7e0c39e2391ac948a3d9ab67b19aef04c0a6|
|TurnBasedGameData|957e082a26122ad5a9f41d7b7746a363c7fcef25|
|HSR-Database|2b5601fe65206ea389d18860c8009c5adf3b59d8|
|StarRailRes|03907e798b46f9eb109a1f882055cdf49ce3d374|

scripts/{scenario,acheron,break,elation}.lock.json 的 /upstreamCommit 等于表中上游，/gameVersion 为 4.7.0。/databaseCommit 为 7c14aacfafed74592ecb6cef682a8bbc35a8071c，不能用当前 DB HEAD 代替。五包 /provenance 与本地 player.json 核对见 [B](audits/B-progression-equipment.md)。castorice-75 与 progression 两个 /snapshotSha256 对应 scenario 锁。Enka-API-Mock-Config 非 Git 仓库，下列 SHA-256 按 B 样本顺序记录，本轮样本与四锁原件不同，不用作旧预设重新生成的凭据。

1. 88307B8ACB4469457127567A37D9693CA705E14FE08CD7B7B3EB75B17B5CE0A0
2. 71407DB7D5FE36AE4605BD25B6BBE9A999C5C960C592E3B7AAC20C2B10E16ADE
3. 9E94C4D329AAA1C6A2DD25FA7E177A99928270351763DAF0F8BFDAB358F6D384
4. 9DBC76E6516DA0008AFF89C4400912AD9B7208A5A7CF899CFFE884945A6A6E33

## 规格依据

从 AGENTS.md、docs/architecture.md 和 docs/design 下八份规格读取约束。battle-runtime §内置养成、Schema 3、Profile 可观察边界和 runtime-decisions §工程契约限定证据与所有权。action-order §请求排序与恢复区分预约与启动。in-combat-stat §属性贡献、modifier-system §按目标互斥要求保持来源与实例。damage-calculation §计算约定与 break-mechanism §触发弱点击破分别保护乘区和实际削韧，不能把通用属性导入直接变成伤害修正。elation-mechanism §计入与独立生命周期要求保留参演行动与自然回合差别。

历史资料入口与当前判断见 [复核表](audits/historical-findings.md)。以锁定配置和当前代码测试约束工程契约，录像仅能说明对应规则、队伍和路径。验证结果见 [记录](validation-log.md)。
