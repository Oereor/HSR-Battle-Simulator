# 验证记录
起点 main 2281d4b511fea8fe286f1225b241caddfd674962，干净。Node 24.21.0，pnpm 11.9.0。
[历史验证与诊断](../architecture-audit/baseline.md) 适用于旧规则 wave-one-11 / remembrance-25，Schema 2，数据 4.7.0。A 90/26/1，B strict 194 一致、1 证据不足。观测与操作见[验收矩阵](../composable-runtime/acceptance-matrix.md)。以下 SHA256 为本轮起点实测。

- src/battle/data/wave-one.json c46a18ef817529b75fd59d0b42ceb19a94e8c9106f5a8b5f0aa3a6eba666a454
- src/battle/data/remembrance-moc.json 5428e42634ddd8e7afeb1590c55a4d5888884228aecff8bcab0dde7896270d98
- .video-evidence/remembrance-v25-candidate.json 9a860ed0b60407d941c956a40057b11162ac758552b561c0711fc73fc00b9a23

## P1
pnpm test 在起点通过 28 文件 273 项。node scripts/audit/verify.mjs 与新增双路径测试复现旧版误判（期望 1 项冲突，实际 0）。联合候选按全部已知约束求交，未投影不作为见证。共同候选编号 0 为主轨。空交集后的局部读数只用于定位。
