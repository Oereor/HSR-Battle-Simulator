import { PlaybackProjection, type PlaybackNode } from '../../src/battle/playback.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { createScenarioDefinition } from '../../src/battle/scene.js';

export function reachBlackEchoPhase(sessionId: number) {
  const runtime = new BattleRuntime(createScenarioDefinition('remembrance-black-echo-moc'), { seed: 1 });
  const projection = new PlaybackProjection(sessionId);
  let largestBatch = 0;
  let phase: PlaybackNode | undefined;
  for (let index = 0; index < 300; index++) {
    const snapshot = runtime.advance();
    const added = projection.collect(runtime);
    largestBatch = Math.max(largestBatch, added.filter(node => ['action', 'phase'].includes(node.checkpoint.boundary)).length);
    phase = added.find(node => node.checkpoint.boundary === 'phase');
    if (phase || !snapshot.window) break;
    const input = snapshot.window;
    const ultimate = runtime.ultimateOptions()[0];
    if (ultimate) runtime.queueUltimate(ultimate.actor, ultimate.skill, input.id);
    else {
      const order = ['continue', 'enhancedBasic', 'skill', 'basic', 'claymore', 'eater', 'nikadory'];
      runtime.submit(input.id, order.find(id => input.options.some(option => option.id === id)) ?? input.options[0]!.id);
    }
  }
  return { runtime, projection, largestBatch, phase };
}
