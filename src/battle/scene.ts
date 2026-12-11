import { createStatSeedFromPropertyContributions } from '../stat/database-seed.js';
import waveOne from './data/wave-one.json' with { type: 'json' };
import { createAllyProfiles, createOpening } from './profiles/allies.js';
import { createEnemyProfiles, enemyDefinition } from './profiles/enemies.js';
import type { WaveOneData } from './scene-types.js';
import type { BattleDefinition, EntityDefinition, Step } from './types.js';

const data = waveOne as WaveOneData;
const playerOrder = [1015, 1306, 1412, 1409] as const;

export function createWaveOneDefinition({ hyacineTechnique = true } = {}): BattleDefinition {
  const players = playerOrder.map((avatarId, slot): EntityDefinition => {
    const player = data.players.find((record) => record.avatarId === avatarId);
    if (!player) throw new Error(`首波配装缺少 AvatarID ${avatarId}`);
    return {
      id: player.id, name: player.name, team: 'ally', profile: player.id, slot: slot + 1, level: player.level,
      energyMax: player.energyMax, initialEnergy: player.energyMax / 2,
      stats: createStatSeedFromPropertyContributions(player.id, player.properties).stats,
    };
  });
  const enemies = data.enemies.map((enemy, position) => enemyDefinition(enemy, position + 1));
  const opening: readonly Step[] = createOpening(data, hyacineTechnique);
  const version = ['wave-one-7', ...(hyacineTechnique ? [] : ['no-hyacine-technique']), data.provenance.upstreamCommit, data.provenance.snapshotSha256,
    data.provenance.mocSha256, data.provenance.playerRuntimeSha256].join(':');
  return {
    id: data.version, version, entities: [...players, ...enemies], opening,
    points: 3, pointLimit: 5, enemyCapacity: 5,
    profiles: [...createAllyProfiles(data), ...createEnemyProfiles(data)],
  };
}

export function waveOneProvenance(): Readonly<Record<string, unknown>> {
  return structuredClone(data.provenance);
}
