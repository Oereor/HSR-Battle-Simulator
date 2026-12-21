# Phase 6.1 · 角色与光锥扩充

基线为 HSR-Battle-Simulator `08b890d`、TurnBasedGameData `957e082a26122ad5a9f41d7b7746a363c7fcef25`（4.7.0）和锁定的 HSR-Database `7c14aacfafed74592ecb6cef682a8bbc35a8071c`。当前规则为 `endgame-node-7/stable-av-1/portable-1`，Portable Replay 维持 Schema 4。旧规则 Replay 使用其匹配构建。

| 正式角色 | Avatar/Form | 养成与行为 | 配置链与回归 |
| --- | --- | --- | --- |
| 开拓者·记忆、迷迷 | `8007/0`、`8008/0`，忆灵 `18007` | 共用行为工厂，各自解析技能、行迹和星魂。E0–E6，剧情解锁点按原始养成激活 | [研究](../../investigations/phase-six-one-remembrance-trailblazer.md) · `unit/remembrance-trailblazer` |
| 加强希儿 | `1102/1` | E0–E6，自施归刃、奇袭和再现、E6 标记及开战 | [研究](../../investigations/phase-six-one-seele.md) · `unit/seele-profile` |
| 加强瓦尔特 | `1004/1` | E0–E6，命中后减速与天赋、禁锢、失重及秘技 | [研究](../../investigations/phase-six-one-welt.md) · `unit/welt-profile` |

新光锥通过正式装备工厂按命途及实例启用。21 张光锥各档均有上游参数绑定及动态结算证据，Q2 原诊断继续适用。18 个基线角色的审计分为四份，覆盖 108 个普通星魂及基础行为。[装备矩阵](audits/phase-six-one-equipment.md) · [角色审计与 Phase 6.2 计划](phase-six-two-plan.md)

## 维护者裁定

- 迷迷的队友回能按实收计入充能。满能时的溢出贡献为零。Enka 在剧情解锁后上报 `8007501/8008501`。忆灵同步忆师的能量上限，因此有常规能量的忆师所属忆灵不会额外触发 E4。声援按敌方实际记入的伤害计算，限伤 1000 → 600 的对照使用 600。
- 加强希儿的自施和奇袭都可触发再现。再现额外回合内的击杀不触发再现。同一击杀同时命中 E6 标记和普通路径只创建一个请求。
- 加强瓦尔特战技第一段新施减速后立刻可以触发天赋。逐段测试使用成功挂速的单敌对照。

专属诗歌 `1141513` 和原有 `1141523` 通过正式编队诊断说明缺口。未见实机的少数时序与状态互动见各角色研究记录。

## 代表性正式运行

以种子 1、均衡等级 6 在 `30127122` 运行 E6 加强希儿、E6 加强瓦尔特、E6 记忆开拓者与风堇，三张新增光锥使用 S5。通过求解器的决策驱动按合法窗口推进，清完两波，结果 5T、685.9957 AV。Schema 4 Replay 有 172 笔输入和 935 条随机证据，已在独立进程严格重建。配置记录随本地 Replay 保存。

```sh
pnpm battle verify dist/phase-six-one/representative-victory.json
```

本结果为自动化验证。三个角色仍有研究文档列出的实机对照项。

## 本地工程验证

- 冻结依赖安装、TypeScript 和 Svelte 类型检查、ESLint、架构约束通过。数据摘要、资产及锁定上下游的两套生成脚本复验通过。
- Headless 构建后运行 `pnpm exec vitest run --maxWorkers=3`，通过 96 个文件、1153 项测试。Web 生产构建及三份伤害 CLI 示例通过。Web 构建报告大块体积提示。
- Chromium 冒烟测试 7 项通过。本地使用已安装的 Playwright Chromium 和独立预览端口。
