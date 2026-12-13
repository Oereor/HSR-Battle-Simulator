# 进战回调

Observed · 四秘技遐蝶开战，长夜先于死龙，换位不改变已检查状态。以下路径相对上游 957e082a Config/ConfigAbility/Avatar/Avatar_{角色}_00_Ability.json，零基下标。

- Configured · Castorice /AbilityList/10/OnStart/4 创建死龙，/8 对 CasterServant 执行 ModifyActionDelay(-1)，/9 有星魂条件。StageAbility_Maze_Castorice_00_Modifier/_CallbackList/0 的 OnEnterBattle(-81) 属首波扣血，不能用于召唤排序。
- Configured · Evernight /AbilityList/14/Modifiers/MAvatar_Evernight_00_Passive/_CallbackList/1 的 OnEnterBattle(-92) 首波传 DV_Delay=-1 给 TAvatar_Evernight_00_TryCreateServant。/GlobalTemplates/7 在无存活自身忆灵时创建 11413。Servant/Servant_EvernightServant_00_Ability.json /AbilityList/8/OnStart/0 BattleCry 设置自身行动延迟为零。
- Configured · Evernight 14 PointB2、15 Maze，Hyacine 8 群疗，Cyrene 12、14 均有 OnEnterBattle(-80)。Castorice 9 RefreshMaxSpecialSPFlag 使用 10001。
- Derived · 分开 OnStart 和挂载回调，局部顺序 -92 → -81 → -80 与观测相容，分别提交拉条批次。
- Unknown · 04-callback-trigger/report.md 和 callback-sites.tsv 无法证明跨宿主方向、同级顺序、默认值、BattleCry 时点或全局秘技优先。P7 应核对 24 排列及缺秘技对照的召唤、HP、忆质、新蕊、AV 和首行动，同级不可交换时单列验证。

## P7 工程选择
Profile 声明 initialize、start 和 enter 片段。只在已声明优先级的回调之间按数值升序，未声明者保留相对槽位，同级沿用输入。场景仅提供玩家选择。遐蝶先创建死龙，长夜月 -92 召唤并单独提交立即行动批次，Timeline 自然导出先后。以 -81 扣血前为死龙战吼覆盖点，保证实际入场队友均受益，是对录像的局部推导。没有假定所有秘技先于所有天赋。旧观测中的首个 avTie 选择须由同一次推进中唯一的实际 turnStarted 与 active 同时证明，不能跳过任意缺失窗口。

## 首位治疗的独立对照
Avatar_Hyacine_00_Ability.json 2083 仅声明 AllLightTeam，未给出内部顺序。旧模型逐人治疗，首名非自身目标触发甘霖。风堇首位时自己与首名队友都以 4616.421429 计算，此后 4774.393932；其他站位仅第一次为低值。六名合计分别 28330.418589 和 28488.391092，在长夜首次选目标、强化攻击选目标、龙首次选技能三处一致。召唤前此值无法从实机面板直接读取，仅为引擎推导值。

## 维护者补测（Observed）
小伊卡召唤后，风堇首回合战技结束、自然回合尚未结束、准备施放终结技。风堇在 1 号位为 35414，非 1 号位为 35572。此前站位不变的结论仅适用于当时实际检查的项目，不能外推到累计治疗。

Derived · 按录像 B 的选择推进到风堇 postAction，确认 active 为风堇且终结技可用。四名角色各增加 1349.362777，小伊卡增加 1686.703472，总增量 7084.154582。首位累计 35414.573171，其余 35572.545674，按面板截断均吻合。两者差值 157.972503 与逐目标结算时甘霖首次生效相容；不能据此确认所有群疗的内部目标顺序。composition.test.ts 覆盖四个风堇站位及 24 种开场排列。
