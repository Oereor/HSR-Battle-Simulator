# A2 调度与攻击生命周期

已完成。基线 71a93f8，锁定 4.8.0 dde48a7。沿用 Phase 7.0 证据回读 22 项。见 [研究](../domains/A.md) 与 [索引](../evidence/A.tsv)。跨角色和昔涟由主线维护。

2026-12-31 在模拟器根目录执行。初次采样用空序列打印四组击杀轨迹，随后按实际记录固定特征。首次类型检查发现联合类型有无 hit 字段的差异，已加类型守卫并重跑。

- `node node_modules/vitest/vitest.mjs run tests/unit/phase-seven-one-scheduling.test.ts tests/unit/battle-scheduler.test.ts --maxWorkers=1` 通过 2 文件 19 项，其中新增 10 项。
- `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json` 退出 0。未运行完整 CI。

无需改动生产行为。若获得可控的逐击计数条件，再评估 A2-03 实机对照。保留 OBS-701 至 704 的边界。
