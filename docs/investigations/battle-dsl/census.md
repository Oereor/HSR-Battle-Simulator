# 静态普查

[详细分布](statistics/summary.json) · [派生核对](statistics/derived.json) · [全部类型](statistics/types.tsv) · [Event 值](statistics/events.tsv) · [On 前缀键](statistics/struct.tsv)

## 覆盖

|路径尾部|普通配置|布局|
|---|---:|---:|
|ConfigAbility|1,755|1,755|
|ConfigCharacter|3,063|524|
|ConfigAI|817|666|
|ConfigSummonUnit|78|74|
|ConfigCommonSkillPool|49|6|
|ConfigGlobalModifier|16|16|
|ConfigGlobalTaskListTemplate|10|10|
|合计|5,788|3,051|

另有 20 张 Excel 表，合计解析 8,859，失败 0，排除 0。布局仅观察到 BakeInfoLayouts、UniqueName、TypeId、Offset、Dependency 五类键。RelicAbility.layout.json 的 /BakeInfoLayouts/0/UniqueName 与普通文件 /AbilityList/0/Name 同名，支持导航。布局和 Excel 组未见字符串 $type，不混入节点数。

普通组 642,640 个带类型对象，1,430 种类型，174 种仅出现一次。8,279 个统计键包含动态命名，不能看作同等数量的字段定义。35,486 处字符串 Event 中 35,483 处位于 _CallbackList，共 216 种。另三处同为声音事件。70 种 On 前缀键还含 OnInsertAbort_Flg 之类变量，不能合并为事件数。

## 入口与引用

**Confirmed** 对 ConfigCharacter 根 SkillList 的 8,828 项，用同文件 Name 匹配 SkillAbilityList.Skill。19 项无非空入口，3,052 项没有同名组，3 项多组。唯一组的 5,754 项中，入口在首位 2,872、后续 2,837、未列入 45。分组首项不能替代 EntryAbility。黄泉实例见 [A-002](domains/A-skill-ability-task.md)。该对照不建立执行次序。

|引用位置，按出现次数|一个同名定义|多个|未匹配|
|---|---:|---:|---:|
|EntryAbility 全层级|7,791|0|1,125|
|IncludeTaskListTemplate.Name|4,847|643|0|
|TemplateName|0|0|1,460|
|Excel Ability 引用启发式|782|608|36|
|Excel SkillTriggerKey 等|163|11,697|1|

3,958 次显式模板调用在同文件有候选，包含多定义情形。TemplateName 可来自镜头，见 [E-005](domains/E-expression-template.md)。引用表只对非空字符串按角色类别与名称检索。大量技能键跨等级和角色复用。Excel 匹配只是一轮反查，须再按 ID、宿主和版本限定。汇总 summary.references 中状态按不同名称计数，definitions、uses 按位置计数，Excel 单组未匹配不等于跨组未匹配。

ConfigCommonSkillPool/Avatar_HimekoNovaAssist.json 的 /PoolList/0/SkillList/0/Config/Name 属于包装结构。该目录 PoolList 下共 98 项均为 Config.Name，单列于 derived.pool，未冒充直接 SkillList.Name 定义。目标别名的 795 种未匹配名称包括 Caster 等上下文名。未匹配可来自内建值、动态参数、包装、其他配置目录或索引缺口。未经逐项验证，不报告为断链。

## 组合与局限

3,404 种最近带类型祖先与子类型组合。55,706 个非空分组形成 43,062 种无序异型共现对。AddModifier 与 TargetAlias 在 20,908 组共现，而最近类型祖先 AddModifier 下有 33,468 个 TargetAlias。两项单位不同，均不证明条件分支可同时到达。类别、字段频率和代表指针通过 query 查询。

精确匹配 11 位大写 ASCII 字母的可疑名称有 215 种类型（2,352 次）和 358 种统计键（5,602 次）。仅标记不透明外形。BoxingGym 的 RPG.GameCore.Obsolete 只有一处，见类型目录。不能确认所在分支停用。表达式结构可统计，未解码运算或大整数哈希。
