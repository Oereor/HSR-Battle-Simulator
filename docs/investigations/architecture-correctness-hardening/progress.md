# 状态

Phase 0–9 当前可实施单元完成。无进行中的源码变更。待补证见 unresolved-questions.md。交付文档为下列提交之后的收尾提交，含自身的精确清单用 git log --reverse --oneline 8a664ec..HEAD。

## 工作单元

- 96880ca docs: establish hardening milestones and four replay baselines
- ada76cc fix(profile): grant Blade base ultimate energy before fixed overflow refund
- 726f869 fix(verification): align retired Continue windows to action checkpoints and recover Scenario D
- b0a497d docs(audit): inventory runtime contracts and capture typed and runtime dependency graphs
- d2cbbf5 fix(profile): isolate Acheron debuff credit across suspended actions
- 246deef test(verification): preserve independent prefix search and frontier recovery
- 2c93718 fix(runtime): share skill eligibility and reject ambiguous profiles and malformed inputs
- a4b3ada refactor(battle): move shared profile capabilities and centralize scenario registration
- c163cb2 fix(enemy): recheck recipients of Glory after lethal group damage
- fcfce56 test(legality): exercise all profiles, model payments and verify full battle invariants
- 7f7c411 build(architecture): enforce module boundaries and test graph violations in CI
- 8f573ef chore(verification): drop obsolete fallback to pre-registry builds
- 5d83f36 test(ui): verify enhanced ultimate is absent after opening Blade domain
- 244456a fix(runtime): enforce unique random identities before automatic selection
- 4fe8430 build(architecture): diagnose indirect coupling through barrel exports
- 8177b11 test(verification): make four-scene trajectory and checkpoint digests reproducible
