import { formatBattleNumber as format, formatBattlePercent as percent } from '../battle/presentation.js';
import type { InspectionEffect } from '../battle/inspection.js';
import type { ActionKind, BattleCheckpoint, BattleSnapshot, Element as DamageElement } from '../battle/types.js';

export const states: Record<BattleSnapshot['status'], string> = {
  running: '可推进', waiting: '等待输入', waveCleared: '当前波已清除', defeat: '我方战败', blocked: '结算中止',
  victory: '战斗胜利', scenarioCompleted: '已到达场景验收终点',
};
export const statNames: Readonly<Record<string, string>> = {
  hp: '生命上限', atk: '攻击力', def: '防御力', spd: '速度',
  crit_rate: '暴击率', crit_dmg: '暴击伤害', break_dmg: '击破特攻', break_efficiency: '弱点击破效率',
  break_boost: '击破增伤', super_break_boost: '超击破增伤', elation_dmg: '欢愉度', merrymake: '增笑',
  effect_hit: '效果命中', effect_res: '效果抵抗', sp_rate: '能量恢复效率',
  heal_rate: '治疗量加成', heal_taken: '受治疗量', all_dmg: '全属性增伤',
  physical_dmg: '物理增伤', fire_dmg: '火增伤', ice_dmg: '冰增伤', thunder_dmg: '雷增伤',
  wind_dmg: '风增伤', quantum_dmg: '量子增伤', imaginary_dmg: '虚数增伤',
};
export const executionPhases: Readonly<Record<string, string>> = {
  naturalSkill: '等待选技', insertSkill: '等待选技', ordinaryTarget: '等待目标', chainTarget: '等待续选',
  ultimateTarget: '等待目标', observation: '等待观测', postAction: '等待继续', completed: '已完成',
  attack: '攻击结算中', executing: '结算中',
};
export const actionNames: Record<ActionKind, string> = {
  natural: '常规回合', ultimate: '终结技', extra: '额外回合', extraAction: '同回合后续',
  followUp: '追击', recast: '再现', ability: '被动触发', system: '系统',
};
export const avFormat = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const formatAV = (value: number) => avFormat.format(value);
export const flatStats = new Set(['hp', 'atk', 'def', 'spd']);
export const elementalStats = new Set(['physical_dmg', 'fire_dmg', 'ice_dmg', 'thunder_dmg', 'wind_dmg', 'quantum_dmg', 'imaginary_dmg']);
export const elementNames: Record<DamageElement, string> = {
  physical: '物理', fire: '火', ice: '冰', thunder: '雷', wind: '风', quantum: '量子', imaginary: '虚数',
};
export const effectNames: Record<InspectionEffect['kind'], string> = { buff: '增益效果', debuff: '负面效果', other: '其他效果' };
export const checkpointNames: Record<BattleCheckpoint['boundary'], string> = {
  opening: '进战后', turnEnd: '自然回合结束', cycle: '轮次变化', action: '行动完成', terminal: '战斗结算',
  input: '输入窗口', wave: '波次变化', phase: '敌方阶段变化',
};

export function formatStat(stat: string, value: number | undefined): string {
  if (value === undefined) return '—';
  return flatStats.has(stat) ? format(value) : percent(value);
}

export function waveLabel({ wave, phase }: BattleSnapshot): string {
  return `第 ${wave ?? 1} 波${phase === undefined ? '' : ` · 第 ${phase} 阶段`}`;
}

const zhCN = {
  openingTitle: '开战配置', configure: '返回配置', startBattle: '开始战斗', preset: '录像配置', noTechniques: '无秘技',
  techniques: '秘技顺序', initiation: '开战方式', direct: '直接进战', fieldAttack: '{name} · 场景攻击',
  contact: '{name} · 秘技攻击', lockedLast: '攻击开战 · 固定末位', unavailable: '暂未支持', enable: '启用{name}',
  up: '上移{name}', down: '下移{name}', techniqueTarget: '秘技目标', orderHelp: '按使用顺序排列，进战效果依技能规则结算。',
  entryHelp: '直接进战不计算普攻伤害与削韧。', runSettings: '战斗设置', readyCount: '已启用 {count} 项',
  attackHelp: '仅结算已有的场景入场效果。', techniqueHelp: '攻击型秘技自动排在最后，仅攻击一次。',
  battle: '战斗模拟器', damageTool: '单次伤害验证', settings: '战斗设置', tools: '工具', scene: '场景', cycle: '第 {cycle} 轮',
  seed: '种子', mode: '决策模式', seeded: '固定种子', observed: '游戏观察', restart: '重新开战', automatic: '提交后推进到下一输入',
  next: '下一个检查点', step: '单步', advance: '推进到输入', points: '战技点', waiting: '等待请求', queued: '排入', insert: '插入',
  history: '行动历史', trace: '结算轨迹', damage: '伤害分析', observations: '实机观测', replay: '回放交换', research: '研究工具',
  backLive: '返回实时', historical: '历史检查点', live: '实时操作', liveState: '实时状态', unfinished: '行动未完成，显示实时状态',
  inspect: '查看{name}的详情', selector: '检查目标', details: '单位详情', close: '关闭', target: '选择目标', aim: '选取{name}',
  team: '我方队伍', enemies: '敌方战场', summon: '忆灵', owner: '忆师', summoner: '召唤者', hpOwner: '共享生命来源', noNaturalTurn: '无自然回合', dead: '已战败', gone: '已离场', temporarilyAbsent: '暂时离场', actionAssociation: '关联角色', empty: '当前没有在场敌人',
  hp: '生命值', health: 'HP', recoveryThreshold: '复活阈值', recoveryClosed: '已无法复活', toughness: '韧性', virtual: '虚拟韧性', locked: '韧性锁定', broken: '弱点击破', intact: '韧性未击破',
  weakness: '弱点', implant: '植入弱点', sharedEnergy: '普通能量归属{name}', phase: '第 {phase} 阶段', awaitingPhase: '等待阶段恢复', burning: '完全燃烧',
  timeline: '行动序列', active: '当前行动', suspend: '已挂起', pending: '待执行', timer: '轮次倒计时',
  go: '选择本次行动', decisions: '选择观测结果', enemy: '敌方行动', ai: '推荐行为', manual: '手动干预', ready: '终结技可用',
  ultimate: '终结技', start: '准备开战', resume: '继续推进', skill: '战技', basic: '普攻', exact: '精确值', resource: '场地资源',
  attributes: '完整属性', effects: '持续效果', turns: '剩余 {turns} 回合', stacks: '{stacks} 层', none: '暂无可见效果。',
  permanent: '不可解除', source: '来源', holder: '持有者', recipients: '受益或作用目标', parent: '父状态', clock: '计时者',
  begin: '回合开始', end: '回合结束', remaining: '余量 {turns}', internal: '内部持续效果', diagnostics: '单位诊断',
  primaryStats: '基础属性', advancedStats: '进阶属性', elements: '各属性增伤', resistance: '各属性基础抗性',
  white: '白值', blue: '蓝字', convertible: '可转化', converted: '转化所得', effective: '有效值', override: '锁定',
  sources: '属性贡献来源', actual: '实际贡献', explain: '贡献取值明细', noSources: '无额外贡献',
  invalidSeed: '请输入 0 至 4294967295 之间的整数种子', setup: '设置在重新开战后生效', unknown: '未知',
  slot: '位置 {slot}', option: '选项', status: '战斗状态', av: '累计 AV', action: '本次行动', count: '{count} 个效果',
  more: '另有 {count} 个效果', enemyTurn: '选择敌方行动', level: '等级', historyHint: '历史只读，返回实时后可继续操作',
} as const;

type MessageKey = keyof typeof zhCN;
type ParametersOf<T extends string> = T extends `${string}{${infer P}}${infer Rest}` ? P | ParametersOf<Rest> : never;
type Values = Record<string, string | number>;

export function t<K extends MessageKey>(key: K, ...args: ParametersOf<typeof zhCN[K]> extends never
  ? [] : [Record<ParametersOf<typeof zhCN[K]>, string | number>]): string {
  if (!Object.hasOwn(zhCN, key)) return String(key);
  const values: Values = args[0] ?? {};
  return zhCN[key].replace(/\{(\w+)\}/g, (token, name: string) =>
    Object.hasOwn(values, name) ? String(values[name]) : token);
}
