import { mount } from 'svelte';
import Simulator from './Simulator.svelte';
import type { BattleDefinition } from '../battle/types.js';
import { BattleController, type BattleInspectorScenarios } from './controller.svelte.js';
import Battle from './Battle.svelte';
import './battle.css';

export type { BattleInspectorScenarios };

export function mountBattleInspector(host: HTMLElement, source?: BattleDefinition | BattleInspectorScenarios): void {
  host.replaceChildren();
  if (!source) {
    mount(Simulator, { target: host });
    return;
  }
  mount(Battle, { target: host, props: { model: new BattleController(source) } });
}
