# 开拓者·记忆和迷迷

依据 TurnBasedGameData 4.7.0 `957e082a26122ad5a9f41d7b7746a363c7fcef25`。以下 JSON 指针均以锁定版文件为准。两种身份共用行为工厂，各自保留 Avatar ID、行迹点位、星魂 ID 和有效技能等级。机制验证见 `tests/unit/remembrance-trailblazer.test.ts`。

## 身份、技能与行迹

- `ExcelOutput/AvatarConfig.json#/91–92` 的 `8007/0`、`8008/0` 均为冰属性记忆角色，终结技能量消耗为 160。两者直接引用同一个 AI。男、女 `ConfigCharacter/Avatar/Avatar_Player{Boy,Girl}_30_Config.json#/SkillAbilityList` 各自引用同形态的表现阶段，并共享男模板的普通被动、终结技充能和迷迷行为。对照两套 Avatar Ability 前 11 项，统一名称后的战斗任务相同，普攻弹道的附着坐标不同。
- `AvatarSkillConfig#/5296、5306、5321、5336、5351–5353、5363` 和 `#/5378、5388、5403、5418、5433–5435、5445` 给出两套对应的技能入口。`Skill01` 单体伤害。`Skill02` 无迷迷时负责创建，然后恢复开拓者能量。`Skill21` 在场时读取战技的治疗和充能系数，先治疗，再充能。`Skill03` 创建或复用迷迷，终结技充能和开拓者回能进入后续群攻。攻击者读迷迷攻击力，技能使用者是开拓者。见 `ConfigAbility/Avatar/Avatar_PlayerBoy_30_Ability.json#/AbilityList/1、5、7、10–11` 和 `ConfigAbility/Servant/Servant_PlayerBoyServant_30_Ability.json#/AbilityList/6`。
- `Avatar_PlayerBoy_30_Ability#/AbilityList/13` 的秘技对受领域影响的首波敌方单位在优先级 −80 时施加行动延后，在 −60 时造成冰属性群伤。`ConfigSummonUnit/SummonUnit_PlayerBoy_30_Config.json#/TriggerConfig/CustomTriggers` 在场景为敌人施加迷宫状态 `800701`，用于判断是否受影响。正式开战配置的领域选项记录该状态成立。
- 额外能力 B1 首波拉开拓者 30%，首次召唤额外为迷迷充 40%。B2 在迷迷普通忆灵技伤害前充 5%。B3 按声援接收者 `MaxSP` 在 100 以上的完整 10 点档位增加 2 个百分点，上限 20 个百分点。`AvatarSkillTreeConfig#/4647–4649、4710–4712`、`Avatar_PlayerBoy_30_Ability#/AbilityList/14`、`Servant_PlayerBoyServant_30_Ability#/AbilityList/1/OnStart/0` 和其 `#/GlobalTemplates/0/TaskList/1`。
- 【未完的尾声】为 `8007501/8008501`，`PointType: 5`、`PointSpecial1`，无晋阶或普通材料前置。`AvatarSpecialSkillTree#/0–1` 把 Point21 指向强化普攻 `800708/800808`。`TextMapCHS.json:477424–477428` 确认翁法罗斯剧情解锁，维护者确认激活点会出现在 Enka。锁定 HSR-Database `7c14aacf` 的 `src/lib/domain/training/skill-tree.ts:70–83` 将其作为固定剧情节点处理。正式解析从 Enka 或合成养成按实际激活点启用。
- 剧情点激活时，完成终结技后获一层【史诗】，从点位参数读取两层上限。迷迷在场且开拓者没有临时禁用映射时才能使用强化普攻。迷迷离场不清除开拓者已有史诗，复召仍可以消费。强化普攻先消耗一层，清理迷迷的控制，再结算两名攻击者各自的群攻，最后充能。见父、子状态 `Avatar_PlayerBoy_30_Ability#/GlobalModifiers/MAvatar_PlayerBoy_30_UltraState`、`#/GlobalModifiers/MAvatar_PlayerBoy_30_UltraState_Sub`、`#/AbilityList/3/OnStart` 及 `Servant_PlayerBoyServant_30_Ability#/AbilityList/2`。

## 迷迷实体和充能

- `AvatarServantConfig#/1` 绑定 `18007`、角色模板 `ConfigCharacter/Servant/Servant_PlayerBoyServant_30_Config.json`、AI `ConfigAI/ComplexSkillAIGlobalGroup/Servant/Servant_PlayerBoyServant_30_ComplexSkillAI.json`，以及技能 `1800701、1800703、1800705、1800706、1800707`。生命上限为天赋对应等级的比例乘养成生命上限加固定值，速度独立取天赋的固定值。其它头像养成种子沿用现有忆灵属性继承路径。`SyncPropertyExceptList` 排除六项速度属性。模拟器保留迷迷独立生命、位置、行动和状态，普通能量流向开拓者。常规能量上限谓词按维护者裁定同步读取忆师上限，独立充能采用自己的 0–100 计数器。详见[忆灵属性研究](memosprite-mechanics/stat-inheritance.md)。
- `Avatar_PlayerBoy_30_Ability#/GlobalTemplates/0` 在迷迷不存在时才清空 `TeamAddSP` 并创建新一代迷迷。`Servant_PlayerBoyServant_30_Ability#/AbilityList/8、9` 分别给新一代初始充能，并在其离场时拉开拓者。B1 额外充能仅在首个代次生效。开拓者死亡由共享所有权清理迷迷。当迷迷离场后，光环子状态随其根状态移除。已施加的声援拥有独立持有者、时钟和伤害回调。波次衔接保留活迷迷及充能、史诗和普通能量累计，遵循现有自然行动槽的波次重置。
- `Avatar_PlayerBoy_30_Ability#/GlobalModifiers/MAvatar_PlayerBoy_30_Halo_ListenSPChange` 给在场队友及后续创建的友方实体监听正能量变化，仅活迷迷存在时累加。主被动 `#/AbilityList/12/Modifiers/MAvatar_PlayerBoy_30_Passive/OnDynamicValueChange` 按天赋门槛整档增加充能，扣掉用过的量，保留余数。维护者裁定计算实收能量，带能量恢复效率的回能按结算后的实收值累计，满能溢出不计。击杀、受击、技能、外部和装备回能均由同一能量事件管线发布。
- `Servant_PlayerBoyServant_30_Ability#/AbilityList/7/Modifiers/MServant_PlayerBoyServant_30_Passive/OnDynamicValueChange` 先把超过上限的值夹至上限，然后置下一槽行动值为零并启用 `Skill11`。达到阈值时若迷迷是自然回合拥有者且尚未启用该技能，还把当前技能的行动消耗置零。运行时先完成当前技能和已合法预约的插入动作，再进入下一普通槽。普通 `Skill01` 在充能不足时自动执行，按锁定技能参数进行随机弹射和末段群攻。`Skill11` 选择合法友方后清空充能，对非迷迷的目标拉条并施加声援，最后结算迷迷技能的普通回能。见同文件 `#/AbilityList/1、5` 及 `#/GlobalModifiers/M_PlayerBoyServant_30_EnableSkill`。AI 的 `AlwaysDoAutoLock` 用于自动预选，手动声援仍使用友方目标输入。

## 声援与星魂

- 暴伤光环由迷迷持有。`Servant_PlayerBoyServant_30_Ability#/AbilityList/7/Modifiers/MServant_PlayerBoyServant_30_Passive` 监听迷迷的 `CriticalDamageBase` 变化。其子状态 `#/GlobalModifiers/MServant_PlayerBoyServant_30_CritDmgUp` 把固定值与按基数派生的部分一起写入 `CriticalDamageConvert`，避免派生回写自己的基数。
- 直接声援与 E1 关联声援由 `#/GlobalModifiers/MServant_PlayerBoyServant_30_UltraBuff` 管理，消耗获益者自己的回合。主状态移除时其副本移除，直接施加覆盖副本。`OnAfterHitAll` 读取 `Result_FinalDamageBase`，判定 `ByIsHitAllCallBackStack`，并声明 `DealAfterRootHitEnd`、`CanTriggerLastKill`、`IsConvert` 以及 `OverrideAttacker=ModifierOwnerEntity`。维护者裁定以敌方实际记入的伤害为比例基数，忆灵与忆师用同一比例。运行时按持有者记录独立真实附伤，无削韧、暴击或普通攻击结束回调，击杀仅在该伤害实际令敌方阵亡时记给其持有者。共享命中后回调也覆盖直接击破、超击破、附伤、DOT 和欢愉伤害。冻结、裂伤等弱点击破状态的后续伤害经自然回合的击破状态流程发布。
- `AvatarRankConfig#/540–551` 的 E1 暴击率增加 10 个百分点，双向覆盖忆师与所召忆灵。E2 在其他友方忆灵正常技能或插入能力开始时回能 8，每次开拓者自然回合恢复触发额度。E3 提高忆师战技及天赋与迷迷被动等级。E4 在符合 `MaxSP <= 0` 的友方主动出手时充 3%，并给此类接收者额外增加 6 个百分点声援倍率。E5 提高终结技、普攻及迷迷主动技能等级，含强化普攻。E6 固定迷迷代打的 `PlayerBoy_30_Ultra` 的暴击率为 100%。对应 `Avatar_PlayerBoy_30_Ability#/AbilityList/15–16`、`Servant_PlayerBoyServant_30_Ability#/AbilityList/6/Modifiers/M_PlayerBoyServant_30_Rank06` 和 `#/GlobalTemplates/0`。

此记录区分原始配置、维护者对记入口径和养成的裁定，以及本地自动验证。尚无本轮实机录像。配置未公开说明跨入战场后独立状态的原生全局同 AV 排序实现，模拟遵循项目已建立的稳定自然行动顺序。
