<script lang="ts">
  import { battleScenarios } from '../battle/scene.js';
  import { onDestroy, tick } from 'svelte';
  import { tabs, type BattleController } from './controller.svelte.js';
  import { t, formatAV, waveLabel, states } from './messages.js';
  import NodeDamage from './NodeDamage.svelte';
  import { configText } from './phase4-messages.js';
  import Timeline from './Timeline.svelte';
  import Field from './Field.svelte';
  import Controls from './Controls.svelte';
  import Inspector from './Inspector.svelte';
  import Research from './research/Research.svelte';

  let { model, configure }: { model: BattleController; configure?: () => void } = $props();
  const displayed = $derived(model.snapshot);
  let settings = $state(false);
  let dock: HTMLElement;
  const stage = $derived(model.genericSession?.stage);
  onDestroy(() => model.dispose());
  async function toggle(tab: typeof tabs[number]) {
    model.tab = model.tab === tab ? undefined : tab;
    await tick();
    if (model.tab) dock.scrollIntoView?.({ block: 'start' });
  }
</script>

<svelte:window onkeydown={event => {
  if (event.key === 'Escape' && !model.drawer) {
    if (settings) settings = false;
    else model.tab = undefined;
  }
}} />
<main class="sim" data-view={model.view}>
  <header class="hud">
    <div class="brand">
      <svg width="42" height="42" viewBox="0 0 48 48" aria-hidden="true">
        <circle cx="24" cy="24" r="18" fill="none" stroke="currentColor" stroke-dasharray="42 14.55"/>
        <path fill="currentColor" d="M24 0 28 20 42 24 28 28 24 48 20 28 6 24 20 20Z"/>
        <path stroke="currentColor" stroke-width="2" d="M4 41 44 7"/>
      </svg>
      <div>
        {#if configure}
          <h1>{(model.definition.scenarioKey && battleScenarios.find(s => s.id === model.scenario)?.label) || t('battle')}</h1>
        {:else if model.registry}
          <select aria-label={t('scene')} value={model.scenario} onchange={e => {
            model.restart(e.currentTarget.value);
            e.currentTarget.value = model.scenario;
          }}>
            {#each model.registry.scenarios as scene (scene.id)}<option value={scene.id}>{scene.label}</option>{/each}
          </select>
        {:else}<h1>{t('battle')}</h1>{/if}
        <small class="battle-location" data-stage={stage?.stageId}>{stage
          ? [configText.modes[stage.mode], '第 ' + stage.season + ' 期', '第 ' + stage.floor + ' 层', '节点 ' + stage.node].join(' · ')
          : model.location ?? battleScenarios.find(s => s.id === model.scenario)?.location ?? t('battle')}</small>
      </div>
    </div>
    <div class="counters">
      <span>{waveLabel(displayed)}</span><span>{t('cycle', {cycle: displayed.cycle})}</span>
      <span title={String(displayed.av)}>{t('av')} <b>{formatAV(displayed.av)}</b></span>
    </div>
    <div class="utilities">
      {#if configure}<button onclick={configure}>{t('configure')}</button>{/if}
      <a href="#damage">{t('damageTool')} ↗</a>
      <button aria-expanded={settings} onclick={() => settings = !settings}>
        <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
          <path d="M1 6h4m5 0h9M1 14h10m5 0h3"/><circle cx="7.5" cy="6" r="2.5"/><circle cx="13.5" cy="14" r="2.5"/>
        </svg>{t('settings')}
      </button>
    </div>
    {#if settings}
      <div class="setup">
        {#if configure}
          <small>{t(model.mode)} · {t('seed')} {model.seed}</small>
        {:else}
        <label>{t('mode')}<select bind:value={model.mode}>
          <option value="seeded">{t('seeded')}</option><option value="observed">{t('observed')}</option>
        </select></label>
        <label>{t('seed')}<input type="number" min="0" max="4294967295" bind:value={model.seed}/></label>
        <small>{t('setup')}</small>
        {/if}
        <button class="gold" disabled={model.loading || model.view === 'history' || model.view === 'settlement'}
          onclick={() => { model.restart(); if (!model.error) settings = false; }}>{t('restart')}</button>
        {#if !model.readOnly}
          <label class="auto"><input type="checkbox" disabled={!model.canOperate} bind:checked={model.auto}/>{t('automatic')}</label>
        {/if}
      </div>
    {/if}
  </header>
  {#if model.error || displayed.diagnostic}
    <div role="alert" class="battle-error">{model.error || displayed.diagnostic}</div>
  {/if}
  <div class="stage">
    <Timeline {model}/>
    <Field {model} showDamage={() => toggle('settlement')}/>
    <Controls {model}/>
  </div>
  <div class="dock" bind:this={dock}>
    <nav aria-label={t('research')}>
      {#each tabs as tab (tab)}
        {#if tab !== 'settlement' || model.tab === tab || model.currentNode?.damage.length}
          <button data-tab={tab} aria-expanded={model.tab === tab} onclick={() => toggle(tab)}>{tab === 'settlement' ? '结算明细' : t(tab)}</button>
        {/if}
      {/each}
      {#if model.view === 'live'}<small><i></i>{states[displayed.status]}</small>{/if}
    </nav>
    {#if model.tab === 'settlement'}<NodeDamage {model} detail/>{:else}<Research {model}/>{/if}
  </div>
  {#if model.drawer && model.selectedId}<Inspector {model}/>{/if}
</main>
