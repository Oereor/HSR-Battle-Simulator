# Phase 5 求解实验

## 输入及盲测隔离

以现有离线导入器从维护者指定的本地 Enka 文件 `static/acheron-team-config.json` 取队员配装。站位 1–4 为遐蝶、长夜月、风堇和昔涟。StageID 为 `30127122`，战斗种子固定为 `1`，预登记同轴复演种子为 `2, 3, 5`。开战设置允许从通用能力列表搜索。由 `assemble` 校验全部四份原始养成和节点机制。原始账号输入、规范配装、候选和完整 Replay 由 Git 忽略。

Windows 10.0.26300、Node 24.21.0、Intel Core i9-14900HX，32 个逻辑处理器。初始引擎身份为 `endgame-node-1/stable-av-1/portable-1`，修复通用阶段阻断后在 `endgame-node-2/stable-av-1/portable-1` 重新搜索。数据 4.7.0，角色 `67580248edcb2afc`，关卡 `6984e515cdcc9bc0`，上游锁定提交 `957e082a26122ad5a9f41d7b7746a363c7fcef25`。同版本扩展可恢复先前盲测产生的前缀。历史预设动作、录像与 Replay 输入没有进入求解，新规则运行从相同规范配装重新开始。

```sh
pnpm build:headless
node scripts/verification/prepare-solver-benchmark.mjs
node scripts/verification/benchmark-solver-driver.mjs dist/phase5-benchmark/configuration.json
pnpm battle solve dist/phase5-benchmark/configuration.json --options dist/phase5-benchmark/options.json --out dist/phase5-benchmark/run
```

## 真实开销

从正式配置启动确定性探查，记录短、中、长的实际结束位置。探查按合法候选前进，产物只记录性能和进度。输出 `dist/phase5-benchmark/driver-profile.json`。单次测量中，组装 20.59 ms、新 Runtime 创建 2.47 ms、初始 200 个轻量 tick 11.78 ms。

|决策深度|执行 tick|推进到该深度|检查点数|Snapshot|Trace 读取|前缀导出|完整恢复|轻量恢复|
|---|---:|---:|---:|---:|---:|---:|---:|---:|
|8|3,036|257.93 ms|19|0.86 ms|11.98 ms|3.71 ms|198.59 ms|175.24 ms|
|24|9,473|751.30 ms|65|1.31 ms|29.11 ms|0.18 ms|648.11 ms|608.33 ms|
|60|30,495|2,639.23 ms|155|1.49 ms|91.72 ms|0.38 ms|2,264.26 ms|2,077.45 ms|

Trace 写入保留在上述推进时间内，未单独分离计时。最长样本进程 RSS 高水位约 379 MB，包含同时持有的验证实例。完整与轻量模式的 Trace、快照和前缀逐项一致。恢复仍明显随前缀长度增长。首版省略候选 Runtime 的展示快照，保留原始 Trace、顺序和检查点标记，最后全记录复验。进一步恢复优化需要完整证明闭包、随机流、调度和身份的隔离一致性。

## 策略选择

从多策略试跑获取快速基线，然后比较有限前沿的分支恢复。调整终结技保留策略、召唤单位技能分类、合法开战组合和独立策略种子。使用波次、轮次预算、生命池及资源评分排序，前沿按波次、轮次和 AV 余量分桶保留备选。找到普通胜利后，从其未跨目标轮次的合法分叉补充邻域候选。这里的前沿和分桶属于有损筛选。正式执行、复验和 Replay 保持原引擎语义。[Anytime Heuristic Search](https://arxiv.org/abs/1110.2737) · [Beam-Stack Search](https://cdn.aaai.org/ICAPS/2005/ICAPS05-010.pdf) · [Width-Based Algorithms](https://www.ijcai.org/proceedings/2021/702)

## 共享生命池结算阻断

扩展运行捕获 `Inactive modifier holder`。合成复现给首领共享 HP 代理附加纠缠，先验证非致命命中正常叠层，再在致命命中令代理进入 Limbo。原规则在攻击收尾重新施加存活目标专用的 Modifier 并中断，阶段恢复没有执行。

锁定的 TurnBasedGameData `957e082a` 中，`Config/ConfigGlobalModifier/GlobalModifier_Common_Specific.json:7388,7787–7957` 记录纠缠以受击事实更新现有计数，`Config/ConfigAbility/Monster/Monster_W4_Hearse_00_Ability.json:5335–5357` 记录阶段过程可消除控制者和代理上的状态，包括非存活代理。通用修复只跳过对已失去存活资格的纠缠持有者的更新。合成回归核对了攻击收尾、阶段恢复、状态清理、活目标叠层以及旧规则继续报告原阻断。失败搜索未保留每条阻断的精确前缀，所以同名诊断的其它来源仍待核实。

## 初始规则跑分记录

|运行目录|策略及约束|结果|
|---|---|---|
|`initial`|单 Worker，180 s，边界采样，前沿 16，12 次策略试跑上限，策略 seed 20261220|执行 180.00 s，1,684 节点、1,729 分支、202 次剪枝、15 个保留前缀。1T 两波胜利，304.1152 AV。新 CLI 进程严格重建通过。|
|`portfolio`|单 Worker，最多 36 次试跑，边界采样，300 s 上限，策略 seed 890371|执行 133.70 s，3,111 节点及分支、23 次剪枝。1T 两波胜利，242.1957 AV。分波 84.8971 / 157.2987 AV。四条分支留有机制诊断。|
|`expanded`|从初轮恢复，边界采样，前沿 40，360 s，策略 seed 178203|2,759 节点、2,844 分支、702 次剪枝。1T 两波胜利，245.3709 AV。捕获共享 HP 代理的 Modifier 阻断。|
|`windows`|仅显式窗口，前沿 40，300 s，策略 seed 432249|3,292 节点、3,343 分支、613 次剪枝。1T 两波胜利，272.9858 AV。|
|`neighborhood`|恢复并加入已验证胜利的邻域，前沿 40，420 s，策略 seed 931567|3,116 节点、3,210 分支、737 次剪枝。1T 两波胜利，242.1957 AV。|
|`guided`|恢复并尝试保留当前胜利轴的后续输入，360 s，策略 seed 172043|2,925 节点、3,005 分支、562 次剪枝。1T 两波胜利，245.3709 AV。|

## 新规则盲测与交付

以下运行位于 `dist/phase5-benchmark-fixed`。每次采用单 Worker，部分实验并行，耗时不直接用作公平的算法吞吐比较。

|运行目录|策略及约束|结果|
|---|---|---|
|`hybrid`|边界采样，前沿 48，360 s，策略 seed 931567|最后进度在 257.01 s，2,440 节点、2,489 分支、630 次剪枝、47 个候选。运行超过预算后仍无进展，安全停止。保留 242.1957 AV 的 1T Replay、终止报告及可恢复前缀。|
|`rollout`|50 次试跑上限，边界采样，320 s 上限，策略 seed 890371|执行 204.11 s，4,478 节点及分支、37 次剪枝。1T 两波胜利，242.1957 AV。峰值 RSS 约 1.45 GB，未报告阻断。|
|`every-step`|18 次试跑上限，逐 tick 采样，180 s 上限，策略 seed 707321|执行 106.55 s，2,280 节点及分支、13 次剪枝。1T 两波胜利，242.1957 AV。未报告阻断。|
|`resumed`|恢复 `hybrid` 的前缀，100 s，策略 seed 998113|646 节点、675 分支、177 次剪枝。1T 两波胜利，337.1718 AV。时间预算正常退出，保留 48 个候选，峰值 RSS 约 624 MB。|

**最佳已验证结果为 1T，累计 242.1957 AV，两波分别用时 84.8971 和 157.2987 AV。** 两波清除、种子流及终态已在独立 Runtime 复验。该次搜索未找到 0T。第二波跨过了自身的 150 AV 轮次边界，累计 AV 单独用于统计。最佳文件位于 `rollout/replay.json`、`operation-axis.txt`、`report.json` 和 `independent-verification.json`。CLI 及干净 Chromium 会话验证了最新版 Schema 4 的加载和同源操作轴。

两条可读的未完成路线保存在对应目录的 `closest-prefix-replay.json`、`closest-prefix-axis.txt` 和 `closest-prefix-summary.json`。原混合搜索前缀停在第二波 260.2486 累计 AV，轮次余量 1.2168 AV，观察到的存活敌方生命池剩余约 71,519 HP。恢复搜索的前缀停在第二波 258.3603 累计 AV，轮次余量 37.1468 AV，存活生命池剩余约 543,312 HP。两者均已独立恢复为 `pending`、`cycle = 0`。

最佳 1T 路线在种子 2、3、5 都按语义完成第一波。种子 2 在第二波缺少原来所选的召唤代次与站位，种子 3 在原窗口没有可用的遐蝶终结技，种子 5 的原终结技窗口与当前连发目标窗出现分歧。调查使用相同主动操作，并略过没有使用的额外插入机会。明细见 `rollout/same-axis-stability.json`。

前缀重演耗时和攻略分支覆盖是当前的主要限制。单次执行停滞的内部位置还未确定。CLI 和浏览器已增加独立墙钟保护，保留最后上报的胜利和可用检查点。未来继续搜索时，优先对照第二波的资源携带和阶段过渡窗口，定位停滞首个状态，再比较更低成本的严格恢复与更广的终结技插入机会。实机 0T 验收仍待达成模拟目标后开展。

## 通用配置对照

在新规则下使用黄泉、花火、千冶·刃和灵砂的受支持配置，固定同一关卡，目标为任意完整胜利。6.06 秒内自动搜索 193 个节点和分支，独立复验两波 `won`，轮次 6，累计 811.8593 AV，未出现不支持的决策。另一阵容的旧规则对照在黑萨姆的敌方多候选窗口收到 `unsupported`，该选择保留给将来有证据的敌方策略。
