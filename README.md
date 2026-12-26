# HSR-Battle-Simulator

离线战斗模拟器与有限预算求解器。可按游戏数据重算玩家配置、自由组合队伍和关卡，用同一套战斗规则手动模拟、重播 Replay 或自动求解。另支持单次伤害与属性计算。

## 当前能力

- Headless 可从本地 Enka JSON 导入角色配置，核对技能和装备支持度，并为已实现的角色、敌人和节点创建独立会话。
- Stage Catalog 收录四个既有节点及 v4.8 喜笑与悲泣的骑士（一）、王棋和绝境王棋。普通混沌回忆与 Tierce 都按单节点全波清除判定胜利。部分支持的亚婆离节点保留两个研究入口，分别停在首波结束和第二阶段入场。 [异相仲裁关卡与机制覆盖](docs/investigations/phase-six-three-arbitration.md)
- Web 支持本地角色库、多配装、自由编队、独立选关与秘技开战。规范角色与草稿保存在当前浏览器 IndexedDB，原始 Enka 文件不保存、不上传。
- Schema 4 Replay 内嵌参战配置，可独立严格重建。观察节点支持播放、历史跳转、实际目标及双方节点伤害。历史研究入口保留 Schema 3。伤害计算可从网页、CLI 或 Headless API 使用。
- CLI 和浏览器支持有限预算自动求解，输出可独立验证的 Replay 与操作轴。Phase 5.1 的漆黑残响 12-2 真实配装 0T 已通过维护者实机验收。Phase 5.2 修复长夜自动选敌和死龙连喷，提供当前规则的 Profile 覆盖矩阵和跨版本对照。[历史验收](docs/roadmap/general-solver-transition/phase-five-one.md) · [当前审计与验收](docs/roadmap/general-solver-transition/phase-five-two.md)
- Phase 6.1 加入记忆开拓者与迷迷、加强希儿和加强瓦尔特的 E0–E6，提供 21 张光锥的 S1–S5 及 18 个既有角色的补齐审计。[交付与验证](docs/roadmap/general-solver-transition/phase-six-one.md)
- 当前范围以角色、装备、敌方和场景清单及运行时诊断为准。[支持范围](docs/roadmap/general-solver-transition/README.md)

## 安装与运行

使用 Node.js 22.13+ 的 22.x 或 Node.js 24+，以及 pnpm 11.9.0。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

根路径打开通用战斗配置，`#research` 打开历史预设研究，`#damage` 打开单次伤害工具。独立构建用 `pnpm build`。CLI 示例和 Headless 装配见[开发与验证](docs/development.md)。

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
