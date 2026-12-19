import { assembleBattle, type BattleConfiguration, type BattleSession } from '../assemble.js';
import type { Result } from '../build-contract.js';
import { stageCatalog } from '../stage-catalog.js';
import { acceptancePresetInput } from './legacy-scene.js';

export function acceptancePreset(id: string) {
  const preset = acceptancePresetInput(id);
  const stage = stageCatalog.keys().find(key => key.stageId === preset.configuration.stage);
  if (!stage) throw new Error('验收预设的关卡缺失 ' + preset.configuration.stage);
  return { ...preset, configuration: { ...preset.configuration, stage } };
}

export function assembleAcceptancePreset(id: string, options?: Pick<BattleConfiguration, 'seed' | 'actionBudget' | 'tickBudget'>):
Result<BattleSession> {
  const { configuration, researchStop } = acceptancePreset(id);
  return assembleBattle({ ...configuration, ...options }, researchStop);
}
