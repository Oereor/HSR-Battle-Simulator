# M2 交接

main，交接前代码 HEAD 47746d6，交接提交本身用 git log -1 核对。起点 2281d4b，未 push。无未提交代码。原始录像、观测、旧回放与相邻仓库均保留。新增 .video-evidence/remembrance-v26-candidate.json 只保存在本机。

## 恢复
1. 读取 PLANS.md、progress.md、decisions.md、finding-status.tsv、validation-log.md 与本文件。执行 git status -sb 和 git log 2281d4b..HEAD。避免重复已归档的专项配置核对。
2. M1、M2 覆盖 7 项，五项 High 已在当前证据范围修复。B v26 strict 退出 2 为首次能量证据不足。A v12 指定敌技 40 退出 1，小伊卡首次总伤仍不同，26 项为局部相容。对比前先 pnpm build:headless。
3. 下一条命令 node scripts/audit/runtime.mjs。P6 从 cyrene.ts 的 demiurge-after-use、hyacine.ts 的 clearBuffTurns、runtime.ts 的 consumeModifierTurn 和 app/battle.ts 的目标效果表入手。先为两类忆灵编写自身/外部时钟与新增、刷新对照，外部计时不得扣。脚本 firstTurn=99 仅诊断，不能用作真实首次资格证据。
4. P7 先读 battle-entry-semantics.md，保留 24 排列变形验证。P8 行动后窗口和场地 AV。P9 输入、回放身份与历史隔离，涉及协议变更先获批准。P10 诗歌与标定诊断。P11 终验及独立复核。
5. 待办 RUNTIME-002、SCOPE-002、RUNTIME-004、BUILD-002、VERIFY-002、RUNTIME-001、ARCH-001、SCOPE-003。当前无待答阻塞。未知项见 unresolved-questions.md，先验证配置再提问。M5 仍需浏览器验证。未逐篇复核与当前变更无关的正式规格，后续按涉及阶段补读。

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
