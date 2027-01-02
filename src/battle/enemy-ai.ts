import type { BattleView, Skill } from './types.js';

/** Pure query. Keep every tie in the original skill order for steering and Replay. */
export function enemyCandidates(legal: readonly Skill[], view: BattleView, actor: string): Skill[] {
  const selected: Skill[] = [];
  let best = -Infinity;
  for (const skill of legal) {
    const test = skill.ai?.when ?? skill.enemyAi;
    if (test && !test(view, actor)) continue;
    const priority = skill.ai?.priority ?? 0;
    if (priority < best) continue;
    if (priority > best) selected.length = 0;
    selected.push(skill);
    best = priority;
  }
  return selected;
}
