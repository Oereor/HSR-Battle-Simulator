# 验证记录
起点 main 2281d4b511fea8fe286f1225b241caddfd674962，干净。Node 24.21.0，pnpm 11.9.0。
[历史验证与诊断](../architecture-audit/baseline.md) 适用于旧规则 wave-one-11 / remembrance-25，Schema 2，数据 4.7.0。A 90/26/1，B strict 194 一致、1 证据不足。观测与操作见[验收矩阵](../composable-runtime/acceptance-matrix.md)。以下 SHA256 为本轮起点实测。

- src/battle/data/wave-one.json c46a18ef817529b75fd59d0b42ceb19a94e8c9106f5a8b5f0aa3a6eba666a454
- src/battle/data/remembrance-moc.json 5428e42634ddd8e7afeb1590c55a4d5888884228aecff8bcab0dde7896270d98
- .video-evidence/remembrance-v25-candidate.json 9a860ed0b60407d941c956a40057b11162ac758552b561c0711fc73fc00b9a23

## P1
pnpm test 在起点通过 28 文件 273 项。node scripts/audit/verify.mjs 与新增双路径测试复现旧版误判（期望 1 项冲突，实际 0）。联合候选按全部已知约束求交，未投影不作为见证。共同候选编号 0 为主轨。空交集后的局部读数只用于定位。

## BUILD-001
Node 24 下分别运行 node --experimental-transform-types scripts/extract-wave-one.mjs --scenario archer --check 及 remembrance，两者 Verified。相邻 HEAD a577af44。通过 git archive 从 scripts/scenario.lock.json 锁定的 7c14aacf 提取源码到一次性 dist 目录，生成物仍取自 --database 指定的本地仓库。首次隔离缺 lossless-json，按锁定 pnpm-lock 核验并解析 4.3.1 后复跑通过。--upstream 指定配置仓库。依赖 Git、tar 和本地生成产物。核心属性合成源码以 LF 归一后计算 SHA256。

## P2
node scripts/audit/runtime.mjs 在旧版 1 HP 正阳狮鹫 402301001 首技 #238 触发 Inactive modifier holder，3000 HP 对照正常。pnpm exec vitest run tests/unit/evernight-profile.test.ts 修复后 11/11，按资源 after-before 核验 E2 +4。首段或末段致死均只计一次。

旧版 B --branches 256 为 31 一致、163 相容、1 证据不足，存在一个共同候选，待查 3。v25 strict 194 一致。v26 直接加载 v25 按预期拒绝。使用相同 seed/mode/budget 构建新 Runtime，每次 advance 核对 window.kind 和有序选项 ID，重新提交选择或终结技，共 278 次。新导出与重放再导出深度相等。未改旧文件。
node scripts/verify-scenario.mjs remembrance-moc --steer-enemies --replay .video-evidence/remembrance-v26-candidate.json --strict 退出 2，194 一致、0 差异、1 首次窗口能量证据不足。新文件仅本地，SHA256 9be0b411b308311da0b1ea174577edc1cc95d755b940e331ed4014e149d66488。

## 联合判定口径
matched 为主路径直接读数，compatibleRandomBranch 为仍有共同前缀的备选读数，localRandomMatch 为交集清空后的单项备选读数。只有 joint 为 primary / alternative 且 witnesses 非空才说明存在满足全部已知观测的候选。incomplete 表示预算未尽探或执行阻塞，unresolved 包含缺失投影或无已知约束，incompatible 只针对已提供的候选集。

## M1 综合验证
pnpm install --frozen-lockfile、typecheck、lint、test（28 文件 281 项）、build（headless 和 UI）及 pnpm damage 三个 CI 样例通过。bebd465 后复跑验证单测 9/9 和 build:headless。
两个场景 node examples/wave-one.mjs --scenario <id> --seed 1 或 2 --auto --out 新文件，--auto --load 再导出，四组 SHA256 分别相同。
node scripts/verify-scenario.mjs archer-moc --steer-enemies --branches 40：wave-one-11，90 直接、26 仅单项随机相容、1 差异，首处 a-ica-first-skill-total 70.90080 s trace 969 计算 129093.24781212742。待查 2，无全段见证，不能断言随机空间无解。未改观测。
同命令 remembrance-moc --branches 256：remembrance-26，31 直接、163 前缀相容、1 证据不足，0 差异，共同候选 1，完成 13、待查 3、后续操作不相容 4。两场景均 0 未支持和未对齐。

## P3
四个反例在原版失败，修复后三套 Profile 41/41。node scripts/audit/teams.mjs 证实风堇与花火从空收益变为充能 1、回能 5，Archer、遐蝶对照不变。A 可转移军功给辅助，升级 wave-one-12。首次全测 284/285，唯一失败是集成测试仍断言 v11。更新为明确要求 v12 并拒绝 v11，复跑 285/285。lint、typecheck 通过。A 指定敌技 40 和 B v26 strict 与 M1 相同。B 锁定配装未给遐蝶装备虹光。

## P4–P5
手动停止连续焰息前无附伤，停止后一次，余额归零。长夜两次多段攻击与主人攻击交错，只结算一次。双 S1 同时施加且再次刷新，仅一份 18%，两本余额独立。异叠影冲突明确诊断。pnpm typecheck、lint、test 28 文件 289 项、build:ui 通过。A 40 和 B strict 结果同 M1，规则 wave-one-12 / remembrance-26。换穿场景不改变发布配装。

## 独立复核
发现 attackEnded 派发晚于帧出栈时原去重表已丢失。改由 Runtime 按攻击 ID 管理，待事件队列与活动引用均清空后释放。普通和手动结束的攻击均补充收束监听测试。

联合检查不能只看 mismatched 计数。两条各缺一个投影、另一读数均冲突的路径，交换顺序都应联合失败，退出 1。未完成搜索或无法判定且没有确定差异时退出 2。主轨仅为前缀需显式声明 primaryIsPrefix。验证单测 10/10。

M2 B 256 分支为 31 直接、163 前缀相容、1 证据不足，有 1 共同候选。A/B 两种子再导出 SHA256 相同。node --experimental-transform-types scripts/audit/build.mjs 退出 0，焰息 #51 易伤 0.18。node scripts/audit/runtime.mjs 狮鹫 1 HP 与 3000 HP 均 waiting。node scripts/audit/verify.mjs 互换观测均有一项冲突。复核后收束测试两文件 32/32。

## M2 最终复跑
代码 47746d6。pnpm lint、typecheck、build:headless 通过。第一次 pnpm test 291/292，wave-one.test.ts 离线重放耗时 15234ms 超过原 15000ms 限制。未改测试及阈值，原命令复跑 28 文件 292/292。pnpm build:ui 通过。A 40 原差异仍在，B v26 strict 再次 194 一致、1 证据不足，退出 2。浏览器 smoke 与全项目终验尚未执行。

## P6
新增连续施技反例原先外部 3→1、延迟 3→1，修复后为 3 和 2。cyrene-profile 与 battle-inspector 两文件 22/22。typecheck、build:headless 通过。audit/runtime.mjs 中 firstTurn=99 的四项都保持 2。时钟推进改变执行步及历史身份，A wave-one-13 指定敌技 40 为 90/26 单项/1，首差异 trace 968 读数不变。B remembrance-27 从 v26 逐窗口重新输入 278 次，导出再重放一致，strict 194/0/1 退出 2。

## P7
P7 类型检查通过。composition.test.ts 14/14，另三文件 42/42。24 种站位的 HP、能量、资源（风堇累计治疗另列）、持续效果及行动顺序一致；移除风堇秘技不再自动补回。v28 首次行动由 Timeline 决定，原 278 项输入中首项改为检查已发生的长夜自然行动，余下 277 次逐窗核对选项、提交并重新导出，strict 194/0/1，退出 2。

## P8 清波
初版系统/普攻/战技/追击/附伤/末波六项测试全红。改动后 battle-runtime 与 castorice-profile 36/36，typecheck、build:headless 通过。audit/runtime 两种清波均 2 能量、0 queued。A wave-one-14 指定敌技 40 为 90/26 单项/1，首差异 trace 968。B remembrance-29 由 v28 逐窗口重新输入 277 次，重放相同，strict 194/0/1。

P7 补测：pnpm exec vitest run tests/unit/composition.test.ts 18/18。风堇首次战技后 postAction 小伊卡读数 35414 / 35572，与维护者观测相符。

P8 跨波：pnpm exec vitest run tests/unit/moc-turbulence.test.ts tests/unit/timeline.test.ts 11/11。第二波检查点阿哈剩余 75 AV，笑点 25，对照场地对象重置为 200 AV，重放快照相同。

## M3
M3 abfd2d3。pnpm install --frozen-lockfile、typecheck、lint、test 309/309、build（headless + ui）、三种 damage 示例、两份 extract-wave-one --check 均通过。examples/wave-one.mjs 两场景 seed 1/2 --auto --out 后 --load 再导出，四组 SHA256 相同。scripts/verify-scenario.mjs remembrance-moc --steer-enemies --branches 256 退出 0，直接 31、联合 163、单项 0、差异 0、证据不足 1、未覆盖 0，1 条共同候选，完成 13 待查 3。strict 194/0/1。A 90 直接、0 联合、26 单项、1 差异、0 证据不足、0 未覆盖，搜索未完成。

## P9 数据所有权
审计四项从 [1,9,9,9] 变为 [1,1,1,1]。新增开场、compute、监听器共享对象修改后重读历史反例先红后绿；修改装配使用的原始秘技参数不影响后续进战。pnpm typecheck、lint、test 311/311。

P9 Schema 2 mode、seed、budget 缺失时原先三例全红，修复后缺失和 null 均拒绝，pnpm typecheck 和 battle-runtime 22/22 通过。未改变协议或已发布合法输入。

P9 低等级。双 extract-wave-one --check、pnpm typecheck、lint、test 317/317。遐蝶 75 级晋阶 6 白值 HP 2844.576，均衡 5 上限 34000，开场新蕊 10200；均衡 4 为公式分支的合成对照，非实际账号合法性证明。缺失均衡明确诊断。原两场景数据未变化。

814150e：node scripts/audit/teams.mjs 退出 0。node scripts/verify-scenario.mjs remembrance-moc --steer-enemies --replay .video-evidence/remembrance-v29-candidate.json --strict 为 194/0/1，退出 2。archer-moc --steer-enemies --branches 40 退出 1，90 直接、26 仅单项、1 差异，70.90080s trace 968 实算 129093.24781212742，仍有 2 待查。

P9 BUILD-002：新增十项拒绝测试先全红。修复后 composition 35/35，双 --check、audit/build.mjs、audit/teams.mjs 通过，刻律德菈 75 级 S1 重新生成白值 2232.24，旧 2310.84 与同 TID 换件旧贡献拒绝。审计脚本对照合法降级时同步传递已生成忆灵等级。原审计反例保留于 ba8ef72。

P9 VERIFY-002：初始点 3 改 2 同版本首次执行前原测试失败，修改后点数、能量、站位、世界等级、敌方、后续波次、技能系数和秘技选择均可区分，改名与验证配置不影响身份。typecheck、lint、build:headless、vitest 332/332。v29 直接重放遭拒，277 项输入核对窗口和选项后提交，新建 .video-evidence/remembrance-v30-candidate.json 并重放相同，strict 194/0/1 退出 2。A v15 指定敌技 40 仍 90/26 单项/1，首差 trace 968，退出 1。

P10 cyrene-profile、castorice-profile、evernight-profile 共 47/47。天空之诗从 6 到 4 层，每次治疗记录 172，不给相同 avatarId 的召唤体。生死之诗缺失倍率在消费时明确阻塞并提示字段。

P10 完整 CI 337/337，双构建和三例 damage 通过。双场景 seed 1/2 导出重放字节一致。A 自然 25 命中输出未标定、B 自然 40 与固定 20 标定，B strict 194/0/1。Inspector 和阿哈专项 15/15。

## P11 独立审查与终验
只读审查覆盖 2281d4b 至 P10。复核 M1 联合矛盾退出码、M2 收束统计及 M3 跨波。三项新发现均有对应测试。保留数值字典 label，深复制技能点索引，故事去重使用请求的执行者、类别和技能。第一次调整过滤后数字 ID 技能名误入指纹，复核候选时发现，修正并加测，v30 原指纹 ddc27eee35928c1d 恢复。

终验执行 pnpm install --frozen-lockfile、pnpm typecheck、pnpm lint、pnpm test（28 文件 340 项）、pnpm build（build:headless 与 build:ui）、pnpm damage examples/{basic-damage,additional-damage,bleed}.json 三次和 node --experimental-transform-types scripts/extract-wave-one.mjs --scenario archer / remembrance --check 两次，均通过。node scripts/audit/runtime.mjs、build.mjs、teams.mjs 核对隔离、清波、换装、七人单独战斗和重命名。生产预览初次沙箱连接超时，改为仅本机限时预览，浏览器成功从待推进到正阳狮鹫 #104，再选择进战后 #101，AV 0、6 战技点、revision 40。浏览器检查使用 P10 构建，终验含修正后的 Inspector 集成测试。

node scripts/verify-scenario.mjs archer-moc --steer-enemies --branches 40 退出 1，完成 1 待查 2，90 直接、26 仅单项，1 差异。remembrance-moc --steer-enemies --branches 256 退出 0，完成 13 待查 3，1 共同候选，31 直接、163 联合、1 证据不足。remembrance-moc --steer-enemies --replay .video-evidence/remembrance-v30-candidate.json --strict 退出 2，194 直接、1 证据不足。候选 SHA256 ce5f88cfcc64864d991be73bcc7fa5fca75692f182dfeb2834d92f311a8c210f。

终验补充。node examples/wave-one.mjs --scenario <archer-moc|remembrance-moc> --seed <1|2> --auto --out dist/m5-场景-种子.json，随后同场景 --auto --load 对应文件 --out 另一文件。四对 Get-FileHash SHA256 均相等。git diff --check 2281d4b..70349bd 无输出。
