基线 pnpm test 340/340。A --steer-enemies --branches 40 为 90 直接、26 单项、1 差异。B --steer-enemies --branches 256 为 31 直接、163 前缀、1 证据不足。
M1 pnpm typecheck、lint、test 351/351 通过，CLI super-break 250647.799248，elation 32894.806。
M3 P6–7 通过 pnpm typecheck，weakness-break 19/19。
M3 + 装备工作树 pnpm lint、pnpm typecheck、pnpm test 389/389。super-break、weakness-break、break-equipment 合计 37/37。新版 B v31 严格 194/0/1。

## 2026-12-14 · break-2

从 HSR-Battle-Simulator 根目录运行。Node 26.5.0、pnpm 11.9.0，提取器另用本机 Node 24.19.0。冻结安装使用已有依赖成功，pnpm 更新提示的元数据请求失败，未影响安装。以下本地 CI 通过，41 个测试文件共 418 项。build 包含 build:headless 与 build:ui。

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm test
pnpm build
for name in basic-damage additional-damage bleed super-break elation; do pnpm damage examples/$name.json; done
~/.nvm/versions/node/v24.19.0/bin/node --experimental-transform-types scripts/extract-wave-one.mjs --scenario break --check
node scripts/verify-scenario.mjs archer-moc --steer-enemies --branches 40 --json
node scripts/verify-scenario.mjs remembrance-moc --steer-enemies --replay .video-evidence/remembrance-v31-verified.json --strict --json
node scripts/verify-scenario.mjs break-moc --functional
node scripts/verify-scenario.mjs break-moc --functional --replay .video-evidence/break-v2-functional.json --json
node examples/wave-one.mjs --scenario break-moc --auto
```

A 返回 1，B 严格返回 2，原因见 progress.md。C 功能回放返回 0，AV 585.2137878519201。通过 --out-replay 首次导出到上述忽略目录，拒绝覆盖。无录像时 C --strict 返回 2。浏览器通过 Vite 检查战斗检查器 → 流萤队伍 → 推进到输入。首次窗口为同谐开拓者 AV 41.14，黑日狮鹫韧性 160/160、虚拟 64/64，弱点物理、火、量子。jsdom 覆盖三场景切换与跨场景导入。浏览器检查完成后停止本机服务。
