# E 组 · 记忆队装备

两场验收由 `legacy-scene.ts` 的 `remembranceParty()` 共用角色快照。取证以 `remembrance-moc.json` 的 4.7.0、TurnBasedGameData `957e082a26122ad5a9f41d7b7746a363c7fcef25` 为准。以下指针均相对该提交 `Config/ConfigAbility/Equip/`，通过 git show 读取，未导入当前工作树的游戏数据。

|对象|文件及 JSON 指针|配置线索与拟合行为|
|---|---|---|
|23040|Equip32.json /AbilityList/1|Main 分开检查失血者和回合归属，主从共享一次触发。当前模型把死亡和退场都映射为拉条机会，终结技重开。Main02、Sub 在命中前提供无视防御。|
|23042|Equip33.json /AbilityList/0|Main 在持有者施技前依次处理可选我方，按当前生命扣血保一，累计扣血量。Sub 在忆灵施技前施加易伤，攻击后按命中列表结算附加伤害并清除累计值。|
|23049|Equip36.json /AbilityList/0|Listen 在忆灵施技前对主人建立未眠，死亡时检查未眠后回能。Sub2 按施加者替换，Sub3 为全局替换。当时保留异叠影诊断。[Phase 7.3.1](../phase-7.3.1/README.md) 已据维护者裁定改为按有效贡献取高。|
|24005|Equip31.json /AbilityList/0|战技后取 AllLightTeam，按持有者刷新，持续时间跟随各受益者。|
|124|Equip30.json /AbilityList/1|四件套 Main 在 OnStack 用两档严格小于判断速度，Sub 在召唤时传递开场暴击率快照。|
|125|Equip33.json /AbilityList/2|四件套 Sub 与 Sub2 共用主人回合的 Flag，治疗主从以外队友时触发。Buff 加速，Buff2 随父效果移除。|
|127|Equip36.json /AbilityList/2|四件套普攻或战技后检查在场忆灵数量，建立或移除主从生命和全队增伤两组光环。|
|319|Equip31.json /AbilityList/3|二件套在初始化、召唤和属性变化时按主人生命上限判断暴伤。|
|320|Equip31.json /AbilityList/4|二件套按主人速度两档大于等于判断，拟合为转换后实时读取速度的治疗量加成。|
|323|Equip37.json /AbilityList/2|二件套在自有忆灵创建时附加 Sub2，队伍加速随其生命周期清理。|

## 装配边界与进度

- 1407、1413、1409、1415 分别使用 23040 S1、23049 S1、23042 S1、24005 S5。四张光锥 S1–S5 的叠影参数来自属性解析结果，命途不符只保留白值。
- 九个件数门槛中，124、125、127 的二件套只有静态加成。124 四件减速和 319、320、323 二件的静态部分也由属性解析阶段注入一次。动态效果使用独立 Behavior，仅挂在持有者上。
- 已把十个动态工厂及专用辅助函数隔离至 `memory-equipment.ts`，由 `equipment.ts` 聚合。此步骤仍为 TypeScript 构造器，声明式转换及默认解释路径由共享适配工作统一完成，不能仅凭工厂隔离判定迁移完成。
- 工厂隔离后以单 worker 执行 `memory-equipment`、`memory-cones`、`cone-ranks`、`acheron-equipment`，共 294 项通过。新增用例覆盖 S1–S5 命途资格与白值、件数边界和静态去重、124 速度快照、319 阈值上下穿越与 323 退场移除。最终解释器接入后需重跑。
