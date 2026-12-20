import { assemble, type BattleSession } from '../../src/battle/assemble.js';
import { acceptancePreset } from '../../src/battle/acceptance/presets.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { createScenarioDefinition } from '../../src/battle/scene.js';
import functional from './functional-inputs.json' with { type: 'json' };

/** Replay the maintained route against the generic session using legal choice order. */
export function completeAcceptanceSession(scenario: 'break-moc' | 'acheron-moc'): BattleSession {
  const result = assemble(acceptancePreset(scenario).configuration);
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  const session = result.value;
  const reference = new BattleRuntime(createScenarioDefinition(scenario));
  for (const input of functional[scenario]) {
    if (Array.isArray(input) && input[2] === 'immediate') {
      reference.queueUltimate(input[0]!, input[1]!);
      session.runtime.queueUltimate(input[0]!, input[1]!);
      continue;
    }
    const a = reference.advance().window;
    const b = session.runtime.advance().window;
    if (!a || !b || a.kind !== b.kind || a.options.length !== b.options.length)
      throw new Error('Generic acceptance route reached a different decision window');
    if (Array.isArray(input)) {
      reference.queueUltimate(input[0]!, input[1]!, a.id);
      session.runtime.queueUltimate(input[0]!, input[1]!, b.id);
    } else {
      const option = b.options[a.options.findIndex(choice => choice.id === input)];
      if (!option) throw new Error('Missing legal acceptance choice: ' + input);
      reference.submit(a.id, input);
      session.runtime.submit(b.id, option.id);
    }
  }
  session.runtime.advance();
  return session;
}
