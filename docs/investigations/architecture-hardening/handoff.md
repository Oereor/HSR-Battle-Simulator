# M4 阶段交接

main，代码 814150e，起点 2281d4b，未 push。M3 交接见 2f31069。原始录像、观测、旧回放及相邻仓库保留。新版严格候选 .video-evidence/remembrance-v29-candidate.json 只保存在本机。Schema 2。

## 恢复
1. git status -sb，git log 2281d4b..HEAD。先读 PLANS.md、progress.md、decisions.md、finding-status.tsv、validation-log.md 和未决问题。避免重复已归档的专项配置核对。
2. 11 项 Verified。A wave-one-14 指定敌技 40 退出 1，首次小伊卡总伤仍有差异。B remembrance-29 strict 退出 2 为首次能量证据不足。v27→28 删除开场平局选择，已逐窗口重建候选，禁止直接改版本。风堇首回合战技后、终结技前 35414 / 35572 已核对。
3. P9 数据所有权 ff21e63 已验证。e88634b 拒绝缺失执行参数。814150e 加入 worldLevel 和由锁定生成器生成的 75 级差量，原场景不变。未提交代码为零。
4. 下一条命令 pnpm build:headless，随后 node scripts/audit/build.mjs。审计脚本使用相邻库，仅作历史诊断。可信对照用 scripts/extract-wave-one.mjs 的 normalizePlayer 和锁定依赖。先把原审计的过期等级、叠影、技能、同 TID 换件、行迹与星魂反例转成测试。保留可复算的合法换装、移除装备、实例重命名和低等级输入，不允许用调用方自报哈希证明一致。
5. BUILD-002 尚未关闭。VERIFY-002 仍须绑定实际生效输入，含 worldLevel、站位、资源、养成与波次，排除显示及观测。保留 Schema 2，改变持久化协议须先批准。P10 ARCH-001、SCOPE-003，P11 独立复核、浏览器与完整终验。当前无待答阻塞。

## 版本索引
- 99eeac1fe7efcc1c33fd5e00bb0f3c24f627c401 docs: establish architecture hardening milestones and baseline
- 288583da408152453f69d515c1119e8ce103ad48 docs: record seven maintainer rulings and evidence limits
- 9038926a66378e12b265ac996ff08ca48c0e1985 fix(verification): intersect primary and alternate replay witnesses
- 259305b369af777571e5ba5901960042410f97dd build: extract scenario dependencies from pinned database sources
- 58fb019ad60ee3e80e8f5da5b184d974422f7ac0 refactor(battle): scope listener accounting to attack frames
- dee9176b41ae2e7d1bd273902b55e942892ef75f fix(evernight): award memoria on lethal HP loss without stale modifiers
- 674601a246e888a57c9208a0aac2a3d88c72a319 docs(research): index settlement, stacking and battle entry evidence
- bebd4659d666d8fbf61230ac025dfc250b8c66d3 fix(verification): report isolated random matches separately
- db0b493433082e08755447fe1365f0af4bc6919c docs: record M1 acceptance and replay compatibility
- e5fc2f4b44b5ccbab92068d600eb30795753ff0e fix(equipment): classify memosprite skills independently of internal IDs
- f19ee948a4affe8997bf5ebfb2e2ee6df72fc898 fix(cerydra): separate merit and energy from skill copy eligibility
- 64a44e4b06613e4ac60c8ed873d0b8d8e741afa8 fix(equipment): settle memosprite damage once at full attack closure
- ff0ba06530f2dff781a4ddf2b5046f733edfc526 fix(modifier): replace equivalent vulnerability instances per target
- ac6a56e5ccf7f5df57676e3d8f7850aa0ff1b3a8 fix(battle): retain attack claims through closing event dispatch
- 47746d66c406a68614d92c3b5c20ca50e11fba0a fix(verification): reject jointly contradictory partial projections
- 064df2263c556f924fde45e5b616c8f16146d061 docs: hand off M2 evidence, review fixes and remaining findings
- 6401d043ff576247d4c475e639dfb55a2ef8f6de fix(modifier): advance qualified substitute clocks on skill completion
- 18c12fdac9d02d9c472243bcc07378ebac56b4c8 fix(inspector): show remaining turns only for target-local clocks
- 577e46b810ce00c47c643c4748daeba791e303ac refactor(battle): schedule opening effects and resolve entry action order
- a3f00e8c743c335394cddf4ec4bf3878333abf8e fix(battle): drain wave-end reactions for every clearing action
- 74612ff3c5198fbd5bc5bdd4f2b1230def4d9ab5 test(entry): verify first-turn Ica healing for every Hyacine slot
- abfd2d35328efc3d4a915acf84a05a33e2595ee0 feat(timeline): declare wave progress persistence for field actors
- 2f310690abe94d6055d7fc2574bde435348cb91b docs: record M3 regression and recovery checkpoints
- ff21e63637162e14fd5429151cce18d0b9c7fe2e fix(battle): isolate committed effects and captured build data
- e88634b764101de2d2849d3cf602c89feb46e599 fix(replay): require persisted execution options before applying defaults
- 814150e36d315ad626db3f3d4ce83e7e279ed95b feat(composition): pass world level through entry and skill profiles
