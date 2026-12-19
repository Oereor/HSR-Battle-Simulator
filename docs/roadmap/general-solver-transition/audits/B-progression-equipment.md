# B · 养成数据与装备组合

## 核对基准与结果

模拟器使用 [基线](../baseline.md) 的 15fc7e0。上游为 TurnBasedGameData 957e082a26122ad5a9f41d7b7746a363c7fcef25，游戏 4.7.0。五个生成包 wave-one、remembrance-moc、break-moc、acheron-moc、elation-moc 在 src/battle/data 下的 /provenance/databaseCommit 均为 7c14aacfafed74592ecb6cef682a8bbc35a8071c。HSR-Database 当前 HEAD 为 2b5601fe65206ea389d18860c8009c5adf3b59d8。两版 git diff -- api/_player/enka src/lib/player 为空。当前 src/lib/generated/runtime/player.json 的 SHA-256 为 56a22f8ac0589b8fd7cabf36b12b5cb4698a31b50ceefe8ab92409d133dca4ef，与五包一致。

本次以 Node 24.21.0 只读检查四份本地样本。按文件名字典序编号，省略账号标识与角色配装。对每份执行 decodeEnkaResponse → adaptEnkaProfile → 逐条 collectPropertyContributions(build, runtime)，按 avatarId 与五包 players 做交集。按 runtime.relics[tid].setId 在单个角色内计件。统计仅表示数据可读，未启动战斗。

|样本|条目|命中角色 ID|带 rank|带 enhancedId|遗器件数范围|静态诊断条数|
|---|---:|---:|---:|---:|---|---:|
|1|7|1|1|1|1–6|0|
|2|1|0|1|0|6|0|
|3|6|6|4|1|6|0|
|4|8|6|1|0|6|0|

22 条均有光锥与技能树，未覆盖空光锥、exRankList 或无技能树。部分副词条省略 step。13 条命中 avatarId，形态、星魂、装备及行为支持仍需逐项判定。合计有 10 个目录外光锥 ID 和 10 个目录外已激活套装 ID。即使静态诊断为零，求解也不能默认放行。

## 数据链和发现

**B01 · 已确认的历史配置限制，Phase 1。** scripts/extract-wave-one.mjs:13–110,279–316 枚举五个场景和预设团队，按 avatarId 唯一匹配，强制指定 coneId 和六件遗器。样本 1 有一件遗器的条目，本就不满足该契约。脚本 224–242,326–354 从 rawLevel 按已解锁星魂对指定技能加级，再按 SkillID 和等级找行，行迹参数按 form、pointId 和原级找行。技能映射另有特定场景分支。DB 的 stat-synthesis.ts:330 起含展示用增级，不能把展示等级再送入同一函数。验收用同一角色的不同配装、等级、星魂及裸装，要求重建技能与贡献，旧预设仍可独立验证。

**B02 · 已确认的字段损失，Phase 1。** DB api/_player/enka/decode.ts:125–207,233 对缺失 rank、promotion、worldLevel 补零，限制光锥叠影 1–5 和遗器部位 1–6。adapter.ts:4–58 输出 traces.rawLevel、enhancedId、光锥晋阶和词条，不保留 exRankList。脚本 355–360 仅在 acheron 或 elation 从原始 JSON 回读。上游 ExcelOutput/AvatarExRankConfig.json#/2 和 acheron-moc.json 的黄泉 exRanks[130801] 可作探针。scene-types.ts:40–46 的 LightConeData 也未声明脚本 372–377 实际输出的 promotion。若仅取现有适配结果，增强相关配置可能丢失。解析时从同一原始条目保留 exRankList 与 worldLevel 是否存在，不能按 avatarId 二次联表。验收增强形态、重复角色快照、显式零与缺失，以及光锥晋阶往返。

**B03 · 已确认的组合限制，Phase 1。** src/battle/profiles/queries.ts:60–80 默认按来源、效果键、持有者匹配。state.ts:743–755 对相同持有者和替换组执行互斥，variant 不同会给出不支持诊断。光锥 23042、21056、23025 和 23053 团队推流分别在 E78–86、B108–124、B49–66、H55–64 使用叠影 variant。判定发生在真正施加时。tests/unit/evernight-profile.test.ts:203–228 直接组装两份 23042，确认同叠影保留一份易伤且余额独立，异叠影诊断。当前可信目录只含叠影 1 的 23042，这个用例不代表普通导入已接受第二档。正式求解应在可预见的冲突处提前报告，条件性冲突由运行时兜底并中止该候选。异叠影优先级仍需实机。

**B04 · 已确认的映射限制，Phase 1。** 脚本 308–314 用 runtime.relics[tid].setId，composition.ts:75–108 却取 Number(tid.slice(1,-1))。对 790 条 runtime.relics 逐项比较，有 6 条不等，均为上游 ExcelOutput/RelicConfig.json#/272–277 的 CUSTOM。55001 与 55002 对应 101 的躯干和脚，切片得 500。是否允许普通玩家穿戴此类物品未确认，现有样本未证明实战错误。按权威 ID 查询部位、套装、词条组和上限，再显式处理模式资格。验收这两件要么映射到 101，要么报明确模式限制，不能计为 500。

## 属性来源与行为分界

- DB src/lib/player/stat-synthesis.ts:109–227 按晋阶基础值与每级增量乘以等级减一合成角色和光锥白值。光锥按叠影读静态被动，此处不检查命途。runtime-data.ts:60–73 主词条值为 baseValue + levelAdd × level，副词条值为 baseValue × cnt + stepValue × step，省略 step 按零。按词条组和词条 ID 查表，累计已达到件数的所有静态档，激活行迹按类型提供贡献。未知项产生 diagnostics，调用者须处理。
- composition.ts:87–145 重新过滤来源。错命途保留光锥白值，去除被动和工厂。E17–28 对缺 path 的旧快照使用七条 ID 映射。progression.ts:40–100 对比生成的光锥对象、单件遗器、套装档、行迹及贡献多重集，再按稳定顺序重建种子。tests/unit/composition.test.ts:204–250 覆盖换装及陈旧参数拒绝。历史 BUILD-002 的相关反例已有保护，但保护依赖目录且自定义 registry.verify 可选。
- E465–482 只挂载命途相符光锥、满足件数且非空 ability 的套装，缺工厂立即抛错。空 ability 走静态路径。角色 Profile 与装备分开注册，行为依赖通用事实、技能类别、所属关系和属性查询。H4 直接复用欢愉资源查询。TID 切片、旧 path 回退和按首个符合条件的召唤物取目标（E368–372）不应成为扩展契约。
- 对五包 /players 的 20 条记录，按 EquipmentConfig.EquipmentID → SkillID 与叠影检查命途和 ParamList，按 SetID/RequireNum 检查已记录档位的 AbilityName 与 AbilityParamList，另核对静态被动贡献条数与上游 AbilityProperty、PropertyList 长度，均无差异。此次未重新生成全部文件或逐个证明回调与实机等价。

## 与历史调查交叉核实

1. 历史 architecture-audit/progression-and-equipment-audit.md 的 EQUIP-001–003 对应上游 Config/ConfigAbility/Equip/Equip33.json:5–31,82–346,376,1449–1475。Sub 按施加者分开，OnAfterAttack 以 AttackTargetList 结算，忆灵技另触发 Replace 易伤。E72–116 已使用 gameplayType、summoner、实际目标及待死亡集合，移除了仅限小伊卡与技能名判断。tests/unit/evernight-profile.test.ts:187–228、castorice-profile.test.ts:388–425 保护长夜与死龙。不能把旧缺陷继续标为当前必现。
2. 上游 Config/ConfigAbility/Equip/EquipmemtAbility.json:5104–5232 的 Ability21015 由 OnBeforeHit 检查本来源的攻陷，失败时按参数 0、2 加状态，OnStack 用参数 1 减防。回调名无法确定首段伤害读数时点。保留 docs/investigations/damage-expansion/scenario-c-video-verification/repair-report.md:11 的 SCV-003 和 B68–87 的首普通段后施加顺序。后续回归需比较首普通段和同段超击破使用的防御。

## 清单读法

[装备支持度](equipment-support.tsv) 含 18 个光锥、20 个套装共 30 个档位，以及样本额外出现的 10 个光锥和 15 个套装档位。C、D、S 分别代表上游 ExcelOutput 下 EquipmentSkillConfig.json、EquipmentConfig.json、RelicSetSkillConfig.json，#/ 为零基 JSON Pointer。21046 附加 progression.json 的 75 级叠影 1 档。E、B、H 后数字是 src/battle/profiles 下 equipment.ts、break-equipment.ts、elation-equipment.ts 的行号，P 为 src/battle/progression.ts。静态一栏仅列被动属性，不含白值。样本新增项按当前默认战斗装配能力判不支持。目录内各项按自由实例化口径保守判部分支持，限制列包含待验情况，不表示已证实错误。完整支持必须同时满足合法输入域、属性、行为和组合条件。无效配置按实例判定，不作为装备固有属性。
