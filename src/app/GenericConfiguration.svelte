<script lang="ts">
  import { onMount } from 'svelte';
  import { Checkbox, Dialog, Tabs, Tooltip } from 'bits-ui';
  import { battleScenarios } from '../battle/scene.js';
  import { stageCatalog } from '../battle/stage-catalog.js';
  import { ConfigurationController } from './configuration.svelte.js';
  import { configText as m } from './phase4-messages.js';
  import { equipmentName } from './catalog.js';
  import { statNames, formatStat } from './messages.js';
  import Battle from './Battle.svelte';
  import ConfigSelect from './ConfigSelect.svelte';
  const model = new ConfigurationController();
  let selected = $state<string>();
  let clearOpen = $state(false);
  const detail = $derived(model.entries.find(e => e.entry.build.key === selected));
  const stages = stageCatalog.keys().map(key => ({ value: String(key.stageId), label: `${m.modes[key.mode]} · ${key.season} · ${key.floor} · ${key.node} (${key.stageId})` }));
  const initiation = $derived(model.draft.opening.initiation);
  const initiators = $derived([{ value: '', label: m.direct }, ...model.team.flatMap(member => [
    ...(member.rules?.fieldAttack ? [{ value: 'attack/' + member.actor, label: model.name(member.actor) + ' · ' + m.attack }] : []),
    ...(member.rules?.initiates ? [{ value: 'technique/' + member.actor, label: model.name(member.actor) + ' · ' + m.technique }] : []),
  ])]);
  onMount(() => { void model.restore(); return () => model.dispose(); });
</script>

{#if model.session && !model.configuring}
  <Battle model={model.session} configure={() => { model.configuring = true; }}/>
{:else}
  <main class="sim configuration" aria-busy={!model.ready || model.busy}>
    <header><div><small>HSR BATTLE SIMULATOR</small><h1>{m.title}</h1></div><a href="#research">{m.research} ↗</a></header>
    <p>{m.privacy}</p>
    <div class="toolbar">
      <label class="file-button">{model.busy ? m.importing : m.import}<input aria-label={m.import} type="file" accept=".json,application/json" multiple disabled={!model.ready || model.busy}
        onchange={event => { const files = event.currentTarget.files; if (files) void model.import(files); event.currentTarget.value = ''; }}/></label>
      <details><summary>{m.preset}</summary><p>{m.presetHelp}</p><div class="presets">{#each battleScenarios as scene (scene.id)}<button disabled={!model.ready} onclick={() => model.preset(scene.id)}>{scene.label}</button>{/each}</div></details>
      <label class="file-button">{m.replayImport}<input aria-label={m.replayImport} type="file" accept=".json,application/json" disabled={model.replayLoading} onchange={event => {
        const file = event.currentTarget.files?.[0]; if (file) void model.importReplay(file); event.currentTarget.value = '';
      }}/></label>
      {#if model.session}<button onclick={() => model.resume()}>{m.resume}</button>{/if}
      <Dialog.Root bind:open={clearOpen}><Dialog.Trigger disabled={!model.ready}>{m.clear}</Dialog.Trigger>
        <Dialog.Portal><Dialog.Overlay class="config-overlay"/><Dialog.Content class="config-dialog"><Dialog.Title>{m.clear}</Dialog.Title><Dialog.Description>{m.clearConfirm}</Dialog.Description>
          <Dialog.Close>{m.cancel}</Dialog.Close><button onclick={() => { model.clear(); clearOpen = false; }}>{m.confirm}</button>
        </Dialog.Content></Dialog.Portal>
      </Dialog.Root>
    </div>
    {#if model.replayLoading}<p role="status">{m.replayLoading} {Math.trunc(model.replayProgress * 100)}% <button onclick={() => model.cancelImport()}>{m.replayCancel}</button></p>{/if}
    {#if model.storage}<p role="status">{model.storage}</p>{/if}
    {#if model.report.length}<details open><summary>{m.import}</summary>{#each model.report as item, i (i)}<pre>{item}</pre>{/each}</details>{/if}
    {#if model.error}<p role="alert" class="error">{model.error}</p>{/if}
    <Tabs.Root value={model.step} onValueChange={value => { model.step = value as 'party' | 'opening'; }}>
      <Tabs.List aria-label={m.title} class="config-tabs"><Tabs.Trigger value="party">1 · {m.party}</Tabs.Trigger><Tabs.Trigger value="opening" disabled={!!model.partyError}>2 · {m.techniques}</Tabs.Trigger></Tabs.List>
      <Tabs.Content value="party"><div class="setup-grid">
        <section class="panel"><h2>{m.library} <small>{model.entries.length}</small></h2>
          {#each model.entries as entry, index (entry.entry.build.key)}
            <article data-build={entry.entry.build.key}><strong>{entry.name}</strong> <small>{m.build} {index + 1}</small><p>Lv.{entry.entry.build.level} · E{entry.entry.build.eidolon} · {m.form} {entry.entry.build.form}</p>
              <small class:unsupported={!entry.supported}>{entry.supported ? m.supported : m.unsupported}</small>
              <div class="toolbar"><button onclick={() => { selected = entry.entry.build.key; }}>{m.details}</button><button disabled={!entry.supported || model.draft.party.length >= 4 || model.draft.party.some(p => p.key === entry.entry.build.key)} onclick={() => model.add(entry.entry.build.key)}>{m.add}</button>
                <button aria-label={m.remove + ' ' + entry.name} onclick={() => model.removeEntry(entry.entry.build.key)}>×</button></div>
              {#if entry.diagnostics.length}<details><summary>{m.diagnostics}</summary><pre>{model.diagnostics(entry.diagnostics)}</pre></details>{/if}
            </article>
          {:else}<p>{m.empty}</p>{/each}
        </section>
        <div class="side"><section class="panel"><h2>{m.party}</h2>
          {#each model.party as member, index (member.key)}<article class="party-member"><span class="slot">{member.slot}</span><div><strong>{member.detail.name}</strong><p>Lv.{member.detail.entry.build.level} · E{member.detail.entry.build.eidolon}</p>
            <ConfigSelect label={m.build + ' ' + member.detail.name} value={member.key} items={model.entries.filter(e => e.entry.build.avatarId === member.detail.entry.build.avatarId).map(e => ({ value: e.entry.build.key, label: `${m.build} ${model.entries.indexOf(e) + 1} · Lv.${e.entry.build.level} E${e.entry.build.eidolon}` }))} onchange={value => model.replace(member.key, value)}/></div>
            <div class="vertical"><button aria-label={m.moveUp + ' ' + member.detail.name} disabled={!index} onclick={() => model.move(member.key, -1)}>↑</button><button aria-label={m.moveDown + ' ' + member.detail.name} disabled={index === model.party.length - 1} onclick={() => model.move(member.key, 1)}>↓</button><button aria-label={m.remove + ' ' + member.detail.name} onclick={() => model.remove(member.key)}>×</button></div>
          </article>{:else}<p>{m.missing}</p>{/each}
        </section><section class="panel"><h2>{m.stage}</h2>
          <ConfigSelect label={m.stage} value={String(model.draft.stage)} items={stages} onchange={value => model.selectStage(Number(value))}/>
          {#if model.stage.ok}<p>{m.wave} {model.stage.value.waves.length} · {m.mechanism} {model.stage.value.environment.eventId}</p>
            {#each model.stage.value.waves as wave, i (i)}<p>{i + 1} · {wave.map(ref => model.stage.ok ? model.stage.value.occurrences.find(o => o.occurrenceId === ref.occurrenceId)?.data.name ?? ref.monsterId : ref.monsterId).join(' / ')}</p>{/each}
            {#if model.stage.value.activityDefaults}{#each ['invasionLevel', 'supportLevel'] as field (field)}<label>{field === 'invasionLevel' ? m.invasion : m.support}<select value={model.draft.activity?.[field as 'invasionLevel' | 'supportLevel'] ?? model.stage.value.activityDefaults[field as 'invasionLevel' | 'supportLevel']} onchange={event => model.update({ activity: { ...model.draft.activity, [field]: Number(event.currentTarget.value) as 1 | 2 | 3 } })}>{#each [1,2,3] as level (level)}<option value={level}>{level}</option>{/each}</select></label>{/each}{/if}
            {#if model.stage.diagnostics.length}<pre class="error">{model.diagnostics(model.stage.diagnostics)}</pre>{/if}
          {/if}
          <label>{m.world}<select value={model.draft.worldLevel ?? ''} onchange={event => model.setWorld(event.currentTarget.value)}><option value="">—</option>{#each [0,1,2,3,4,5,6] as level (level)}<option value={level}>{level}</option>{/each}</select></label>
        </section></div>
      </div><footer>{#if model.partyError}<p role="status">{model.partyError}</p>{/if}<button class="gold" disabled={!model.ready || !!model.partyError} onclick={() => { model.step = 'opening'; }}>{m.next} →</button></footer></Tabs.Content>
      <Tabs.Content value="opening"><div class="setup-grid"><section class="panel"><h2>{m.techniques}</h2><p>{m.mode}</p><button onclick={() => model.resetOpening()}>{m.none}</button>
        {#each model.draft.opening.techniques as use, i (i)}<article class="toolbar"><span class="slot">{i + 1}</span><strong>{model.name(use.actor)}</strong><button aria-label={m.up + ' ' + model.name(use.actor)} disabled={!i} onclick={() => model.moveTechnique(i, -1)}>↑</button><button aria-label={m.down + ' ' + model.name(use.actor)} disabled={i === model.draft.opening.techniques.length - 1} onclick={() => model.moveTechnique(i, 1)}>↓</button>
          {#if !model.team.some(member => member.actor === use.actor)}<button onclick={() => model.removeTechnique(i)}>{m.remove}</button>{/if}</article>{/each}
        {#each model.team as member (member.actor)}{@const use = model.draft.opening.techniques.find(t => t.actor === member.actor)}<article>
          <Checkbox.Root aria-label={model.name(member.actor)} checked={!!use} disabled={!member.rules} onCheckedChange={checked => model.toggle(member, checked)}>{use ? '✓' : '○'} {model.name(member.actor)}</Checkbox.Root>
          {#if use && member.targets.length}<ConfigSelect label={m.target + ' ' + model.name(member.actor)} value={use.target ?? ''} items={member.targets.map(target => ({ value: target, label: model.name(target) }))} onchange={value => model.target(member.actor, value)}/>{/if}
        </article>{:else}<p>{m.noTechnique}</p>{/each}
      </section><aside class="panel"><h2>{m.initiation}</h2><ConfigSelect label={m.initiation} value={initiation.kind === 'entry' ? '' : initiation.kind + '/' + initiation.actor} items={initiators} onchange={value => model.selectInitiation(value)}/>
        <label>{m.seed}<input aria-label={m.seed} type="number" min="0" max="4294967295" value={model.draft.seed} onchange={event => model.update({ seed: event.currentTarget.valueAsNumber })}/></label>
        {#if model.openingError}<p class="error" role="alert">{m.invalidated} {model.openingError}</p>{/if}
        <Tooltip.Provider><Tooltip.Root><Tooltip.Trigger disabled={!model.ready || !!model.partyError || !!model.openingError} class="gold" onclick={() => model.start()}>{m.start}</Tooltip.Trigger><Tooltip.Portal><Tooltip.Content class="config-tooltip">{m.mode}</Tooltip.Content></Tooltip.Portal></Tooltip.Root></Tooltip.Provider>
      </aside></div><footer><button onclick={() => { model.step = 'party'; }}>← {m.back}</button></footer></Tabs.Content>
    </Tabs.Root>
  </main>
{/if}

<Dialog.Root open={!!detail} onOpenChange={open => { if (!open) selected = undefined; }}><Dialog.Portal><Dialog.Overlay class="config-overlay"/><Dialog.Content class="config-dialog"><Dialog.Title>{detail?.name} · {m.details}</Dialog.Title><Dialog.Description>{m.diagnostics}</Dialog.Description>
  {#if detail}{@const build = detail.entry.build}<p>{m.level} {build.level} · {m.promotion} {build.promotion} · E{build.eidolon} · {m.form} {build.form}</p><h3>{m.cone}</h3><p>{build.lightCone ? `${equipmentName(String(build.lightCone.id)) ?? build.lightCone.id} · Lv.${build.lightCone.level} · ${m.promotion} ${build.lightCone.promotion} · ${m.rank} ${build.lightCone.rank}` : m.none}</p>
    <h3>{m.relics}</h3>{#each build.relics as relic (relic.type)}<p>{relic.type} · {relic.tid} · +{relic.level} · {relic.mainAffixId}</p><pre>{JSON.stringify(relic.subAffixes)}</pre>{/each}<h3>{m.traces}</h3><pre>{build.traces.map(t => `${t.pointId} · ${t.rawLevel}`).join('\n')}</pre>
    {#if detail.resolved.ok}<h3>{m.attributes}</h3>{#each Object.entries(detail.resolved.value.player.stats) as [stat, value] (stat)}<p>{statNames[stat] ?? stat} · {formatStat(stat, value)}</p>{/each}<h3>{m.active}</h3>{#each detail.resolved.value.levels as level (level.skillId)}<p>{level.skillId} · {m.rawLevel} {level.raw} + {level.delta} = {level.effective}</p>{/each}{/if}<h3>{m.diagnostics}</h3><pre>{detail.diagnostics.length ? model.diagnostics(detail.diagnostics) : m.supported}</pre>
  {/if}<Dialog.Close>{m.close}</Dialog.Close></Dialog.Content></Dialog.Portal></Dialog.Root>

<style>
  .configuration { max-width:1400px; margin:auto; padding:28px 4vw; min-height:100vh; background:linear-gradient(130deg,#101c2df2,#0d1525f2),url('./sky.svg') center/cover }
  header,.toolbar,.party-member { display:flex; align-items:center; gap:10px }header { justify-content:space-between }h1 { margin:5px 0 12px }h2 { font-size:19px }a,small,p { color:var(--muted) }a { text-decoration:none }.toolbar { flex-wrap:wrap; margin:10px 0 }.file-button { border:1px solid var(--line); border-radius:6px; padding:10px; cursor:pointer; color:var(--gold) }.file-button input { max-width:230px; display:block; margin-top:7px }.toolbar details { max-width:450px }.presets { display:flex; flex-wrap:wrap; gap:6px }
  .setup-grid { display:grid; grid-template-columns:minmax(0,1.3fr) minmax(320px,1fr); gap:20px }.panel { background:#152237e8; border:1px solid var(--line); border-radius:9px; padding:18px; min-width:0 }.side { display:grid; gap:16px; align-content:start }article { padding:13px 0; border-bottom:1px solid var(--line) }article p { margin:5px 0 }.slot { font-size:24px; color:var(--gold); padding:8px }.party-member>div:not(.vertical) { flex:1; min-width:0 }.vertical { display:flex; flex-direction:column; gap:4px }.panel label { display:grid; gap:6px; margin-top:15px }.panel input,.panel select { max-width:100%; padding:9px }.error,.unsupported { color:#ffb8aa }pre { white-space:pre-wrap; overflow-wrap:anywhere; font-family:inherit; font-size:13px }footer { display:flex; justify-content:flex-end; align-items:center; gap:16px; padding:20px 0 }aside :global(.gold) { margin-top:22px; width:100% }
  :global(.config-tabs) { display:flex; gap:8px; margin:20px 0 15px }:global(.config-tabs [data-state=active]) { color:#ead2a1; border-color:#ead2a1 }:global(.config-overlay) { position:fixed; inset:0; background:#050a13b8; z-index:110 }:global(.config-dialog) { position:fixed; top:50%; left:50%; transform:translate(-50%,-50%); z-index:111; background:#152237; border:1px solid #6c7890; border-radius:10px; padding:24px; width:min(680px,92vw); max-height:85vh; overflow:auto; color:#edf1f7 }:global(.config-dialog button) { padding:9px 15px; margin:8px 8px 0 0; background:#273b55; color:#edf1f7; border:1px solid #6c7890; border-radius:5px }:global(.config-tooltip) { z-index:120; background:#102035; color:#ead2a1; padding:9px; border:1px solid #6c7890; border-radius:5px }
  @media(max-width:850px) { .setup-grid { grid-template-columns:1fr }.configuration { padding:20px 4vw }header { flex-wrap:wrap } }
</style>

