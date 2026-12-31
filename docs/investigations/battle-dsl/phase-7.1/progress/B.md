# B 交接

锁定上游 4.8.0 dde48a7，模拟器 71a93f8。已核对[标记、重施及时钟](../domains/B.md)和[证据](../evidence/B.tsv)。EXP-B-001 已收到既有共识回复，见 OBS-707，不再请求重复实验。下次先查看共用实验队列及观察记录。

运行 `node node_modules/vitest/vitest.mjs run tests/unit/phase-seven-one-modifier.test.ts tests/unit/shield-stacking.test.ts tests/unit/battle-runtime.test.ts --maxWorkers=2`。初次 35/37，历史投影未提供所需 modifier.id，改由 onRemove 读取事实。复跑 3 文件 37/37（含 5 项新特征测试），单文件 ESLint 退出 0。未运行全套 CI，未改生产逻辑。
