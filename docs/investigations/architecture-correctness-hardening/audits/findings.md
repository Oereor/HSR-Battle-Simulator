# 审计 726f869
行号按起始源码，函数名用于重构后定位。只读专项以 8a664ec 展开，后续差异仅首大、规则版本与搜索，已复核。before.tsv 为源、边类型、目标，before.json 记录强连通分量与双向排名。

|编号及性质|位置、证据与影响|处理及验证|
|---|---|---|
|P0-01 正确性|mortenax-blade openDomain:122 主动补 160，产生非法强化大招|已修 ada76cc，三组效率与储能|
|P1-02 正确性|runtime:211/1377 技能同名时投影第二项而执行第一项，负费用反向加能，state createEntity 非有限上限传播 NaN|本轮拒绝定义并测试支付|
|P1-03 正确性|opening:27 与 composition:36 暴露共享 rules，调用方改 maxUses 可重复花火秘技|隔离冻结，重复配置反例|
|P1-04 正确性|verify-scenario:188、search-observed:157、wave-one:28，null 回放被当新战斗，假胜利|显式拒绝，CLI 子进程复现|
|P1-05 隐式契约|acheron reactions:121 单一负面锁，外层被插入后可能重复或漏发|本轮合成中断验证，按行动区分|
|P1-06 验证|旧窗口 16 消失，强行按窗口数量对齐导致 2731 浮元伤害偏差|已修 726f869，验证新旧指纹隔离|
|P2-07 架构|equipment:7、break-equipment、敌方及场地共用 allies/shared，25 个消费者，角色目录承担跨域能力；刃:3 引入 state 仅为阶段查询|迁移公共 Profile 能力与只读阶段函数，图复测|
|P2-08 架构|scene:44–185 队伍、预设、工厂多处分派，未知 preset 回退，非布尔 steering 不可重放|统一注册及配置校验，四队比较|
|P2-09 正确性|app/research/exchange:25 导入允许负观测，与手动新增不一致|拒绝负值，DOM/解析测试|
|P2-10 技术债|verify-scenario:243 兼容不存在的旧引擎；app/main 引用 CLI 示例是有意共享数据|移除过时回退；仅允许此 JSON 资产，验证图和 CLI|
|P2-11 架构|原 graph 仅扫描 76 个 ts，漏 Svelte、动态入口及内联 type|扩展图、故意违规测试、CI|
|P3-12 保留|runtime:1305–1459 请求策略与 state:37 单向转换、执行栈、检查点共享事务，不能统一入队扣费|保留同一状态，独立测试阶段和预约；不拆平回调|
|P3-13 待证|equipment firstNight:261 多持有者取首个，叠影不同的优先级不明|暂不改，需双持有者交换站位实测|
|P3-14 合理|hearse:43–77、261 站位队列与 hpOwner，poems:3–28 原生角色诗歌，露莎卡:168 首位判定|有明示机制，保留，敌方与装备测试|
|P3-15 合理|index.ts 对外再导出、allies.ts 装配、types.ts 高扇入，包含类型时成环，值图无环|保留；禁止核心通过 barrel 反向加载具体实现|
|P3-16 合理|Controls.svelte:8、Field.svelte:18 历史检查时仍显示独立实时控件|保留 live 提交，e2e 历史卡牌隔离|
|P3-17 风险|scene.ts RemembranceData 双重断言，原生 JSON 元组长度未静态证明；progression 与 composition 处理配装和版本|保留受控静态数据入口，执行数据、波次、Replay 身份测试；不开放任意队伍|
|P3-18 合理|runtime startSkill、hit 与 modifier 时钟分别消费技能、攻击、伤害、行动身份，回调候选逐次提交|保留，额外战技与追击反例、事件哈希|
|P1-19 正确性|hearse execute n=9 预生成荣耀，命中致死后错误施加到灵砂|已改为命中后复查，hearse.test 中 1 HP 反例|
|P1-20 正确性|runtime random 单候选与 seeded 绕过窗口 ID 校验|validateOptions 统一候选检查，双模式负例|

时间轴推进、命中、击破、清波、嵌套通知依赖执行栈和当前提交，不能用 tick 代替 action。队伍互操作优先走 SkillUse、Effect 和事件；刻律德菈复制与 Archer 手动连发计数、召唤代次、虚拟韧性和结界到期分别见角色矩阵。随机探索不作为机制证据。保留历史研究脚本及旧数据，未以静态未引用作为删除依据。
