# Scenario E 录像证据

原始录像、时间基准与解码缺口见 [元数据](video-metadata.json)。[执行计划](PLAN.md)记载 E11–E17 的验收要求。

- [动作索引](actions.json)使用从零开始的解码帧号，记录画面所见标识。只将有明确玩家操作证据的动作转成 Replay 输入。演出出现时刻不等于预约时刻。
- [帧索引](frame-index.json)按源帧排列，数值单位为 1/90000 秒。解码帧小于 839 时与源帧号相同，从 839 起加 4 得到源帧号。视频时间是 PTS 除以 90000。解码工具稀疏缓存每四帧的 PNG。
- [独立读数](observations.json)记录视频 HUD，语义边界尚未唯一识别的读数留作候选锚点。精确读数可以独立核对，关联到运行时检查点前不计入共同见证。
- [人工核对](human-review.md)记录待确认事项，用户回复保留来源与置信度。
- [差异](discrepancies.md)、[机制矩阵](matrix.md)与[阶段报告](report.json)记录当前验收范围和恢复点。[可辨认的随机结果](random.json)保存录像中可独立判断的暴击。
- 原 search-progress.json 记录修复前的 16 条排除路径。当前检查点依次是 search-box-supreme.json、search-968-supreme.json、search-supreme.json。trial-844.json 保留回点修复前的候选选择，复用时重新检查每个窗口。其余 search 文件为机制迭代时的历史证据，不能跨版本续用。

### 暂停位置

严格通过至帧 1464，202 个输入，64 项比较。帧 1480 和 1544 的模拟显示均高 1。第三盒含虚数击破 5029。两次 Supreme 的候选顺序及下一额外回合至帧 1624 的诊断结果见[差异](discrepancies.md)。不将诊断后缀计入共同见证。Q-E001–005 均已记录，无待答项目。

### 当前版本复验

~~~powershell
pnpm build:headless
node scripts/verify-elation-prefix.mjs --resume docs/investigations/scenario-e/video-verification/search-box-supreme.json --branches 16
node scripts/verify-elation-envoy.mjs
node scripts/verify-elation-salvo.mjs
~~~

按顺序执行。后两条默认只复验，--write 才更新检查点。新版本先另存旧文件。父检查点保留全部开场匹配根；envoy 使用其中一条并改选若干火花弹射目标及暴击，消费录像约束的互动和令使输入。salvo 从父 Replay 继续。pending 每项 before 表示保留前 N 个输入、在下一个合法窗口尝试 select。salvo 的 prefixFrontier 指 pending 中属于通过前缀的前若干项，余项需参考 diagnosticSuffix。后者在第一次未解决偏离之后，不是通过路径。三个终结技的预约窗口只是合法假设。未穷举预约或随机分配。


复现命令从仓库根目录运行。缓存已存在时，`python -B scripts/index-sw.py 5 190 "1030,90,220,100" 844:885:8 968:1017:8 1228:1277:8 2396 2400 2408` 生成右上总伤裁切，输出在被 Git 忽略的 `.video-evidence/sw/sheet.png`。
