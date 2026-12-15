# 进度

0 已核对版本、配置、视频时钟及基线测试。[覆盖矩阵](mechanics/coverage.md)。1、5 调查中。2–4、6–9 待验证。

数据已生成。node --experimental-transform-types scripts/extract-wave-one.mjs --scenario acheron --check 可重验。Database 以 break.lock 同一 7c14aacf 存档重建，校验实际生成物。4014012 模板 HP 仅为静态值，共享关系尚待核实。2 开始处理特殊能量、独立伤害分类、普通召唤排除和待死亡。

3–4 已有三名新角色、装备、两波敌方、开战配置与场景注册。首轮功能脚本跑通两波，不能外推所有敌方分支。5 见 video-verification 目录。6–7 从开场开始搜索。8 已有浏览器截图。9 待回归。

## 最终状态

|阶段|结果|证据|
|---|---|---|
|0|初始目录、版本、基线和矩阵已建立|PLANS、README、mechanics/coverage|
|1|角色、敌人、花火、装备和场地研究完成本场景所需范围|mechanics 各专题、decisions|
|2|资源、插入、攻击分类、生命容器、历史读取已接入|docs/design/battle-runtime.md 与专项测试|
|3|角色与敌方接入，保留证据级别和适用范围|mechanics|
|4|种子 1 双波胜利 207 输入|functional.mjs|
|5|校验全部操作与观察 PTS|video-verification|
|6–7|全局合法回放获胜，非穷举，全部已编码战斗读数通过|report.json、witness.json、prefix.md|
|8|浏览器 8 项通过，4 张截图已更新|mechanics/ui.md|
|9|回归和交付状态见 validation-log 与 README|旧弓队差异保留|

下一步研究优先项为首开结界储能与未覆盖的异常分支。复现无需继续搜索。
