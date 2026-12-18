# 复验
Node 26.5.0，pnpm 11.9.0。pnpm install --frozen-lockfile 成功，更新提示元数据网络警告。pnpm build:headless 与 E 交接所列五个只读脚本通过。
注册表扩展初版类型推断把场景 ID 扩成 string，导致 TS7053，后续泛型尝试 TS2345。改为注册项联合类型后 typecheck 通过，pnpm test 655 项通过。

## 最终检查

- pnpm typecheck、pnpm lint、pnpm check:architecture、pnpm audit:architecture、pnpm check:assets 通过。Svelte 零错误零警告，架构无违规或未解析项。
- pnpm test 共 73 文件 658 项通过。pnpm test:invariants 25 项、pnpm test:properties 8 项、pnpm test:explore 8 项通过。初次 Inspector 专项因旧用例在历史直接排队失败，改为验证只读和返回实时后同窗排队，原观测锚点及 Replay 断言保留。
- pnpm build 通过，Vite 提示主包超过 500 kB。CI 的 pnpm damage 三例、examples/wave-one.mjs --auto 及 scripts/check-ui-replays.mjs 对 A/B/C 输入、轨迹和检查点比较通过。A waveCleared，B scenarioCompleted，C victory。
- pnpm test:browser 共 11 项通过。沙箱内 4198 EPERM，获准使用沙箱外临时服务。默认 Chromium 1234 缺失，使用 CHROMIUM_PATH 指向本机缓存 chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell。未下载新浏览器。运行环境为本地 macOS，并非远程 Linux CI。
- node scripts/verify-scenario.mjs 分别对 break-moc、acheron-moc、remembrance-black-echo-moc 执行 --functional，第二波确定性胜利，各 124、193、124 输入。acheron-moc --strict --branches 7 返回 0。E 不变量路线第二波胜利，录像只读结果见暂停记录。

## 历史非零返回

分别运行 node scripts/verify-scenario.mjs archer-moc --json 和 remembrance-moc --json。A 返回 1，incompatible，86 匹配、1 不匹配、30 未对齐。B 返回 2，unresolved，31 匹配、1 证据不足、163 未对齐。通过 git archive 06f04f5 在独立临时目录构建原版，使用相同依赖和命令复验，两份 JSON 各自与原版 cmp 完全一致。未更改旧基线。

## F 复现

```sh
pnpm build:headless
node scripts/verify-scenario.mjs remembrance-black-echo-moc --functional
node scripts/verify-scenario.mjs remembrance-black-echo-moc --functional --replay scenarios/remembrance-black-echo-moc/functional.json
```

两份结果与 report.json 一致。种子 1，AV 272.98576964994226。版本 remembrance-echo-1:df756082862a34d9:inputs-1-61a767a1fdbdada0。文件 SHA256 845156fbf72b1c3a3994622089d6de19717d660b46b28ba37301e2e35ab0e4cf。
