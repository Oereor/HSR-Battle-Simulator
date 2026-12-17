# Scenario E 当前交接

分支/HEAD：`main` / `0d0a0b09fcc111dadbbaef0c03651e96e0e1f392`（未前进）。近期提交见 `git log -5 --oneline`。工作区包含多项原有 Scenario E 未提交修改，均须保留；本轮没有 commit 或 push。

## 工作状态

- 当前活动单元 E6.3，污染、欢愉负债及生命压制。E6.3 原生绑定链已确认，表达式解码和 StageMonsterInvasionParam 的实际消费点未确认。
- E6.1 第一波天人/盛会已有合成测试。E6.2 帕姆王/合金保姆仍在实现，`src/battle/profiles/pam-king.ts` 是未接线草稿。
- 四角色、装备、共享欢愉系统及 E3 复合行动已有大量未提交代码。场景尚未注册到 `scene.ts`，端到端 Scenario E 未完成。
- 已注册四名欢愉角色 Profile，四份脱敏实际 Build 均通过 `composeBuild` 测试；这只验证了装配接口，未验证角色战斗行为。
- 维护者已确认实际站位为银狼LV.999 / 火花 / 星神★阿哈 / 真珠（槽位 1/2/3/4）。提取脚本及生成 fixture 已更新，`--check` 与 5 项站位/装配测试通过，尚待独立提交。
- 站位/提取修正已提交 `a229fdf`，未 push。帕姆王 17 个阶段 AI 转移现由 `scripts/check-elation-pam-ai.mjs` 可复核。
- 本轮修正 UI `elation` 类别标签“欢愉技”，并把发现与验证记入 `progress.md`、`validation-log.md`。

## 最近验证检查点

通过：`pnpm typecheck`、`pnpm check:architecture`、Scenario E 六个专项测试文件（23 项）、四角色 Profile 装配测试（4 项）、完整 `pnpm test`（headless 构建及 65 文件/590 项）。

失败：`pnpm lint` 仅报告 `pam-king.ts` 内 3 个未调用函数及 3 个未用符号。它们来自未完成 Profile，不要删掉或禁用 lint 规则，应接入实现后重新运行全量 lint。`git diff --check` 通过。

## 证据与数据

- 4.7.0 TurnBasedGameData commit `957e082a26122ad5a9f41d7b7746a363c7fcef25`。
- Gluttony 证据详见 `mechanics/gluttony.md`。链为 `ChallengeMazeConfig 5612 → MazeBuff 3034003`（`StageAbilityBeforeCharacterBorn`，参数 `[0.65,0.3,0.5,1,0.5]`）`→ ChallengePeakBattle_GluttonyAbility_LV3 → MCommon_Gluttony_LV3`。Stage Invasion 参数另为 `[0.6,0.8,1,3,1.44]`，不可混读。
- 角色/提取/敌方报告分别见 `mechanics/data.md`、`mechanics/{silver-wolf-lv999,sparxie,pearl,aeon-aha,equipment,enemies}.md`。
- 帕姆王两阶段 AIFlag/OneMore 决策表已补在 `mechanics/enemies.md`。OneMore 与 Runtime extraActionTurn 的边界等价尚待合成验证。
- Q8 正向维护者确认中：帕姆王 Skill04 的 `MCommon_Pam_ElationControl` 配置含无 SkillType 值的 `ByCurrentSkillType`。继续进行不依赖该分支解释的研究，不臆测映射。
- Enka 私有输入 `static/sw999-team-config.json` 被忽略且不可提交。
- 无实机录像，本轮只做配置研究、实现和功能验证。

## 下一步

1. 继续 E6.3，利用 `HSR-Battle-Engine-Audit/05-context-expression/report.md` 有限表达式证据，追踪 Gluttony 的转换和 HP 事件语义；未可靠解码前不猜公式。
2. 完成并接入 `pam-king.ts` 的帕姆王、会场秩序维持、合金保姆 Profile，补合成测试，消除上述 lint 错误。
3. 将欢愉角色、装备、敌方与 `elation-moc` 注册进 Profile/场景，继续双波功能回放及剩余验收。

恢复命令：`pnpm typecheck && pnpm check:architecture && pnpm exec vitest run tests/unit/elation.test.ts tests/unit/payment.test.ts tests/unit/elation-enemies.test.ts`。运行恢复前先复核 `git status -sb` 和当前 diff，不要回退修改。
