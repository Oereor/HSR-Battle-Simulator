# A · 角色实例化

## 审计口径

[清单](character-support.tsv) 覆盖 profiles/allies.ts:28–末尾的 18 个 avatarId/form 组合及其附属 Profile。代码坐标以下相对 src/battle。入口取自实际 composeBuild 返回的 profiles[].skills，自动监听和开场能力另列。五包共 20 条记录，花火与风堇各出现两次。tests/integration/legality.test.ts:5 也要求 18 个角色。每个角色以部分支持计，未将未触及的分支或当前快照以外的配置推定为完整。角色名同名的 ts 文件即清单代码定位，poems.ts 是共享协议。

## 数据流与裁定

- A-01 已确认限制。composition.ts:14–53 按 avatarId/form 选 CharacterDefinition，冻结开场规则、限制最高星魂。scene-types.ts:17–61 的 PlayerData 同时携带原始输入和派生参数，ServantData 另传且继承字段为 unknown。composition.ts:75–178 复制输入，按件数和命途过滤贡献，再经内置 verify、Profile 工厂和装备组合生成实体与行为。EntityProfile 保存技能、回调和参数闭包，BattleState 管理当前实例。不要让同一玩家在两个队伍中共用可变实体。
- progression.ts:1–32,40–96 的 catalogue 来自五包、75 级遐蝶、刻律德菈低级和战技变体。精确匹配等级、晋阶、技能、技能点、额外星魂、光锥和遗器 donor，只有历史记录能供系数。换装及删除非技能行迹已有自由度，新增一件合法但目录外的遗器仍无法通过。保留形态检查、技能关联、星魂表、所属忆灵、部位、件数、来源多重集及固定累加顺序。把 donor 比对替换为锁定表重算，拒绝用户指定派生参数。自定义无 verify 的注册表不作为正式导入捷径。
- A-02 已确认范围。scripts/extract-wave-one.mjs:224–242,335–370 从原始点位求有效等级，按 SkillID 精确应用星魂一次，按原级读行迹。上游 ExcelOutput/AvatarSkillTreeConfig.json #/4560、4566、4576、4586 的 LevelUpSkillID 对应 800601–4，AvatarRankConfig.json #/536、538 给战技及天赋各 +2、终结技 +2 和普攻 +1。break-moc.json#/players/3 的前四点为 3/5/8/10，技能为 4/7/10/12，无二次增级。minimumSkillEidolon 为 5。逐档保留前 n 个 ranks 并设置 eidolon=n，其余不动，E5–6 通过，E0–4 缺低阶数据。其他形态通过档见清单。不能把 E6 的参数直接降到 E0。长夜月代码有 E4、E6 分支，遐蝶有 E6 分支，注册表仍只到 E2、E0。
- A-03 已确认校验缺口。上游 ExcelOutput/AvatarSkillConfig.json#/7127 的 151129 Lv2 参数为 0.1/0.6/0.2。取 elation-moc.json#/players/3 的 1511，将 ascension 每行 params 各加 1。两次 composeBuild(profileRegistry, {slot:1, build}, 6) 均通过，成员 inputKey 同为 fcb5d67ce8d092d9。清空数组则抛 Missing ascension。aeon-aha.ts:29–41,88,99,138 实际用它计算返还、无视防御和暴击，PlayerData 未声明该字段，verifiedBuild 没有比对。Profile 自己的 inputKey 从 a292df999c42f440 变为 3e547c8d0e59984e，replay-identity.ts:30–38 还对 profiles 取指纹，因此本例不能推断整份 Replay 身份相同。Phase 1 把升格纳入正式解析和校验，改写的派生行不得进厂。
- A-04 已确认组合限制。scene.ts:184–210 在特定队伍内组建参演名单、上限、优先级、中立阿哈和开场。同时 profiles/elation.ts:5–7 的旧资源键含场地编号。仅移植单个欢愉角色不能保证配套中立行动存在。改按队伍能力聚合参演者，场地只提供环境修正，跨场地测试有无欢愉角色和重复注册。旧键保留给旧规则。cyrene.ts:89–100,236 和 poems.ts:28 的专属对象按角色身份查询，不能删除这种机制白名单。新对象需区分普通赠礼与未实现的专属诗歌。
- A-05 风险。composition.ts:125–134 的复制及 progression.ts:18–32 的目录快照隔离外部修改。固定 ica、evey、netherwing、demiurge、fuyuan 是 Profile 名，召唤代次和 owner 仍需独立。相同 avatarId 在同队已拒绝，未证实跨 Runtime 串写。不能仅依赖 shallow freeze 来保证自定义工厂无状态。

## 继承和反事实

风堇 hyacine.ts:101–126 以持有者 HP 和比例生成、速度覆盖为零，固定 slot 5。昔涟 cyrene.ts:123–147 按大招比例缩放静态生命、保留比例来源。长夜月 evernight.ts:60–79 继承主人的属性再覆盖 HP 和速度。遐蝶 castorice.ts 的 newbudLimit 还读取队伍最高等级，缺均衡且最高等级不足 80 时返回 undefined，必须保留未知状态。该文件 92–138 行 独立计算龙生命、速度及主人位置。灵砂 lingsha.ts:43–54 构建不占位的行动事件。刃和流萤的倒计时均是中立实体。四忆灵需要匹配的 servant，未证明任意档的生命、动态继承和重召都正确。为每种继承策略保留出生快照、实时贡献和离场清理的独立验证。

本轮对五包每个玩家以 slot 1、worldLevel 6、对应 servant 穷举 n=0…6 的截断装配，记录成功范围。另从 wave-one 的风堇删除 1409103 后可装配且 inputKey 改变，queries.ts:22–27 与 hyacine.ts:48–56 有激活判断。所有 18 个工厂源码均引用各自三个主要行迹 ID，不能据此推断每个回调都检查了解锁。用同一 remembrance-moc 定义构造两个 seed=1 Runtime，A.advance 后 B 初态 JSON 不变，B.advance 与 A 首个 waiting 快照一致。此探针只覆盖首窗口。

复用 tests/unit/composition.test.ts:116–174 的 24 排列、移除秘技及输入副本，175–253 的 75 级、移除光锥、跨角色换遗器、星魂降阶和战技变体。tests/unit/cyrene-profile.test.ts:300 起验证非历史受益者，evernight-profile.test.ts:203–228 验证换穿。Phase 1 再补自由低等级、首位互换、不同形态与新装备，Phase 2 用同一队换节点复核场地能力。
