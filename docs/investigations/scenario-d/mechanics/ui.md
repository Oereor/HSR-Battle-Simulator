# Scenario D 网页验收

## 验收边界

Chromium 通过场景选择进入 acheron-moc，检查秘技顺序、特殊资源、浮元召唤者、结界倒计时及状态。浏览器按 Headless 功能回放逐次点击技能、目标、终结技，覆盖两波并取得胜利。导出的 Replay 与 CLI 输入逐项相等。最终验收回放有 207 项输入，覆盖两波。此项不证明录像随机路径成立。

| 截图 | 检查项 |
|---|---|
| [开战配置](../screenshots/config-acheron.webp) | 灵砂、花火、黄泉依次使用秘技 |
| [第一波](../screenshots/acheron-first-wave.webp) | 残梦、四相断我、集真赤、溢出能量和浮元行动次数 |
| [千冶·刃详情](../screenshots/acheron-domain.webp) | 无量忿怒、万淬心和倒计时 |
| [第二波](../screenshots/acheron-second-wave.webp) | 天谴之矛关联实体与阶段 |

Inspector 使用当前快照中的召唤者、生命归属、自然行动资格和状态来源。同名实体以当前阵列序号区分，诊断数据保留实例 ID。研究面板分列调度、施放、攻击和伤害分类。队列和选敌沿用 formationOccupants 的位置顺序，我方画面左右方向与录像不同，不改变游戏内站位和相邻关系。

## 离线资源与重新生成

- StarRailRes 4.7.0 版本 `03907e798b46f9eb109a1f882055cdf49ce3d374`。nanoka.cc 资源来自 HSR-Database 本地数据，schema 5、4.7，指纹 `2c9d68e8c77d3f6b815faf4a6d1b9d17a76e45af6dbeae59038881cf3c482b40`。沿用原有署名及资源生成入口。
- CHS 本地化绑定 131 条。核对数据文件哈希前归一化 CRLF。原生 Inlevel 状态图标无精确匹配，沿用属性、类型图标回退，不发起远程请求。资产检查覆盖 14 人、16 敌人、134 技能标识、9 光锥、7 属性、9 命途、27 属性图标。
- 在模拟器仓库内运行下列 PowerShell 命令。浏览器产物为 PNG，文档图片由 Pillow 以 WebP quality=90 转码。

```powershell
pnpm ui:text
pnpm ui:assets
pnpm check:assets
pnpm build
$env:UI_SCREENSHOTS = '.video-evidence/acheron-ui'
pnpm exec playwright test -g acheron-moc
```

初次浏览器测试通过，Vite 给出包体超过 500 kB 的提示。后续补充同名效果来源序号及畏怖映射。专项复查 `pnpm exec vitest run tests/mortenax-blade.test.ts tests/unit/ui-catalog.test.ts tests/unit/ui-art.test.ts tests/integration/ui.test.ts` 共 30 项通过，`pnpm check:assets` 通过。
