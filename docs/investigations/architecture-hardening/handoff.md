# M5 交接

main，起点 2281d4b511fea8fe286f1225b241caddfd674962，最后代码 70349bd。报告归档提交用 git log -1 核对，未 push。P0–11 与 M1–5 已完成本轮范围。15 项 Verified 的适用条件见 [清单](finding-status.tsv) 和 [报告](report.md)。

## 恢复

1. 运行 git status -sb 和 git log --oneline 2281d4b..HEAD。读 report.md、validation-log.md、decisions.md、unresolved-questions.md，原任务在 PLANS.md。
2. pnpm build:headless。node scripts/verify-scenario.mjs remembrance-moc --steer-enemies --replay .video-evidence/remembrance-v30-candidate.json --strict。候选仅本机，预期 194 一致、1 证据不足，退出 2。原始 v25 用 2281d4b。版本升级时逐窗口核对再导出，不得覆盖旧文件。
3. node scripts/verify-scenario.mjs archer-moc --steer-enemies --branches 40。预期 90 直接、26 单项、1 差异，退出 1。如继续追查，优先定位 70.90080 秒小伊卡总伤，保持观测与容差。没有待批准的协议迁移。
4. 新配装须通过锁定生成记录，未标定欢愉公式、同源附伤资格、异叠影和特殊时钟边界见未决清单。不要按录像值新增全局规则。

## 本轮提交至最后代码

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
- ba8ef72be6c8dbd2a4fc4b46bcb0caae47b3db5a docs: checkpoint input hardening and remaining validation work
- 8a73fd88a3977548b801bc979bad76f8237b39b6 fix(composition): verify built-in progression against pinned generated records
- 766841820460232d1bcfaf440469fdf7553d40f0 fix(replay): bind schema 2 versions to effective battle inputs
- 88ed3f970fb9e3dd212aaef792100e7fd87d61f9 refactor(profiles): share typed Cyrene gifts and healing counter
- 008354c8ee85b5c05f3474e1d110ac4b8d3edc85 feat(diagnostics): distinguish calibrated and extrapolated Aha hits
- 70349bd41d90d69ec1efdc0c188801d5aa20e45d fix(battle): preserve numeric inputs and identify queued stories by skill
