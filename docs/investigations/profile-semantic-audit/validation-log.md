# S0
三仓 main 干净。模拟器 086b3725，TurnBasedGameData 957e082a26122ad5a9f41d7b7746a363c7fcef25，HSR-Battle-Engine-Audit f94da7eecc63deff048f51f92fe8029df119812d。Node 26.5.0 / pnpm 11.9.0。pnpm test 重建 headless 后 73 文件 658 项通过。baseline.txt 由六个默认 createScenarioDefinition 的 replayVersion、profiles 及 skills 输出。末尾为人工回放检查点。
node scripts/verify-scenario.mjs <id> --json 对 A/B/C/D 返回 1/2/2/0。原始输出在本机 .video-evidence/psa/<id>.base。哈希如下。

32342a3b518886c43f5aaf741ef5f8cda1838e50962c8fa8969d936478ce15d0  .video-evidence/psa/acheron-moc.base
79fca8490e98bc0c186c1a065b7e0432589eacf1d1ffd3ba9b6e5621c9be2a37  .video-evidence/psa/archer-moc.base
cdc2f26fdad1401a2aa051a7a630a4f0ef474b35770a4d3cf66f01a50c09dedc  .video-evidence/psa/break-moc.base
8a6cacc68c7e423d5fafe1f4ecfca926662670c2e061fb90d4554264fa0f39c8  .video-evidence/psa/remembrance-moc.base
基线 D --strict --branches 7，F --functional --replay 原样本，A/B/C --auto + check-ui-replays，E verify-elation-{envoy,salvo,accepted,resumed,wave-one}.mjs 五项全部通过。已另用合法窗口重新提交 E/F 的 449/38 个输入，序列化轨迹与旧版完全相符。
pnpm exec vitest run tests/acheron-wave.test.ts tests/unit/evernight-profile.test.ts：旧版 6 失败（含两项原先无法观察到的同实例更新），修正追踪中 modifier ID 与实时监听的区别后新版 35 通过。
memory-cones 旧实现 2 失败（交叉与同回合计数，未施技死亡 +8）。修后连同 castorice-profile、cyrene-profile、evernight-profile 共 52 项通过。
fallen-profile 原治疗事件 29 早于反馈 31，新增双方来源顺序断言。
pnpm exec vitest run tests/unit/{pam-labor,fallen-profile}.test.ts 旧版 8 失败（含 5 个各只一段、蓄力晚移除、死亡目标写入阻塞、反馈顺序），修后 32 项通过。

## S5 规则与轨迹
默认身份见 current.txt，旧版见 baseline.txt。换版保留输入指纹，旧文件只能由旧构建直接复放。A/C 未改。F 固定种子由 node scripts/verify-scenario.mjs remembrance-black-echo-moc --functional --out-replay <新路径> 导出，再以 --replay 读取，比对 report.json。原文件在 086b372:scenarios/remembrance-black-echo-moc/functional.json。

B 在 scripts/check-ui-replays.mjs 首次严格比较按预期失败。通过 git archive 086b372 和本地 tsc -p tsconfig.build.json 独立构建旧版，两版 examples/wave-one.mjs --scenario remembrance-moc --auto --out <文件> 逐项比较。118 个选择、1823 个伤害（行动者、目标、伤害值）、277 个检查点的 AV、战技点、实体 ID、生命、能量、韧性全同。含 netherbloom 的状态事件由 38 降至 13，反馈先于治疗，总轨迹 15694 → 15655。保留 game-inspired-ui/baseline.json，仅新规则使用独立 remembrance-33-ui.json，仍严格比较全部摘要。A/B/C 新生成输入通过 node scripts/check-ui-replays.mjs <目录>。

F 两版 400 条伤害和 71 个检查点相同字段逐项相等（不含专属资源）。原 #430 冥花之后，#431 首次由 modifier 变为 modifier, counter，上一相同检查点 checkpoint:window:134。冥花相关状态事件 9 → 3。吞噬选人窗口仍为 window:1786。新版 #3384/3396/3408/3419/3430 的 recoveryLimit 分别降到 10319.13、9287.22、8255.30、7223.39、6191.48。对应 #3389/3401/3413/3424/3435 逐个校验因果 ID，忆质 12/16/20/24/28。
