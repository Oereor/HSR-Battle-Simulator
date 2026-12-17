# 验证日志

解除暂停后 E7.1 恢复 30/30，typecheck 通过。91d5f16 补离线资源并映射令使追击，check:assets 通过，原失败的三文件分别通过。30150 改用共享宿主后首轮构建 TS2375，改为 satisfies 保留回调类型并补行为 ID，待复测。
E0.1 TASK 共 2301 行，cmp 核验。
E0.2 启动 frozen install、typecheck、test、architecture
E0.2 基线 pnpm install --frozen-lockfile、typecheck、check:architecture、test 成功，59 文件 567 测试。旧 Archer 小伊卡 1 点差异沿用历史证据状态。
E2/E3 合成测试启动。
E2/E3 synthetic 3/3，含 Replay。开始全量 test、lint、architecture。
第一轮扩展 pnpm test 61 文件 576 项通过，lint、check:architecture 通过。后续新增 compoundEnded、currentDamage 需重测。
恢复 2026-12-17：最小 elation/payment 2 文件 9 项通过。首次 pnpm typecheck 失败，新增 SkillCategory `elation` 未有 UI 标签；补标签后 pnpm typecheck（含 svelte-check）通过。Scenario E 六文件专项测试 23 项通过；messages.ts ESLint、pnpm check:architecture 通过。全量测试仍未在新增 compoundEnded/currentDamage 后重跑。
恢复后扩展验证：`pnpm test` headless 构建成功，65 files / 590 tests 全通过。`pnpm lint` 失败，唯一报告在未完成的 `src/battle/profiles/pam-king.ts`，包含 3 个尚未接线的函数及 3 个未用导入/常量；这是活跃的帕姆王 Profile 草稿，不作删除或抑制。尚未重跑全仓 lint 成功。
E5 接线增量：四名欢愉角色 ProfileRegistry 装配测试 4/4 通过；改动文件 ESLint、pnpm typecheck、pnpm check:architecture 通过。
ELA-D012 配装更新：Node 24.19.0 `--experimental-transform-types` 提取成功，`--check` 复验通过；`elation-data.test.ts` 站位断言及 `elation-profiles.test.ts` 装配测试共 5/5 通过。未触碰私人 Enka 文件。
Pam AI evidence: `node scripts/check-elation-pam-ai.mjs` verifies 17 phase/AIFlag/OneMore transitions against pinned TurnBasedGameData commit `957e082a26`.
Maintainer confirmed ELA-D013 for Pam Skill04 labor routing: basic attack triggers ToMonster true damage, Skill triggers ToPlayer skill point recovery. This is a mechanism decision, not runtime verification.
2026-12-17 · Initial D013 labor test passed (2/2), with typecheck, targeted ESLint, `pnpm check:architecture`, `git diff --check`, full `pnpm test` (68 files / 597 tests), and full lint passing. At that checkpoint the all-target interpretation was still derived; ELA-D014 below records the subsequent maintainer in-game confirmation.
After Pam AI decision-map expansion and ELA-D014 maintainer observation: `pam-labor.test.ts` now 19/19 (17 native AI transitions + 2 labor behavior cases). `node scripts/check-elation-pam-ai.mjs` verified 17 transitions against pinned source. Full `pnpm test` passed (headless build, 68 files / 614 tests); full `pnpm lint`, `pnpm check:architecture`, typecheck, and `git diff --check` passed. ELA-D014 confirms 2% max-HP true damage to every target of a multi-target basic attack. No video file was provided.
After adding `elation-moc` registration and scenario assembly: focused group `elation-scenario`, `pam-labor`, `elation`, and `moc-turbulence` passed (4 files / 30 tests); `pnpm typecheck`, targeted ESLint, and `pnpm check:architecture` passed. Paused full `pnpm test`: headless build passed, 66/69 files and 618/621 tests passed. Three compatibility failures remain: registration roster assertion hardcodes 14 instead of 18; opening integration expects missing `scenarios/elation-moc/operations.json`; offline art test lacks new avatar/skill mappings and still expects 14 portraits. Do not treat full suite as green. User requested pause before fixes. `pnpm lint` full suite and final diff check have not been rerun after the scene integration.

95932d0 · 上次 pnpm test 69 文件 622 项及 lint、typecheck、check:architecture、check:assets 通过。本次 git diff --check 和 pnpm exec vitest run tests/unit/elation-scenario.test.ts tests/unit/pam-labor.test.ts tests/unit/elation-enemies.test.ts tests/integration/invariants.test.ts 通过（4 文件 28 项）。

E5.3 真珠修复后 elation.test.ts 6 项、elation-scenario 与 invariants 7 项通过。类型、架构、目标 ESLint 通过。

pnpm exec vitest run tests/unit/break-turbulence.test.ts 6/6。初版在笑点入列前设置 spawn ratio，实际触发 AV 200 平局，改为取得资格后用 advanceBatch 安排同刻。E6.4 合成验证通过。共享阿哈在 AV 150 同刻按现有 Timeline 先自然行动再换轮，AV 180 时先结算场地。两例均只执行一次场地攻击和一次阿哈时刻，AG、笑点、段数与回放一致。实机同刻优先级仍待确认。
恢复 3fb5778，五个上游 HEAD 与 evidence 一致。pnpm exec vitest run tests/unit/{break-turbulence,elation-scenario}.test.ts 8/8。
E6.3 初版 typecheck 通过。invariants -t elation-moc 原 84 步结束 waiting，须追加合法输入并验证。
区分 convertedLoss 与原伤，保留待复活 AG 后 gluttony 4/4 与 typecheck 通过。首版 93 步在新调度下有非法选项，重取 84 步后续。
E6.3 verified 功能检查点，pnpm test 70 文件 631 项，包含五场景与 87 步 Replay。pnpm typecheck、lint、check:architecture、git diff --check 通过。
E7.3 typecheck、build:ui 通过。Playwright 首次 localhost EPERM，获准运行后发现默认浏览器版本缺失，改用本机缓存 CHROMIUM_PATH。
E7.3 缓存 chromium_headless_shell 1243 下 Playwright -g elation-moc 1/1 通过，CLI 86 步选择、Inspector、灰血、复活标志和回放；lint 通过。新血条规则接入后需复测。
E6.3b 初测 87 步通过，等号样例旧的 1000 起始命中不足以清空改为 1250 的原条，修正测试。
E6.3b 9/9，typecheck、lint、check:architecture、build:ui、build:headless、CLI 86 输入胜利、87 步 invariants 通过。pnpm test:browser 使用 CHROMIUM_PATH 指向本机 shell 1243，9/9 通过。两张 verification/elation-*.png 已目视检查，Boss 上限 23,568,151，灰条与 40% 标记、队伍资源可见。
E6.3b 全量 pnpm test 70 文件 639 项通过，含 gluttony 12 项。pnpm typecheck、lint、build（headless + UI，既有大块体积提醒）、check:architecture、audit:architecture、check:assets、test:invariants 24、test:properties 7、test:explore 7 均通过。浏览器 9 项在最后调整高级诊断的统计显示前运行。
E8.1 恢复 17 项通过。共享部件测试最初在死亡清除修饰符后读上限，改核死亡前流失事件。清理未用绑定后 lint、tsc --noEmit、gluttony + cyrene-profile 29 项通过。
E8.2 elation、elation-scenario、sparxie、legality 共 34 项通过。E9 frozen 安装成功（pnpm 自身更新检查网络警告），build 通过。verify-scenario --functional 仅支持 C/D，均通过。A/B/E 用 invariants 与 CLI。A/B/C 默认观察缺分支，按历史命令重跑中，D completeWitness。
E9 旧证据 verify-scenario.mjs --json。A/B --steer-enemies --branches 256，C --branches 271。A incomplete 90 matched、26 localRandomMatch、1 mismatched 小伊卡 129093.24781212742，退出 1，历史差异保留。B/C alternative 分别 31+163、16+82，各一条证据不足，无错配。D 默认运行 completeWitness 283 观察 325 约束，非穷举。
E10 授盾改动后 pnpm build、typecheck、lint、test 70 文件 644 项、check:architecture 通过。
ce5fca9 后缓存 Chromium 1243 运行 pnpm test:browser，10/10，53.7 秒。火花互动陷阱可继续或选目标，历史选择信号溢出后打开逐击诊断。E10.1 观测卡 V01–31 已落盘。
