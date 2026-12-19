# Phase 1 · 离线角色装配

本阶段针对游戏 4.7.0。常规构建只读已提交的静态表。角色库导入、查看养成、角色实例化和战斗组装分别提供入口。正式装配需要所有生效项都通过校验。

## 本地验证

在模拟器根目录运行。命令只输出文件序号、条目状态和诊断代码，不打印任何账号字段。路径可替换为多个本地文件。

```powershell
pnpm build:headless
node scripts/inspect-player.mjs (Get-ChildItem ../Enka-API-Mock-Config/*.json | Sort-Object Name).FullName
```

应用端使用 Headless 导出。以下函数从已解码的 JSON 中提取实际可单独装配的角色，原库保留每个配置及其诊断。

```js
import { importLocal, resolveCharacter, instantiateCharacter, supportStatus } from './dist/headless/index.js';

export function inspect(raw) {
  const library = importLocal(raw);
  if (!library.ok) return library;
  const { entries, worldLevel } = library.value;
  return entries.map(entry => {
    if (!entry.ok) return entry;
    const build = entry.value;
    const resolved = resolveCharacter(build, worldLevel);
    if (!resolved.ok) return resolved;
    const instance = instantiateCharacter(build, 1, worldLevel);
    return { build, levels: resolved.value.levels, instance, status: supportStatus(instance.diagnostics) };
  });
}
```

- `importLocal` 投影 `detailInfo.avatarDetailList`。局部键由数组位置和战斗字段指纹生成，允许同一角色的多个配置。不要用 avatarId 在原响应中重新关联装备。
- `resolveCharacter` 按版本、形态、晋阶、原始点位与装备重算。成功返回的 `value` 可供检查。即使技能与静态属性可查，未实现的生效行为仍会产生诊断。禁止把派生输出当作下次输入。
- `instantiateCharacter(build, slot, worldLevel)` 生成独立成员。按槽位 1–4 组队时调用 `composePlayerScenario([{slot, build}], scene)`，再将成功返回的定义交给 `new BattleRuntime(result.value)`。组合前检查角色、配置键和位置唯一性。角色键用于配置诊断，运行时实体沿用 Profile 的战斗 ID，开场行动引用该 ID。场景仍由可信调用方提供。
- `scene` 复用 `composeScenario` 的环境、敌方、波次与开场输入，队伍单传。欢愉参演者来自队伍，自动绑定中立阿哈。环境可传 `elationBaseSpeed`，默认 80。禁止重复注册阿哈。需要合并场地技能的历史欢愉场景保留原有组合方式。
- `supportStatus` 从高到低汇总 invalid、unsupported、partial、full。正式装配阻止前三类结果。战斗期间若碰到未知异叠影覆盖，快照为 blocked，并附 `supportDiagnostic`。不要把该路径当作通关。

## 支持边界

[角色清单](audits/character-support.tsv) 列出 18 个定义及各自星魂上限。[行迹门控](audits/profile-gates.md) 记录逐角色依据。已验证 Lv1/P0 和 Lv76/P6 两组 E0 裸装首窗，以及 20 份旧配置按原始字段重算。首窗覆盖不能证明所有队伍、附属单位继承及技能时序均已实机复现。

- 8006 按技能 ID 只增级一次，151129 从权威表读取。强化花火、强化流萤只开放已注册形态，额外星魂独立于普通星魂。未超出定义的养成变化也必须满足点位前置和晋阶条件。
- 遐蝶所在队伍最高等级不足 80 且缺少均衡等级时，无法确定新蕊上限。昔涟与刻律德菈同队的专属诗歌 1141523 仍未实现，禁止用普通赠礼代替。
- 静态表收录 172 个光锥、790 个遗器 TID、98 个套装档位。18 个光锥行为、20 个动态套装档位已注册，另有 30 个纯静态档位。其余有效动态行为需补齐。错命途保留白值，未激活套装档位不计缺口。55001、55002 对应 101，特殊模式资格未验证。
- [装备清单](audits/equipment-support.tsv) 保留 Phase 0 的 73 行证据坐标，并单列当前注册状态。Q2 唯一待实测。21056 的开场必然冲突提前诊断，其他条件性组合在实际命中同一互斥组时处理。23049 参见锁定源 Config/ConfigAbility/Equip/Equip36.json:274–309、310–515。23042 与 21015 参见 [B 审计](audits/B-progression-equipment.md)。
- 历史五包与六预设继续走 `presetRegistryV1`。旧别名 `profileRegistry` 仅用于兼容。新入口不依赖历史 donor 来获取参数。Action 顺序版本增加 stable-av-1，旧 Replay 仍需匹配原版本。

## 更新静态数据

仅生成器维护者需要 Node 24、[基线](baseline.md) 所列本地上游仓库和已生成的 DB 数据。生成器从 scenario.lock.json 取得版本、DB 产物摘要和依赖锁，读取 Git 提交内容，无需切换兄弟仓库工作树。

```powershell
pnpm generate:player
pnpm generate:player --check
```

`player-manifest.json` 记录源表路径和摘要、版本、字段映射版本、产品数据及合成差分向量摘要。技能映射依据 SkillTriggerKey、SkillList、LevelUpSkillID、SkillAddLevelList 和 SkillAha，混淆的额外星魂字段在生成器中按版本显式读取。150110 缺少等级绑定，保留原始序列，不推定等级。遗器使用 RelicConfig 的 SetID、Type、词条组与等级上限。合成贡献向量由锁定 DB 代码计算。重新生成时不得指定个人快照。版本、依赖、表关系或摘要有差异时停止核对。
