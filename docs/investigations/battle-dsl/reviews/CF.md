# CF 复审 · F 对 C-004、005 的核对

- 接受 C-004 的阶段区分。对照 [C-004](../evidence/C.tsv) 的 Junk 状态 OnBeforeHit 与 [F-001](../evidence/F.tsv) 的 ModifyDamageData、防御比例字段，修改请求与攻击入口可区别。活动与进阶角色是两个样本，不能拼成同一次调用。OnAfterAttack 与 OnAfterAttackEnd 没有静态先后证据。
- 接受 C-005 的中止可有副作用。补充 [A-005](../evidence/A.tsv) 的进阶萨姆 OnInsertAbort 与 C-005 的 FightFest OnInsertAbilityAbort 分属任务字段与状态事件。F-004 刃的 PrepareAbilityName 又显示两类请求有联系，不能简单归并。tests/unit/battle-scheduler.test.ts:273 检查本地取消只清理一次、不扣费，不能代替上游证明。
- 补充行动收尾边界。src/battle/runtime.ts:1620–1632 对待结算死亡者按 afterAttackWhileDying 过滤，tests/unit/battle-runtime.test.ts:151,290 与 tests/unit/battle-scheduler.test.ts:207,287 分别覆盖濒死、击中时预约、延续攻击保护及最后一敌死亡后的自然回合关闭。结论保留 Unknown，建议在同一多段攻击中分别使目标在末段前、末段时死亡，观察待插入动作、扣费和回合末状态递减次数。无须变更引擎。
