# 恢复
先读 progress.md、validation-log.md，再查 git status -sb 和 git log --oneline 086b372..HEAD。任务与阶段见 TASK.md、PLANS.md。所有私人数据仅本地。
- E 保持 [PAUSED](../scenario-e/handoff.md)，Q-E011 第一波 449 输入，key d301edc04d0f481b10c5389acf3d0eb2dd302c80ba52a7ba7ac027b0d0f5060a。保留 343 父候选及 412 异线，Q-E009 仅限原两帧，第二波未验。
- F 在 086b372 使用 .video-evidence/psa/F-original.json（原始附件 5aaacdc4-2e67-42c1-b414-742c27b3b803/Pasted text.txt，SHA256 86b69a82879eb40ef4f79e42cb9da1504fc7e166006713ed41005370146b8740）。observed seed 6，38 输入，remembrance-echo-1:df756082862a34d9:inputs-1-dde66d178667d2a7。已用 definitionForReplay 和 BattleRuntime.replay 复放，tick 10023/revision 1131/trace 3471，window:1799 风堇选择前。切勿用功能路线代替。按[人工指南](../scenario-f/manual-verification.md)导入原始交换文件。

## 当前恢复路径（规则提交 60bdb07）
执行 git log -1 --format=%H -- docs/investigations/profile-semantic-audit/handoff.md 获取交付文档提交。S0–S5 完成，无待提交源码。旧版本见上方，当前规则见 current.txt。不同版本禁止直接替换版本串。

1. 在模拟器根目录执行 pnpm build:headless，运行 node scripts/verify-profile-prefix.mjs --manual-f。它校验原文件 SHA256、合法决策及五次忆质因果链。当前本地已有 .video-evidence/psa/F-new.json，SHA256 f4b633ac0b5247ce308bd0945e54482aac2b7dc75f420663250bb27a1c1701ec。缺失时在命令后加 --save，以独占模式重建。旧版保存在 F-original.json。
2. pnpm dev，按 [F 指南](../scenario-f/manual-verification.md) 在漆黑残响四忆灵场景的「回放交换」导入 F-new.json。确认 remembrance-echo-2:df756082862a34d9:inputs-1-dde66d178667d2a7，tick 10122、revision 1145、trace 3510，checkpoint:window:1806。先回看 window:1786 到 insertedAction:18 的血量和忆质，再返回实时核对风堇选技前面板、资源和队列。未代选风堇动作。继续时另存下一份交换文件。
3. E 仍暂停。node scripts/verify-profile-prefix.mjs 校验原聚合候选并按当前规则重投全部输入。当前 .video-evidence/psa/E-new.json 的 SHA256 为 27ca3e5f2545d67ba4d499ace12c62134ece518bed778b6c28524421220c4f7e，缺失时加 --save。恢复应从 window:2917 的 postAction、tick 9068、trace 5432 开始。旧五组验证脚本须用 086b372，第二波帕姆王行为已更新，禁止把第一波相等外推到第二波。
4. 新问题先查 findings.tsv、decisions.md 和 unresolved-questions.md。优先核对满血吞噬第一跳、插入时冥花归属、晨曦层数和后段动态属性。保持历史锚点不变。
