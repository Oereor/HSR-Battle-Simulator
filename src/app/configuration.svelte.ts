import { assemble } from '../battle/assemble.js';
import type { BattleConfiguration } from '../battle/assemble.js';
import { acceptancePreset } from '../battle/acceptance/presets.js';
import type { SupportDiagnostic } from '../battle/build-contract.js';
import { instantiateCharacter, playerCatalog, resolveCharacter } from '../battle/profiles/player-catalog.js';
import { openingCapabilities, validateOpening } from '../battle/opening.js';
import type { BattleInitiation, OpeningMember } from '../battle/opening.js';
import { stageCatalog } from '../battle/stage-catalog.js';
import { parsePortableReplay, restorePortableReplayAsync, portableReplayLimits } from '../battle/portable-replay.js';
import type { PortableReplay } from '../battle/portable-replay.js';
import { BattleController } from './controller.svelte.js';
import { emptyLibrary, importLibrary, loadLibrary, moveParty, saveLibrary } from './library.js';
import type { ConfigurationDraft, LibraryEntry, LibraryState } from './library.js';
import { configText as m } from './phase4-messages.js';

export function describeBuild(entry: LibraryEntry, worldLevel = entry.worldLevel) {
  const resolved = resolveCharacter(entry.build, worldLevel);
  const instance = instantiateCharacter(entry.build, 1, worldLevel);
  return { entry, resolved, name: resolved.ok ? resolved.value.player.name : '未识别角色',
    diagnostics: instance.diagnostics, supported: instance.ok };
}

export class ConfigurationController {
  library = $state.raw<LibraryState>(emptyLibrary());
  ready = $state(false);
  busy = $state(false);
  error = $state('');
  storage = $state('');
  importSummary = $state.raw<{ added: number; errors: readonly string[] }>();
  step = $state<'party' | 'opening'>('party');
  session = $state.raw<BattleController>();
  configuring = $state(true);
  replayLoading = $state(false);
  replayProgress = $state(0);
  private importAbort?: AbortController;
  private importGeneration = 0;
  private saving = Promise.resolve();
  draft = $derived(this.library.draft);
  entries = $derived(this.library.entries.map(e => describeBuild(e, this.draft.worldLevel)));
  party = $derived([...this.draft.party].sort((a, b) => a.slot - b.slot).map(member => ({ ...member,
    detail: this.entries.find(e => e.entry.build.key === member.key)! })));
  stage = $derived(stageCatalog.lookup(this.draft.stage));
  team = $derived.by(() => {
    const players = this.party.flatMap(p => p.detail.resolved.ok ? [p.detail.resolved.value.player] : []);
    try { return openingCapabilities(playerCatalog.characters, players); }
    catch { return []; }
  });
  openingError = $derived.by(() => {
    try { validateOpening(this.team, this.draft.opening); return ''; }
    catch (error) { return error instanceof Error ? error.message : String(error); }
  });
  partyError = $derived(!this.party.length ? m.missing : this.party.some(p => !p.detail.supported) ? m.unsupported :
    this.party.some((p, index, all) => all.some((q, at) => at !== index && q.detail.entry.build.avatarId === p.detail.entry.build.avatarId)) ? m.unsupported :
    !this.stage.ok || this.stage.diagnostics.some(d => d.affectsResult) ? m.partialStage :
    this.stage.value.quadrantOptions?.length &&
      !this.stage.value.quadrantOptions.some(option => option.id === this.draft.quadrant) ? '请选择裁决象限' : '');

  async restore() {
    try { this.library = await loadLibrary() ?? emptyLibrary(); }
    catch (error) { this.storage = m.storageError + ' ' + String(error); }
    finally { this.ready = true; }
  }
  importReplay(file: File) {
    return this.loadReplay(async () => {
      if (file.size > portableReplayLimits.bytes) throw new Error(m.fileTooLarge);
      return parsePortableReplay(await file.text());
    });
  }
  importSolvedReplay(pack: PortableReplay) { return this.loadReplay(async () => pack); }
  private async loadReplay(read: () => Promise<PortableReplay>) {
    this.importAbort?.abort();
    const abort = new AbortController();
    this.importAbort = abort;
    const generation = ++this.importGeneration;
    this.replayLoading = true; this.replayProgress = 0; this.error = '';
    try {
      const pack = await read();
      const candidate = await restorePortableReplayAsync(pack, { signal: abort.signal, onProgress: (tick, end) => {
        if (generation === this.importGeneration) this.replayProgress = end ? tick / end : 1;
      } });
      if (abort.signal.aborted || generation !== this.importGeneration) return;
      const controller = BattleController.fromSession(candidate);
      controller.readOnly = true;
      if (controller.nodes.length) controller.observe(0);
      this.session?.dispose();
      this.session = controller; this.configuring = false;
    } catch (error) { if (!abort.signal.aborted && generation === this.importGeneration) this.error = String(error); }
    finally { if (generation === this.importGeneration) this.replayLoading = false; }
  }
  cancelImport() { this.importAbort?.abort(); this.importGeneration++; this.replayLoading = false; }
  resume() { this.cancelImport(); this.configuring = false; }
  dispose() { this.importAbort?.abort(); this.importGeneration++; this.session?.dispose(); }
  private persist() {
    const library = this.library;
    const state = $state.snapshot(this.library) as LibraryState;
    this.storage = m.saving;
    this.saving = this.saving.then(() => saveLibrary(state)).then(() => {
      if (this.library === library) this.storage = m.stored;
    }).catch(() => {
      if (this.library === library) this.storage = m.storageError;
    });
  }
  update(patch: Partial<ConfigurationDraft>) {
    this.library = { ...this.library, draft: { ...this.draft, ...patch } };
    this.error = '';
    this.persist();
  }
  selectStage(stage: number) {
    const draft = { ...this.draft }; delete draft.activity;
    delete draft.quadrant;
    this.library = { ...this.library, draft: { ...draft, stage } };
    this.persist();
  }
  setWorld(value: string) {
    const draft = { ...this.draft }; delete draft.worldLevel;
    this.library = { ...this.library, draft: { ...draft, ...(value === '' ? {} : { worldLevel: Number(value) }) } };
    this.persist();
  }
  async import(files: FileList | readonly File[]) {
    if (!this.ready || this.busy) return;
    this.busy = true;
    const errors: string[] = [];
    let added = 0;
    try {
      for (const [index, file] of Array.from(files).entries()) {
        try {
          if (file.size > 32 * 1024 * 1024) throw new Error(m.fileTooLarge);
          const result = importLibrary(JSON.parse(await file.text()));
          this.library = { ...this.library, entries: [...this.library.entries, ...result.entries] };
          added += result.entries.length;
          errors.push(...result.errors);
        } catch (error) { errors.push(`第 ${index + 1} 个文件 · ${String(error)}`); }
      }
      this.importSummary = { added, errors };
      this.persist();
    } finally { this.busy = false; }
  }
  add(key: string) {
    if (this.draft.party.some(p => p.key === key)) return;
    if (this.draft.party.length >= 4) { this.error = m.full; return; }
    const slot = [1, 2, 3, 4].find(n => !this.draft.party.some(p => p.slot === n))!;
    const entry = this.library.entries.find(e => e.build.key === key)!;
    this.update({ party: [...this.draft.party, { key, slot }],
      ...(this.draft.worldLevel === undefined && entry.worldLevel !== undefined ? { worldLevel: entry.worldLevel } : {}) });
  }
  remove(key: string) { this.update({ party: this.draft.party.filter(p => p.key !== key) }); }
  move(key: string, delta: number) { this.update({ party: moveParty(this.draft.party, key, delta) }); }
  replace(key: string, next: string) {
    if (key !== next && this.draft.party.some(p => p.key === next)) { this.error = m.unsupported; return; }
    this.update({ party: this.draft.party.map(p => p.key === key ? { ...p, key: next } : p) });
  }
  removeEntry(key: string) {
    this.library = { ...this.library, entries: this.library.entries.filter(e => e.build.key !== key),
      draft: { ...this.draft, party: this.draft.party.filter(p => p.key !== key) } };
    this.persist();
  }
  clear() { this.library = emptyLibrary(); this.importSummary = undefined; this.step = 'party'; this.persist(); }
  preset(id: string) {
    try {
      const configuration: BattleConfiguration = acceptancePreset(id).configuration;
      const entries = configuration.party.map(p => ({ build: { ...p.build, key: 'member-' + crypto.randomUUID() },
        ...(configuration.worldLevel === undefined ? {} : { worldLevel: configuration.worldLevel }) }));
      const party = entries.map((e, i) => ({ key: e.build.key, slot: configuration.party[i]!.slot }));
      const stage = typeof configuration.stage === 'number' ? configuration.stage : configuration.stage.stageId;
      this.library = { schema: 1, entries: [...this.library.entries, ...entries], draft: {
        party, stage, opening: configuration.opening ?? { techniques: [], initiation: { kind: 'entry' } }, seed: configuration.seed ?? 1,
        ...(configuration.worldLevel === undefined ? {} : { worldLevel: configuration.worldLevel }),
        ...(configuration.activity === undefined ? {} : { activity: configuration.activity }),
      } };
      this.error = ''; this.persist();
    } catch (error) { this.error = String(error); }
  }
  name(actor: string) { return this.party.find(p => p.detail.resolved.ok && p.detail.resolved.value.player.id === actor)?.detail.name ?? actor; }
  initiate(initiation: BattleInitiation) {
    const techniques = this.draft.opening.techniques.filter(use => {
      const rules = this.team.find(m => m.actor === use.actor)?.rules;
      return !rules?.initiates && (!rules?.requiresAttack || (initiation.kind === 'attack' && initiation.actor === use.actor));
    });
    if (initiation.kind === 'technique') techniques.push({ actor: initiation.actor });
    this.update({ opening: { techniques, initiation } });
  }
  selectInitiation(value: string) {
    if (!value) this.initiate({ kind: 'entry' });
    else {
      const [kind, actor] = value.split('/');
      if (actor && (kind === 'attack' || kind === 'technique')) this.initiate({ kind, actor });
    }
  }
  removeTechnique(index: number) {
    this.update({ opening: { ...this.draft.opening, techniques: this.draft.opening.techniques.filter((_, at) => at !== index) } });
  }
  toggle(member: OpeningMember, enabled: boolean) {
    if (!member.rules) return;
    if (member.rules.initiates) { this.initiate(enabled ? { kind: 'technique', actor: member.actor } : { kind: 'entry' }); return; }
    if (enabled && member.rules.requiresAttack) this.initiate({ kind: 'attack', actor: member.actor });
    const techniques = this.draft.opening.techniques.filter(t => t.actor !== member.actor);
    if (enabled) techniques.splice(techniques.length - Number(this.draft.opening.initiation.kind === 'technique'), 0,
      { actor: member.actor, ...(member.targets[0] ? { target: member.targets[0] } : {}) });
    this.update({ opening: { ...this.draft.opening, techniques } });
  }
  target(actor: string, target: string) {
    this.update({ opening: { ...this.draft.opening, techniques: this.draft.opening.techniques.map(t => t.actor === actor ? { actor, target } : t) } });
  }
  moveTechnique(index: number, delta: number) {
    const techniques = [...this.draft.opening.techniques];
    const end = techniques.length - Number(this.draft.opening.initiation.kind === 'technique');
    if (index < 0 || index >= end || index + delta < 0 || index + delta >= end) return;
    techniques.splice(index + delta, 0, ...techniques.splice(index, 1));
    this.update({ opening: { ...this.draft.opening, techniques } });
  }
  resetOpening() { this.update({ opening: { techniques: [], initiation: { kind: 'entry' } } }); }
  battleConfiguration(): BattleConfiguration {
    return { ...this.draft, party: this.party.map(p => ({ slot: p.slot, build: p.detail.entry.build })) };
  }
  start() {
    if (this.partyError || this.openingError) return;
    const result = assemble(this.battleConfiguration());
    if (!result.ok) { this.error = this.diagnostics(result.diagnostics); return; }
    this.cancelImport();
    const candidate = BattleController.fromSession(result.value);
    this.session?.dispose();
    this.session = candidate; this.configuring = false; this.error = '';
  }
  diagnostics(items: readonly SupportDiagnostic[]) { return items.map(d => `${d.code} · ${d.path} · ${d.reason}`).join('\n'); }
}
