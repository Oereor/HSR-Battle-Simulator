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
