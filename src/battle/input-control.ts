import type { EntityDefinition, InputWindow } from './types.js';

export type InputControl = 'player' | 'automatic' | 'enemy' | 'observation' | 'unknown';

/** The same target window can be produced by a player skill, an enemy, or a field effect. */
export function windowControl(window: InputWindow, actor?: Pick<EntityDefinition, 'team' | 'battleEvent'>): InputControl {
  if (window.origin === 'observation' || window.kind === 'decision') return 'observation';
  if (window.kind === 'postAction') return 'automatic';
  if (window.origin === 'stageChoice') return 'player';
  if (window.kind === 'enemy' || actor?.team === 'enemy') return 'enemy';
  if (actor?.battleEvent || actor?.team === 'neutral') return 'automatic';
  return actor?.team === 'ally' ? 'player' : 'unknown';
}
