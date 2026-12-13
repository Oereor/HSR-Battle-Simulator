# M3 交接

main，代码 abfd2d3，起点 2281d4b，未 push。历史交接见 064df22。原始录像、观测、旧回放及相邻仓库保留。新版严格候选 .video-evidence/remembrance-v29-candidate.json 只保存在本机。Schema 2。

## 恢复
1. git status -sb，git log 2281d4b..HEAD。先读 PLANS.md、progress.md、decisions.md、finding-status.tsv、validation-log.md 和未决问题。避免重复已归档的专项配置核对。
2. 10 项 Verified。A wave-one-14 指定敌技 40 退出 1，首次小伊卡总伤仍有差异。B remembrance-29 strict 退出 2 为首次能量证据不足。v27→28 删除开场平局选择，已逐窗口重建候选，禁止直接改版本。风堇首回合战技后、终结技前 35414 / 35572 已核对。
3. 下一单元 P9 RUNTIME-001。运行 pnpm build:headless 后 node scripts/audit/runtime.mjs，检查 state.ts、runtime.ts 和历史投影。另有 BUILD-002、VERIFY-002，涉及持久化协议变化须先批准。P10 ARCH-001、SCOPE-003，P11 独立复核、浏览器与完整终验。当前无待答阻塞。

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
