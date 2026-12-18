import { verifyFunctional } from '../functional.mjs';

// Synthetic, state-driven choices. No video decisions.
export function play(battle) {
  for (let i = 0; i < 800; i++) {
    const s = battle.advance();
    const input = s.window;
    if (!input) return s;
    const ultimate = battle.ultimateOptions()[0];
    if (ultimate) {
      battle.queueUltimate(ultimate.actor, ultimate.skill, input.id);
      continue;
    }
    const ids = input.options.map(o => o.id);
    const order = ['continue', 'enhancedBasic', 'skill', 'basic', 'acheron', 'claymore', 'eater', 'nikadory'];
    if (s.active === 'lingsha' && s.points < 3) order.unshift('basic');
    battle.submit(input.id, order.find(id => ids.includes(id)) ?? ids[0]);
  }
  throw new Error('功能回放超过 800 次输入');
}

export function verify(engine, definition, replay) {
  return verifyFunctional(play, engine, definition, replay);
}
