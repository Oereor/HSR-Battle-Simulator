# AE 交叉复核

E 复核 A-001 至 A-003、A-006。黄泉 ConfigCharacter 的 /SkillList/0/EntryAbility 与能力 /AbilityList/0/Name 一致，分组 /SkillAbilityList/0/AbilityList 的第一项为镜头，第二项才匹配入口。保留 A 对关联与入口的区别。

E-006 回查 A-006 的战技调用路径及 /GlobalTemplates/1，两者同名，调用无显式参数。E-004 另有显式值和目标的反例。E-005 证明跨宿主同名及镜头 TemplateName 的歧义。处理结果为保留 A 的候选边，不认定统一传参、全局共享或名称唯一。传值时点与重入隔离待 E-003、E-004 的实验。坐标详见 [A](../evidence/A.tsv) 与 [E](../evidence/E.tsv)。
