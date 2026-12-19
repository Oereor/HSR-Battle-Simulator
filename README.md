# HSR-Battle-Simulator

离线战斗模拟器，为后续通用战斗求解器提供可组合、可验证的战斗运行时。支持单次伤害和属性计算，也支持按游戏数据重算玩家配置、组装敌方与关卡，并推进完整战斗。

## 当前能力

- Headless 可从本地 Enka JSON 导入角色配置，核对技能和装备支持度，并为已实现的角色、敌人和节点创建独立会话。
- Stage Catalog 收录四个节点。普通混沌回忆与 Tierce 都按单节点全波清除判定胜利。部分支持的亚婆离节点保留两个研究入口，分别停在首波结束和第二阶段入场。
- Web 提供六个版本化战斗预设、战斗检查和 Schema 3 Replay 导入导出。伤害计算可从网页、CLI 或 Headless API 使用。历史 Replay 按对应规则版本重放。
- 当前范围以[角色、装备、敌方和场景清单](docs/roadmap/general-solver-transition/README.md)及运行时诊断为准。自由组队网页、实时 Enka API、新版 Replay 与自动求解仍在后续阶段。

## 安装与运行

使用 Node.js 22.13+ 的 22.x 或 Node.js 24+，以及 pnpm 11.9.0。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

根路径打开战斗配置，`#damage` 打开单次伤害工具。独立构建用 `pnpm build`。CLI 示例和 Headless 装配见[开发与验证](docs/development.md)。

## 验证与生成数据

```sh
pnpm typecheck
pnpm test
pnpm data:check
pnpm check:assets
```

日常运行使用仓库内的生成数据。维护者可用 `pnpm generate:player --check` 和 `pnpm generate:stage --check` 对照锁定上游版本完整再生。[开发与 CI 命令](docs/development.md#验收命令) · [数据再生](docs/development.md#数据再生)

## 开发文档

- [架构与公开接口](docs/architecture.md)
- [Character、Equipment、Enemy 和 Stage Profile 开发指南](docs/profile-development.md)
- [机制规格、待验证问题与历史证据](docs/mechanics.md)
- [General Solver Transition 路线与交接](docs/roadmap/general-solver-transition/README.md)
