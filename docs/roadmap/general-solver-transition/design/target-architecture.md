# 从玩家输入到可复验路径

[证据索引](../audits/findings.tsv) · [接口草案](interfaces.md) · [实施顺序](../PLANS.md)

```mermaid
flowchart TD
    Local[本地 Enka] --> Build[标准化配置]
    Tables[锁定数据切片] --> Resolve[养成与装备解析]
    Build --> Resolve
    Resolve --> Party[角色及附属单位工厂]
    Tables --> Stage[关卡与敌方解析]
    Stage --> Enemies[Occurrence 和环境工厂]
    Party --> Compose[统一组装]
    Enemies --> Compose
    Setup[站位、开场、规则与种子] --> Compose
    Compose --> Def[BattleDefinition]
    Def --> Runtime[BattleRuntime]
    Runtime --> Legal[带控制权的合法动作]
    Legal --> Driver[手动、CLI 或求解策略]
    Driver --> Runtime
    Runtime --> Record[输入、随机证据与终态]
    Record --> Replay[Replay 校验器]
    Replay --> Compose
    Runtime --> View[行动摘要与检查点]
    View --> UI[Timeline、战场与 Inspector]
```

## 组装顺序和数据所有权

1. 工具从锁定表提供只读数据，玩家文件只产生本地配置。导入器不执行战斗，解析器不选队。玩家库可含同角色多个方案。见[养成管线](progression-pipeline.md)。
2. 队伍引用按槽排序，配置键关联秘技和目标。CharacterDefinition 由角色与形态定位，owner 与附属单位关联按实体身份。规则允许同一工厂在不同会话复用，数据快照和可变账本逐场创建。
3. 敌方按版本化关卡键解出稳定 occurrence。工厂可相同，绑定不同参数时给不同 Profile 键，重复生成另分配代次。阶段恢复保持同一实体。HP 池和行动顺序用显式关系键，召唤模板不充当已入场实体。见[关卡设计](enemy-stage-composition.md)。
4. 组装器结合队伍能力和环境。例见 scene.ts:193–210 与 profiles/moc-turbulence.ts:25–36，两处都可涉及 aha。先归并为一个拥有者，分别挂参演与环境行为。交互规则未知则报告组合缺口，禁止重复注册或丢弃一方。保留 composeBuild、composeScenario 的复制、属性合成、启动优先级和合法性检查。
5. [统一配置](battle-configuration-replay.md) 只含可序列化输入。组装产物携带工厂闭包，不进入存档。规则版本标识代码行为，锁定清单标识表数据，输入指纹标识实际选择。成功创建新实例才切换会话。
6. BattleRuntime 仍独占调度、支付、事件、随机流和检查点。目标评估消费相同的已提交状态和关卡进度，在规定边界判断超时、失败与胜利。禁止由界面或搜索分数代替目标。玩家输入、自动驱动和只读投影分别见[求解](solver-runtime.md)与[播放](ui-playback.md)。

## 迁移约束

先保留六个旧入口和原规则身份，逐个增加从预设到新配置的单向适配。仅当原语义可完整表示时才在新规则下开放对应产品选项。研究截断、敌方操控和旧观测留在独立入口。旧定义继续使用旧重建方式，不让它们成为新解析器的后备数据。每阶段检查 [分层验收](acceptance-strategy.md)，不引入第二个模拟引擎、通用插件框架或提前实现状态快照恢复。
