# 依赖和职责

运行 `node scripts/audit/graph.mjs` 输出源模块、type/value、目的模块，可重定向为 TSV。基线 44 个 TS 文件，183 条相对导入或再导出声明，静态值边未检测到环。按整条声明的 type 标志区分，混合声明按值计。动态加载和数据中的协议另查。

|层|实际方向|审计结论|
|---|---|---|
|场景与入口|scene → 固定数据、敌方、场地、Registry、Composer。app/battle.ts:545–590 读取通用投影、原始 counters 仅用于诊断|编队、初始条件、验收终点归场景。回调顺序与标定需显式适用范围|
|注册与装配|composition.ts:18–37 按 avatarId/form 唯一注册，:61–131 过滤来源、读取 stat/database-seed 并组合 equipment。profiles/allies.ts 为七角色装配根|可换队。自定义 Registry 仍共用内建装备工厂，PlayerData.id 同时承担实例和 Profile 标识。避免为尚无需求的插件系统拆层|
|角色|各角色只静态依赖 shared、formation 或 database-seed，未发现兄弟角色直接值导入。装备反向使用 allies/shared 通用辅助|62d9107 的移除直接调用有效。可在下次需要时将通用查询从 allies 移出，单纯目录名不构成缺陷|
|战斗|runtime → presentation、break、hit、formation、inspection、state，无具体角色。hit → damage/calculate、state。state 管理提交，timeline 管理自然时间|运行时协调执行帧、输入、事件、重放与转场，改动面较大。先测试身份和边界，再按独立变化原因提取。没有重写依据|
|属性与伤害|hit.ts:35–37,79–113 读取目标修正和有效防御，汇总后交给纯计算。伤害层无法从两个数字识别不可叠加组|叠加规则应在效果注册或生效筛选处决定。不要将全局易伤改为取最大值|

## 隐式协议和触发顺序

- runtime.ts:521–559 从当前实体、Modifier、移除回调和场地收集订阅者，按 priority 降序，同级保留收集顺序，执行时检查 active。不能把所有换位当等价。:639–681 的 SkillUse 按站位及 hook.id 升序，只取首个复制器。复制动作展开后原动作的 copyable 变成 false。不同机制可共享技能事实，不能把可复制性当施放资格。
- runtime.ts:923–953 的 afterAttack 只收存活在场者，额外伤害和 DoT 不走普通攻击结束。延迟 Attack 收束还需另查。装备使用角色名或内部技能名会绕过上述通用边界，见 EQUIP-001、003。多次触发不能只按 Hook 数判定，需按对应 Attack 身份计数。
- 合理联动包括 cyrene.ts:88,235–256 按 avatar 匹配诗歌，刻律德菈联动未支持时显式阻塞，其他非指定角色走通用祝福。天空之诗对风堇累计治疗有真实依赖。**ARCH-001** 的风险在生产者 cyrene.ts:204–208,248–255 直接写 ica-healing，跨模块读取 cyrene/castorice-poem、cyrene/evernight-poem 的自由 values。消费方 castorice.ts:18,40、evernight.ts:18,345、hyacine.ts:239 及其默认值可能静默失配。建议把键和载荷共同声明，按专属效果分别验证接收者、来源、失效和缺失路径，不引入全局角色判断表。
- 花火幻相是合理共享示例。sparkle.ts:79–92,135–161 普通伤害、击破与敌方详情共用 vulnerability。谜诡额外值依攻击者或快照判断，展示分列基础与条件项。未见把条件项无条件加入面板。直接击破才叠加该处穿透。持续伤害快照与施放者退场的所有组合未实测。

建议先将静态检查限定于 Runtime 无具体 Profile 值依赖、无循环和角色间新增直接调用的人工复核。更有价值的自动化是改名等价、技能资格正反例及多来源效果唯一性。
