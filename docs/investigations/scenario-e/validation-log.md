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

E11–E14 恢复 main eb7fa1e 工作树后，`pnpm exec vitest run tests/unit/video-e.test.ts tests/unit/gluttony.test.ts tests/integration/invariants.test.ts` 通过（3 文件 21 项）。继承的扩展探索日志 `.video-evidence/sw/explore.log` 显示 7 项通过。上次浏览器的本地监听 127.0.0.1:4198 被拒绝。

本次 E15/E16 两个定向红测分别复现随机选种窗口和首次火花操作前仅 9 笑点。固定 Item3、首波入场每人 +1 及固定时刻收尾每人 +1 后两项转绿。旧功能 fixture 在第 27 个输入预约火花终结技被拒绝，保留前 26 项并通过 Runtime 重新生成后续两波功能路径。初次全量运行的旧开局测试超时，单独重跑 9/9；刷新功能路径后 `pnpm test --maxWorkers 4` 为 71 文件 647/647。typecheck、lint、check:architecture、build:headless、build:ui、check:assets、三种伤害示例均通过。独立 invariants/legal 24/24、properties 7/7、扩展 exploration 7/7。

E17 浏览器 10/10。Windows 当前排除 4182–4281，固定 4198 返回 EACCES。用本地忽略的 Playwright 配置启动 49173，并指定缓存 Chromium 1234，保留仓库默认端口。10 例结束后停止本次预览进程，退出码 0。

录像回归。Archer 90 匹配、26 局部相容、1 个既有小伊卡总伤差（显示 129093，录像 129094）。Remembrance 31 匹配、163 同分支相容、1 证据不足。Break 16 匹配、82 同分支相容、1 证据不足。Acheron `--strict --branches 7` 保留完整共同见证，283 个观测和 325 项约束。E 首个盲盒 16 条前缀，8+8 断点恢复已验证，错误指纹已拒绝，合法最接近前缀可重放。见 [阶段报告](video-verification/report.json)。

私有 Enka 原始文件与旧锁的字节摘要不同。以 Git 临时受信目录选项执行生成器 `--scenario elation --input static/sw999-team-config.json --check-equivalent --check` 通过，归一化配装及战斗数据与既有 fixture 一致。原始快照和 lock 未改。锁定 4.7.0 源码复验 17 个帕姆王 AI 转移通过。录像有效 PTS 已逐条对索引校验。

E16 · 旧检查点 8e5a646a 复验 16 排除。红测先后确认四人生命均低 600、150108 少 1 战技点、令使误用星神 20 点而非合成令使 13 点、暴率临界值被拆分、欢愉原伤害输入被拒绝、盲盒削韧 0。修正后测试通过。功能路径因时序变化数次失效，已在 Runtime 合法窗口续建，验证胜利和 Replay。场地事件 pam-helper 不具备角色面板，排除其援助后无阻塞。

最终 pnpm test --maxWorkers 4 通过 71 文件 649/649。lint、typecheck（含 Svelte 0 错误和警告）、check:architecture、build:headless、build:ui 通过。一次较早的 Svelte 进程异常退出，重跑通过。UI 构建仍提示大块资源。录像目录 README 三条脚本只读复验通过，51 项独立读数时间戳通过。开场匹配 4/16，118 输入时 57 项通过，202 输入时再通过 7 项，三处后续局部相容不计入前缀。未重跑本轮最终五场景录像 CI 或浏览器。未 commit，未 push。

Q-E005 · 71 文件 649/649 通过。lint、typecheck、架构检查和 README 三段只读复验通过。新检查点 dab0a6ba → a419cb22 → c6c97c3c，保留上一版搜索。开场 4/16，57 + 7 项前缀匹配，salvo 118 个待探索选项，其中 77 个在通过前缀。检查两次归零的顺序、期间目标排除、三盒分摊、虚数击破、下一轮首盒前累计和 Replay 历史一致性。帧 1480 和 1544 各高 1，未放宽精度。尚无全局共同见证。

暂停归档 · 脚本及证据 JSON 固定 LF，重新生成含脚本摘要的后两级检查点，三段只读复验通过，57 条读数 PTS 校验通过。保留既有候选与分支。仅本地提交，未 push。

## 2026-12-18 · E16 本机续查与 ELA-D027

恢复 main `759790a`，工作区起始干净，无适用 AGENTS.md。原片 SHA256 与元数据一致，锁定上游 `957e082a26122ad5a9f41d7b7746a363c7fcef25`。旧 supreme 三段检查点只读恢复通过，未丢弃原候选或前沿。

普通盒顺序合成红测先复现伤害早于选种。ELA-D027 后两项新测试通过，覆盖豆盒先授点并更新暴伤、炸蛋先回点、非法选择不污染和 Replay 历史。当前 beans-order 三段检查点及两项诊断全部只读复验通过。严格 64 比较仍至1464，两处 +1 保留。Q-E008 后诊断器直接校验持久化盒种与存活回答，按其排除六个盒种备选，保留66个选敌备选。8个伤害读数、3个末资源及两天人存活由同一候选支持，无全局共同见证。

成功执行的验证包括以下命令。

```sh
pnpm test --maxWorkers 4
pnpm typecheck
pnpm lint
pnpm build:headless
pnpm build:ui
pnpm check:architecture
pnpm audit:architecture
pnpm test:properties
pnpm test:explore
pnpm check:assets
node scripts/check-elation-pam-ai.mjs
pnpm exec vitest run tests/unit/silver-wolf-box.test.ts tests/unit/video-e.test.ts tests/unit/gluttony.test.ts tests/integration/invariants.test.ts
```

全量72文件651项，定向四文件24项，性质7项、扩展探索7项通过。Svelte 0错误和警告，架构无违规。UI构建保留既有大块体积提醒。三段检查点和两个诊断的具体恢复命令见 video-verification/README.md。最后新增 Q-E007/008 证据及诊断器断言后，lint、定向24项和五条只读恢复重验通过，源码未再改动。

Node24.19.0 `--experimental-transform-types scripts/extract-wave-one.mjs --scenario elation --input static/sw999-team-config.json --check-equivalent --check` 通过，归一化配装无变化。Node26参数属性转换不受支持，改用本机现有Node24。帕姆王原生AI17个转移通过。

浏览器 `CHROMIUM_PATH=/Users/wh3atl3y/Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell pnpm test:browser` 在沙箱中因监听EPERM失败，获准重跑后10/10、53.8秒通过。未产生tracked截图修改，本轮未重新目视历史 verification PNG。

视频解码环境失败与恢复已保留。Python3.14无OpenCV/Pillow，忽略目录内pip下载网络失败。自动审批拒绝经代理安装，理由为下载目的地未核实，没有绕过。改用本机系统AVFoundation抽帧，沙箱内Cannot Decode，获准执行Swift后成功。脚本按actualTime严格核对源PTS，原尺寸1280×576，无网络依赖。Q-E007每帧1640–1664原图复核发现自主末位误读，946515修正为946513，958402定位至后续弹射。新图像不加入Git。

旧录像回归使用以下参数，JSON输出在忽略目录 `.video-evidence/sw/regression/`。

```sh
node scripts/verify-scenario.mjs archer-moc --steer-enemies --branches 256 --json
node scripts/verify-scenario.mjs remembrance-moc --steer-enemies --branches 256 --json
node scripts/verify-scenario.mjs break-moc --branches 271 --json
node scripts/verify-scenario.mjs acheron-moc --strict --branches 7 --json
```

Remembrance初跑遗漏steer-enemies，出现35项unaligned，按历史参数补跑已消除。一次误将JSON输出路径当参数，CLI拒绝，改用shell输出重跑成功。

- archer {'matched': 90, 'mismatched': 1, 'compatibleRandomBranch': 0, 'localRandomMatch': 26, 'insufficientEvidence': 0, 'unsupportedMetric': 0, 'unaligned': 0}。
- remembrance {'matched': 31, 'mismatched': 0, 'compatibleRandomBranch': 163, 'localRandomMatch': 0, 'insufficientEvidence': 1, 'unsupportedMetric': 0, 'unaligned': 0}。
- break {'matched': 16, 'mismatched': 0, 'compatibleRandomBranch': 82, 'localRandomMatch': 0, 'insufficientEvidence': 1, 'unsupportedMetric': 0, 'unaligned': 0}。
- acheron completeWitness true，283观测、325约束，7 explored、1266 pending，非穷举。

Archer唯一错配为既有小伊卡1点差异，退出1，未视作新回归。B/C仍有一项证据不足，未将局部相容计完整共同见证。最终 git diff --check 通过。未 push。

第二轮随机备选追加验证。`node scripts/search-elation-second-salvo.mjs --branches 8 --write` 写入8条，再以 `--branches 58 --write` 从8条恢复并完成66条，全部局部相容。每条经合法Runtime输入、视频比较器及确定性Replay trace验证。初版未向比较器提供evidence.pts，报TypeError后补齐原观测PTS再运行成功，未更改比较规则。无参数只读重放66条成功，lint与git diff --check通过。该搜索仅覆盖一个目标选择改变，未声称随机路径全穷举。

## 2026-12-18 · D029/D030 恢复复验

旧功能路径因新增续射窗口失效，旧全量运行曾为651通过、2失败。已保留前26项并在合法Runtime窗口续建 elation-moc 的70输入双波胜利路径，Replay一致。最新 `pnpm test --maxWorkers 4` 为72文件653/653通过。`pnpm typecheck`、`pnpm lint`、`pnpm check:architecture`、`pnpm audit:architecture`、`pnpm build:ui`、`pnpm test:properties` 7项和 `pnpm test:explore` 7项通过。UI保留既有大块体积警告。

接受前缀脚本初次复验因第一轮actionCompleted未标 occurrence，在多轮同技能历史中产生unaligned。添加 occurrence=1 后通过，未更改观测或比较规则。`verify-elation-accepted.mjs --write` 及只读复验为28项全部匹配，衔接同一路径早期57项，343输入推进至帧1820。仅Q-E009指定两项±1，零容差仍至1464。未获得全局共同见证。

D030后四套旧录像再次运行，参数同上。Archer 90 matched/26 local/1既有错配，Remembrance 31 matched/163 compatible/1 insufficient，Break 16 matched/82 compatible/1 insufficient，Acheron completeWitness true。结果在忽略目录regression/*-final.json。此次未重跑浏览器，前述10/10不作为D030最终浏览器结果。

当前continuation三段与precision/second诊断全部只读恢复通过。66条单次改选重新在当前指纹下完成并只读复验，key a29de934，66/66相容，pending0。保留历史c1221c8f。追加约01:20–01:22抽帧在沙箱内Cannot Decode，获准沙箱外系统AVFoundation提取11帧，actualTime逐项相符，无网络操作。

`verify-elation-resumed.mjs --write`及只读复验通过，5项新增累计，412输入到2048，66发/2盒/终击完成，Replay一致。`diagnose-elation-continuation.mjs --write`保存9种盒组合的合法候选、输入选择及Replay trace。原图在1940/1944均见398483，先保存独立读数再比较。帧1952动画内579613没有稳定语义锚点，保留未对齐，不用模拟补数。该局部未对齐项与全局共同见证未完成均须继续披露。

D030最终浏览器复验完成。沙箱监听127.0.0.1:4198遭EPERM，获准沙箱外重跑，缓存Chromium1243下10/10通过，52.5秒。无tracked截图修改。`check:assets`及锁定原生帕姆王AI17项再次通过。机制提交52cf22f。后续约01:25–01:40已提取11帧，原始PTS全部精确，登记在wave-end-observations.json，尚未比较，不扩大接受前缀。

Q-E011聚合验证脚本保存并只读复验。父343输入之后，剩余66发在合法目标间轮流分配，盒1/3，累计2299713.252792显示2299713。四敌存活未击破，HP比0.3296–0.3819、韧性比0.3446–0.3453，仅用于定性分布对照。继续合法候选输入到阿哈时刻，四个死亡事件全部来自火花同一次elation action frame:2795/2，compound frame:2795，449输入Replay历史摘要一致。未修改源码或机制。真珠候选1010952.854556与原图791561不匹配，火花单action2098480.090567与原图4174867累计范围未对齐，均持久化为限制，不冒充精确通过。
