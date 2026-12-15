import { battleScenarios, createScenarioDefinition, openingPreset, scenarioTeam } from '../battle/scene.js';
import { validateOpening, type BattleInitiation, type OpeningConfiguration, type OpeningMember } from '../battle/opening.js';
import type { Mode } from '../battle/types.js';
import { BattleController } from './controller.svelte.js';
import { t } from './messages.js';

export class OpeningController {
  scenario = $state<string>(battleScenarios[0].id);
  draft = $state.raw<OpeningConfiguration>(openingPreset(this.scenario));
  mode = $state<Mode>('seeded');
  seed = $state<number | undefined>(1);
  enemySteering = false;
  session = $state.raw<BattleController>();
  error = $state('');
  team = $derived(scenarioTeam(this.scenario));
  ordered = $derived([...this.draft.techniques.map(use => this.team.find(m => m.actor === use.actor)!),
    ...this.team.filter(m => !this.draft.techniques.some(use => use.actor === m.actor))]);
  invalid = $derived.by(() => {
    if (this.seed === undefined || !Number.isSafeInteger(this.seed) || this.seed < 0 || this.seed > 4294967295)
      return t('invalidSeed');
    try { validateOpening(this.team, this.draft); return ''; }
    catch (e) { return String(e); }
  });

  select(id: string, preset: 'none' | 'recorded' = 'recorded') {
    this.draft = openingPreset(id, preset);
    if (this.scenario !== id) this.enemySteering = false;
    this.scenario = id;
    this.error = '';
  }

  initiate(initiation: BattleInitiation) {
    const techniques = this.draft.techniques.filter(use => {
      const rules = this.team.find(m => m.actor === use.actor)?.rules;
      return !rules?.initiates && (!rules?.requiresAttack ||
        (initiation.kind === 'attack' && initiation.actor === use.actor));
    });
    if (initiation.kind === 'technique') techniques.push({ actor: initiation.actor });
    this.draft = { techniques, initiation };
  }

  toggle({ actor, rules, targets }: OpeningMember, enabled: boolean) {
    if (!rules) return;
    if (rules.initiates) {
      this.initiate(enabled ? { kind: 'technique', actor } : { kind: 'entry' });
      return;
    }
    if (enabled && rules.requiresAttack) this.initiate({ kind: 'attack', actor });
    const { initiation } = this.draft;
    const techniques = this.draft.techniques.filter(use => use.actor !== actor);
    if (enabled) {
      const index = techniques.length - Number(initiation.kind === 'technique');
      techniques.splice(index, 0, targets[0] ? { actor, target: targets[0] } : { actor });
    }
    this.draft = { techniques, initiation };
  }

  target(actor: string, target: string) {
    this.draft = { ...this.draft, techniques: this.draft.techniques.map(use => use.actor === actor ? { actor, target } : use) };
  }

  move(index: number, delta: number) {
    const techniques = [...this.draft.techniques];
    const end = techniques.length - Number(this.draft.initiation.kind === 'technique');
    if (index < 0 || index >= end || index + delta < 0 || index + delta >= end) return;
    techniques.splice(index + delta, 0, ...techniques.splice(index, 1));
    this.draft = { ...this.draft, techniques };
  }

  start() {
    if (this.session || this.invalid || this.seed === undefined) return;
    try {
      const definition = createScenarioDefinition(this.scenario, { opening: this.draft, enemySteering: this.enemySteering });
      this.session = new BattleController(definition, { mode: this.mode, seed: this.seed });
      this.error = '';
    } catch (e) { this.error = String(e); }
  }

  configure() {
    const model = this.session!;
    this.scenario = model.scenario;
    this.draft = structuredClone(model.definition.configuration!);
    this.enemySteering = model.definition.enemySteering ?? false;
    this.mode = model.mode;
    this.seed = model.seed;
    this.session = undefined;
  }
}
