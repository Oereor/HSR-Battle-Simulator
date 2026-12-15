# 能力矩阵

|能力|已有入口|工作|
|---|---|---|
|开战、回放|Opening Configuration、observed|复用并注册秘技|
|战技、额外回合与追击|Skill.gameplayType、Attack.category、InsertKind|核对独立伤害分类、计时、资格复检|
|特殊资源|Skill.legal/pay、Inspection|隔离能量、处理溢出、记录来源|
|事件|AttackFrame、Modifier|核对施加成功、刷新、叠层及攻击因果|
|普通召唤和关联实体|时间轴、代次、死亡提交|分离占位、选中、自然行动、关联生命|
|花火及装备|强化花火、21018|重读实际养成，其他光锥与套装独立实现|
|关卡|1037、5612、事件 30150|节点二 30127122，4013010 + 5023020 → 4014020|
|验证|verify-scenario、Replay|持久化全局前沿、合法性和确定性校验|
