export const metrics = {
  hp: '选中单位 HP', energy: '选中单位能量', toughness: '选中单位韧性',
  points: '队伍战技点', av: '累计 AV', cut: '选中伤害的理论值',
};
export const eventNames: Readonly<Record<string, string>> = {
  attack: '攻击', damage: '伤害', event: '事件', request: '插入请求', commit: '状态变更',
  window: '输入窗口', windowSuspended: '挂起输入', choice: '选择', blocked: '阻塞', diagnostic: '阻塞',
  turnStarted: '回合开始', turnEnded: '回合结束', decision: '随机决策', ultimateIntent: '终结技意图',
  actionPlanned: '计划行动', actionSuspended: '挂起行动', actionResumed: '恢复行动', checkpoint: '检查点',
  requestStarted: '请求开始', requestCompleted: '请求完成', requestCancelled: '请求取消', requestTargeting: '请求选目标',
  requestPreparing: '请求准备', cycle: '轮次', continue: '继续',
};
export const stages: Readonly<Record<string, string>> = {
  waiting: '等待', queued: '排队', preparing: '准备', targeting: '选择目标', executing: '执行中',
};
export const skillCategories = {
  elation: '欢愉技', basic: '普攻', skill: '战技', ultimate: '终结技', followUp: '追加攻击', technique: '秘技', extra: '额外行动',
};
export const messages = {
  cast: '施放技能', attackType: '攻击类别', damageType: '伤害类别',
  history: '行动历史', system: '系统', actor: '行动单位', all: '全部', randomOnly: '仅看含随机节点',
  checkpoint: '历史检查点', followAction: '跟随所选行动', latest: '定位最新行动', live: '实时状态', action: '行动',
  step: (n: number) => `第 ${n} 步`, cycle: (n: number) => `第 ${n} 轮`, points: '战技点', revision: '版本',
  unfinished: '行动尚未完成 · 状态面板显示实时读数', context: '行动身份与因果', resumed: '暂停与恢复位置',
  changes: '本步资源与行动量变更', noAction: '此筛选下暂无行动。', av: '行动值', delta: '间隔', type: '类型',
  performer: '执行者', random: (n: number) => `随机 ×${n}`, damage: '伤害', stepTotals: '本步伤害与目标',
  target: '目标', total: '总伤害', decisions: '玩家选择与随机结果', node: '节点', result: '结果',
  candidates: '概率与候选', queued: '入队', inspectAttacks: '查看伤害明细', scheduler: '调度详情',
  requests: '待执行请求', request: '请求', stage: '阶段与等待条件', runnable: '可执行', unit: '单位',
  remaining: '剩余 AV', speed: '有效速度', eligible: '拉推资格', available: '可用', locked: '锁定',
  first: '已知先手', second: '后手', order: '原始行动序列与挂起位置',
  frames: '执行栈', liveFrames: '实时执行栈', attack: '攻击', followAttack: '跟随最新攻击', running: '（结算中）',
  noDamage: '尚无伤害记录。', hitNode: '结算节点', hitTarget: '命中目标', hit: (n: number) => `第 ${n} 段`,
  superBreak: '超击破', elation: '欢愉伤害', trueDamage: '真实伤害', dot: '持续伤害', additional: '附加伤害',
  delayedBreak: '延迟击破', directBreak: '普通击破', origin: '来源命中', status: '状态', toughness: '削韧',
  filter: '轨迹筛选', allEvents: '全部节点', event: '检查点', latestEvent: '最新节点', noEvent: '此筛选下暂无节点。',
  cause: '因果', raw: '完整节点（原始精度）', theory: '理论伤害', hpChange: 'HP 变化', toughnessChange: '韧性变化',
  factors: '伤害乘区', reads: '属性读取与贡献', conversions: '转化账本（原始单位）', baseToughness: '基础削韧',
  potential: '潜在削韧', applied: '实际削韧', details: '削韧明细（原始单位）', base: '基础伤害',
  original: '原伤害', critical: '暴击', boost: '增伤', weaken: '虚弱', defense: '防御', resistance: '抗性',
  vulnerability: '易伤', mitigation: '免伤', breakEffect: '击破特攻', breakBoost: '击破增伤',
  superBoost: '超击破增伤', elationBoost: '欢愉度', merrymake: '增笑', punchline: '笑点',
  recordAt: '记录到历史检查点', recordLive: '记录到实时版本', pending: '行动完成后可登记该历史状态',
  metric: '对比项目', reading: '游戏读数', tolerance: '显示容差', record: '登记读数', observation: '观察项',
  game: '游戏', simulated: '模拟', difference: '差值', firstDiff: '首次记录差异', match: '已记录观察在输入的显示容差内一致。',
  battle: '战斗', missingCheckpoint: '此行动尚未生成历史检查点', invalidReading: '请选择可核对的单位或伤害节点，并填写非负游戏读数',
  invalidTolerance: '显示容差必须是非负数', missingAnchor: '对应检查点或轨迹节点不可用', damageNode: '伤害节点',
  json: '回放 JSON', generate: '生成回放', load: '读取回放', generated: '已生成回放与独立观察记录',
  download: '下载 Replay', downloaded: '已导出可重新导入的回放文件',
  restored: '已还原回放检查点', invalidJson: '请选择一个回放 JSON 对象', missing: '回放或观察记录缺失',
  invalidObservation: '游戏观察记录有无效字段', exchangeHint: '可直接粘贴回放，或导入附带观测记录的 JSON。读取成功后将替换当前战斗。',
} as const;
