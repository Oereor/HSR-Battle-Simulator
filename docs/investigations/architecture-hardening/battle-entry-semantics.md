# 进战回调

Observed · 四秘技遐蝶开战，长夜先于死龙，换位不改变已检查状态。以下路径相对上游 957e082a Config/ConfigAbility/Avatar/Avatar_{角色}_00_Ability.json，零基下标。

- Configured · Castorice /AbilityList/10/OnStart/4 创建死龙，/8 对 CasterServant 执行 ModifyActionDelay(-1)，/9 有星魂条件。StageAbility_Maze_Castorice_00_Modifier/_CallbackList/0 的 OnEnterBattle(-81) 属首波扣血，不能用于召唤排序。
- Configured · Evernight /AbilityList/14/Modifiers/MAvatar_Evernight_00_Passive/_CallbackList/1 的 OnEnterBattle(-92) 首波传 DV_Delay=-1 给 TAvatar_Evernight_00_TryCreateServant。/GlobalTemplates/7 在无存活自身忆灵时创建 11413。Servant/Servant_EvernightServant_00_Ability.json /AbilityList/8/OnStart/0 BattleCry 设置自身行动延迟为零。
- Configured · Evernight 14 PointB2、15 Maze，Hyacine 8 群疗，Cyrene 12、14 均有 OnEnterBattle(-80)。Castorice 9 RefreshMaxSpecialSPFlag 使用 10001。
- Derived · 分开 OnStart 和挂载回调，局部顺序 -92 → -81 → -80 与观测相容，分别提交拉条批次。
- Unknown · 04-callback-trigger/report.md 和 callback-sites.tsv 无法证明跨宿主方向、同级顺序、默认值、BattleCry 时点或全局秘技优先。P7 应核对 24 排列及缺秘技对照的召唤、HP、忆质、新蕊、AV 和首行动，同级不可交换时单列验证。
