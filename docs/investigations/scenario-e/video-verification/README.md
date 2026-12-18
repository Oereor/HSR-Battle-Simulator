# Scenario E 录像证据

> **PAUSED** · 06f04f5 · 第一波 Q-E011 聚合阶段通过。第二波待恢复，全局共同见证未完成。以[最新交接](../handoff.md)的 449 输入为准，以下旧进度按历史保留。

原始录像、时间基准与解码缺口见 [元数据](video-metadata.json)。[执行计划](PLAN.md)记载 E11–E17 的验收要求。

- [动作索引](actions.json)使用从零开始的解码帧号，记录画面所见标识。只将有明确玩家操作证据的动作转成 Replay 输入。演出出现时刻不等于预约时刻。
- [帧索引](frame-index.json)按源帧排列，数值单位为 1/90000 秒。解码帧小于 839 时与源帧号相同，从 839 起加 4 得到源帧号。视频时间是 PTS 除以 90000。解码工具稀疏缓存每四帧的 PNG。
- [独立读数](observations.json)记录视频 HUD，语义边界尚未唯一识别的读数留作候选锚点。精确读数可以独立核对，关联到运行时检查点前不计入共同见证。
- [人工核对](human-review.md)记录待确认事项，用户回复保留来源与置信度。
- [差异](discrepancies.md)、[机制矩阵](matrix.md)与[阶段报告](report.json)记录当前验收范围和恢复点。[可辨认的随机结果](random.json)保存录像中可独立判断的暴击。
- 原 search-progress.json 记录修复前的 16 条排除路径。当前检查点依次是 search-box-continuation.json、search-968-continuation.json、search-continuation.json，supreme 三份保留作旧机制历史。trial-844.json 保留回点修复前的候选选择，复用时重新检查每个窗口。其余 search 文件为机制迭代时的历史证据，不能跨版本续用。

### 当前恢复位置

维护者接受口径由 `search-accepted-prefix.json` 保存，343输入推进至帧1820、PTS6769260，约01:15.214。与早期同一路径57项衔接，新增28项全部匹配。仅帧1480/1544累计允许±1，原观测和零容差差异保留，零容差前缀仍为1464。E17全局共同见证尚未获得。

第三次强化首盒击杀两名天人后停止当前行动，随后执行两次分裂，再额外回合续射66发与2盒。91/206/7对应两次分裂之间，全部分裂后为96/211/7。第三次首盒前15/后19发目标分配是一条合法候选，未宣称逐发观测或唯一。

`continuation-observations.json` 保存约01:19–01:25新读数，尚未确认稳定命中边界。`search-resumed-diagnostic.json`保存9种剩余盒种组合及固定合法目标分配，附可重放输入选择和确定性trace，只用于边界诊断，不推进接受前缀。

### 当前版本复验

~~~powershell
pnpm build:headless
node scripts/verify-elation-prefix.mjs --resume docs/investigations/scenario-e/video-verification/search-box-continuation.json --branches 16
node scripts/verify-elation-envoy.mjs
node scripts/verify-elation-salvo.mjs
node scripts/diagnose-elation-precision.mjs
node scripts/diagnose-elation-second-salvo.mjs
node scripts/search-elation-second-salvo.mjs
node scripts/verify-elation-accepted.mjs
node scripts/diagnose-elation-continuation.mjs
node scripts/verify-elation-resumed.mjs
~~~

按顺序执行。除prefix外均默认只复验，--write 才更新检查点。新版本先另存旧文件。父检查点保留全部开场匹配根；envoy 使用其中一条并改选若干火花弹射目标及暴击，消费录像约束的互动和令使输入。salvo 从父 Replay 继续。pending 每项 before 表示保留前 N 个输入、在下一个合法窗口尝试 select。salvo 的 prefixFrontier 指 pending 中属于通过前缀的前若干项，余项需参考 diagnosticSuffix。后者在第一次未解决偏离之后，不是通过路径。三个终结技的预约窗口只是合法假设。未穷举预约或随机分配。


复现命令从仓库根目录运行。缓存已存在时，`python -B scripts/index-sw.py 5 190 "1030,90,220,100" 844:885:8 968:1017:8 1228:1277:8 2396 2400 2408` 生成右上总伤裁切，输出在被 Git 忽略的 `.video-evidence/sw/sheet.png`。

## 本机逐帧提取及诊断

本设备原片位于 `../Game-Video/MoC-SW999.mp4`，配装位于被忽略的 `static/sw999-team-config.json`。录像 SHA256 见元数据，恢复时不改变原帧号和源 PTS 映射。

macOS 可使用系统框架，无需安装 Python 解码依赖。下例按源 PTS 精确提取原尺寸图像，若 actualTime 不符则失败。沙箱可能限制 AVFoundation 解码，需要按工具实际报错申请执行授权。其他平台继续使用原 Python 工具。

```sh
swift -module-cache-path /tmp/scenario-e-swift-cache scripts/extract-video-frames-macos.swift ../Game-Video/MoC-SW999.mp4 .video-evidence/sw/native 6117750 6128910
```

`followup-observations.json` 单独保存新增观测，保留原 observations 和旧检查点。帧 1644 原自主读数 946515 已据连续原画面修订为 946513。Q-E007 的约 958402 在帧 1647 原画面中出现，属于后续弹射累计。两者分开记录。

`precision-continuation.json` 仅测试七种累计策略，不覆盖完整原生浮点表达式，全部策略都未同时匹配首轮七个可靠累计。不可据此修改全局数值类型。

`search-second-continuation.json` 从父 prefix 与 diagnosticSuffix 恢复。Q-E008 确认盒种 1/3/1 及终击后两名天人存活，已保存排除的六个盒种备选，66 个选敌备选已在 `search-second-continuation-targets.json` 完成单次改选、其余保存后缀不变的检查，66/66 均满足本段诊断约束。候选选敌分配和约第 5 段归零不视作逐段观测。后续行动从约帧 1784 起总伤重新起算，帧 1864 资源不得附到第二轮末状态。

目标分配搜索先写入8条，再从检查点续跑58条，逐分支原子保存。无参数时只读重放所有已搜索分支并验证trace。继续增加预算使用 `node scripts/search-elation-second-salvo.mjs --branches 8 --write`，目前限定的66条已全部检查。该范围没有覆盖多处同时改选、前三十四发的其他分配或预约窗口。66条均相容说明当前观测无法唯一确定弹射分配，不将其计作严格通过。


当前 continuation lineage 替代 beans-order/group-order 作为默认恢复链，历史文件全部保留。当前66条备选已在新指纹下重新验证，a29de934，66/66相容，限定范围pending0。旧c1221c8f是历史结果，不混作当前结果。需要扩展搜索时保留新文件与既有种子。


最新接受前缀 `search-resumed-prefix.json` 承接上述1820检查点至2048、PTS7613550，约01:24.595，412输入。5项新增累计匹配，同一路径完成66发/2盒与终击。候选盒种1/3及固定合法选敌保留为候选，不宣称逐发实录。帧1940与1944均见398483，1984为1340355，2016为1794787，2048为2299713。帧1952的579613位于群体盒伤动画内部，未对齐稳定结算边界，保持unaligned。后续应从本检查点继续至第一波收尾，不能将局部支持等同于全局共同见证。


`wave-end-observations.json` 保存2060–2424后续原图读数与敌方标题，尚未比较。下一合法输入窗口为真珠选择技能，接续候选必须结合原图及合法随机选择，不能直接采用本地探针的任意选项。

## Q-E011 第一波聚合阶段检查点

当前第一波阶段恢复使用 `search-wave-one-aggregate.json`，父节点为343输入的 `search-accepted-prefix.json`。不会覆盖412输入的旧固定目标候选。运行 `node scripts/verify-elation-wave-one.mjs` 可只读复验，`--write`原子保存。

449输入的同一合法路径满足以下阶段条件。

- 01:24显示总伤2299713，候选原值2299713.252791794。
- 01:25四敌均存活、未击破且条长接近。候选HP约33%–38%，韧性约34%，是模拟状态，录像仅作定性相似判断，未按像素校准精确百分比。
- 阿哈时刻compound内火花的一次欢愉技击杀四名天人，四个死亡事件均属于该技能的同一action。之后进入第二波，Replay一致。

剩余66发采用合法目标轮流分配，盒种1/3，大剑目标为首个合法选项。后续真珠强化普攻、暴击发生、同AV首选及行动后继续均为合法候选输入，未宣称原画面逐窗确认。真珠实际候选1010952.854556尚未对齐录像791561，火花单技能总伤2098480.090567与画面4174867的累计范围尚未对齐。上述读数保留，不计作精确通过。Q-E011阶段口径通过，全局共同见证仍未完成。
