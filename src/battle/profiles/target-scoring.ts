import { formationTargets, type FormationDirection } from '../formation.js';
import type { BattleView } from '../types.js';

export interface TargetScore {
  readonly priority: number;
  readonly score: number;
}

export function highestScoringEnemy(view: BattleView, tieDirection: FormationDirection,
  evaluate: (target: string) => TargetScore): string | undefined {
  return formationTargets(view.entities, 'enemy', tieDirection)
    .filter(({ definition }) => !definition.battleEvent)
    .map(({ definition }) => ({ id: definition.id, ...evaluate(definition.id) }))
    .sort((a, b) => b.priority - a.priority || b.score - a.score)[0]?.id;
}
