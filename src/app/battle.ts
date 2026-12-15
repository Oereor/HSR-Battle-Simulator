import { mount } from 'svelte';
import { createWaveOneDefinition } from '../battle/scene.js';
import type { BattleDefinition } from '../battle/types.js';
import { BattleController, type BattleInspectorScenarios } from './controller.svelte.js';
import Battle from './Battle.svelte';
import './battle.css';

export type { BattleInspectorScenarios };

export function mountBattleInspector(host: HTMLElement, source: BattleDefinition | BattleInspectorScenarios = createWaveOneDefinition()): void {
  host.replaceChildren();
  mount(Battle, { target: host, props: { model: new BattleController(source) } });
}
