# 输入与等价证明

- main，HEAD 858ea7a4aca79b691ded95d9e841e502d0b23b27。已有 .gitignore 改动由维护者保留。
- 游戏 4.7.0，TurnBasedGameData 957e082a26122ad5a9f41d7b7746a363c7fcef25，HSR-Database 7c14aacfafed74592ecb6cef682a8bbc35a8071c。漆黑残响 2026-12-14，组 1037，日程 201037，关卡 5612，节点 1，Stage 30127121，紊流 3030150。表指纹见 scripts/break.lock.json。
- 场景 moc-1037-5612-1-break，规则 break-2:3ddb2bcde4b40965，Schema 2。Observed 录像开场版本 break-2:3ddb2bcde4b40965:inputs-1-f232d69e370b26d3。运行时只接收有序秘技角色，保留被动、装备、入场初始化。路径、时间、观测均不进入指纹。
- MoC-Firefly.mp4，SHA-256 d3bea96349f288a3b8ddeb195803d2cbac66a3838ea14344873e870ef64d36e3，669861418 字节，H.264，2560×1440，17314 帧，时间基 1/90000，PTS 0–25970936，时长 288.58276 秒。按 MP4 轨道时间戳定位，OpenCV FFmpeg 解码，2 秒概览加局部密采。禁止以平均帧率换算索引。
- enka-character-config.json，SHA-256 2e05162f8a7274a342818a53edd70a0b950f5d259147dbad9649cc783effa815。旧快照 7f7d7be49cf5202ba48b6e64e0d15f4a7e1a4934233752ed9bf9e0dee24e95ac。默认提取器正确拒绝不同原件。专用只读检查保留候选原件哈希输出，按 LF 验证上游 JSON 的锁定哈希，复算全量数据后仅将来源哈希映射回旧值进行比较。技能点与整个 fixture 一致，未更新旧锁。无法由录像单独识别每条遗器副词条。
- playerRuntime SHA-256 56a22f8ac0589b8fd7cabf36b12b5cb4698a31b50ceefe8ab92409d133dca4ef，MoC bc25295616fdffd6be6e29de159a56ddda2a7669152ee9cd300842710dfc1251。

角色及光锥均 80 级，每人六件遗器。下表等级已计星魂，详细行迹、词条、属性种子与参数见 [原锁定养成](../builds.md) 和 src/battle/data/break-moc.json。

|站位|形态|星魂|普攻/战技/终结技/天赋|光锥/叠影|套装|
|---|---|---|---|---|---|
|流萤|1310 强化1|1|6/10/10/10|23025/1|铁骑4 铸炼宫2|
|大丽花|1321|0|3/6/10/10|21015/5|铁骑4 铸炼宫2|
|忘归人|1225|0|3/10/8/10|24003/5|铁骑4 铸炼宫2|
|同谐主|8006|6|4/7/10/12|21056/2|钟表匠4 翁瓦克2|

## 修复后输入

沿用游戏 4.7.0、原场景标识和 Schema 2。上游 InitialDelayRatio 已加入五个敌方模板。规则 break-3:6b457c4369f1cbd7，带录像秘技的身份 break-3:6b457c4369f1cbd7:inputs-1-e7c03badc852cdbf。与旧机制回放保持版本隔离。重新运行原件等价检查通过。
