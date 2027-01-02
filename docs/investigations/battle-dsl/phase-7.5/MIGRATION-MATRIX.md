# Phase 7.5 敌方迁移矩阵

基线 cc0a9661dc9ade5511e6060c910db8381b4e601d。统计单位为注册的 MonsterID，召唤模板和同型不同阶段部件分别计数。右列的事件行为不重复计作 MonsterID。模块位于 src/battle/profiles/rules/enemies。

|批次|MonsterID|模块及关联事件|状态|
|---|---|---|---|
|1|5013010、3003050、3013010、3024020|break-wave、elation-enemies、arbitration-knight|集成通过|
|2|4033030、403205002、2013010、2012010|break-wave、rally、arbitration-knight|集成通过|
|3|402301001、402302001、402201001|enemies|集成通过|
|4|5023010、5023011、5023012|elation-enemies|集成通过|
|5|4013010、4012010、5023020|acheron-wave|集成通过|
|6|3024030、8022012|black-sam|集成通过|
|7|5034010、503201002|fallen，spawn 和 break|集成通过|
|8|5014020、5012120|pam-king，order 和 helper|集成通过|
|9|4014020、4014012、4012060|hearse|集成通过|
|10|503501202、503202201、503203201、503202301、503203301|arbitration-king，gluttony-assist 和 magician-assist|集成通过|

按依赖组核销。共用装配文件的批次同步切换，避免保留跨批次旧实现。首轮 1、2、4、10 合并验证 7 文件 55 项通过。

第二轮 3、5、9 与 6、7、8 连同目录及双动复核，13 文件 150 项通过。最终全量及六场差分见 [验收报告](VALIDATION.md)。覆盖率 31/31 个已注册 ID、6/6 个辅助事件。只对历史支持范围核销。
