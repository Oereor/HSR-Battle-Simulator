<script lang="ts">
  import type { BattleController } from './controller.svelte.js';
  import { playbackText as p } from './playback-messages.js';
  import { t } from './messages.js';
  let { model }: { model: BattleController } = $props();
</script>

{#snippet position()}
  <select aria-label={p.position} value={model.cursor} onchange={event => model.observe(Number(event.currentTarget.value))}>
    {#if model.cursor < 0}<option value={-1} disabled>{model.checkpoint?.snapshot.window?.label ?? p.position}</option>{/if}
    {#each model.availableObservations as item, index (item.checkpoint.id)}
      <option value={index}>{index + 1} · {item.label}</option>
    {/each}
  </select>
{/snippet}

{#snippet previous()}
  <button type="button" aria-label={p.previous} title={p.previous}
    disabled={model.previousObservationIndex < 0} onclick={() => model.nextObservation(-1)}>
    <span aria-hidden="true">‹</span> {p.previous}
  </button>
{/snippet}

{#snippet next()}
  <button type="button" aria-label={p.next} title={p.next}
    disabled={model.cursor < 0 || model.cursor >= model.availableObservations.length - 1} onclick={() => model.nextObservation()}>
    {p.next} <span aria-hidden="true">›</span>
  </button>
{/snippet}

{#if model.loading}
  <section class="playback" aria-label={p.position}>
    <span role="status">{p.importing} {Math.floor(model.loadProgress * 100)}%</span>
    <button type="button" onclick={() => model.cancelImport()}>{p.cancel}</button>
  </section>
{:else if model.view === 'replay'}
  <section class="playback replay-transport" aria-label={p.position}>
    <div class="playback-heading"><strong>{p.readonly}</strong><span>{model.cursor + 1} / {model.nodes.length}</span></div>
    {#if model.nodes.length}
      <input aria-label={p.progress} type="range" min="0" max={model.nodes.length - 1} value={Math.max(0, model.cursor)}
        oninput={event => model.observe(event.currentTarget.valueAsNumber)}/>
    {/if}
    <div class="transport-actions">
      {@render previous()}
      <button class="gold" type="button" disabled={model.nodes.length < 2} onclick={() => model.playing ? model.pause() : model.play()}>
        {model.playing ? p.pause : p.play}
      </button>
      {@render next()}
    </div>
    {#if model.nodes.length}
      <div class="transport-settings">
        {@render position()}
        <select aria-label={p.speed} bind:value={model.speed}>
          {#each [0.5, 1, 2, 4, 8] as speed (speed)}<option value={speed}>{speed}×</option>{/each}
        </select>
      </div>
    {/if}
  </section>
{:else if model.view === 'history'}
  <section class="playback past" aria-label={p.position} data-checkpoint={model.checkpoint?.id}>
    <div class="playback-heading">
      <strong>历史回看</strong>
      <button type="button" class="gold" onclick={() => model.selectHistory()}>{t('backLive')} <span aria-hidden="true">↗</span></button>
    </div>
    {#if model.availableObservations.length}
      {@render position()}
      <div class="transport-actions">{@render previous()}{@render next()}</div>
    {/if}
  </section>
{:else if model.previousObservationIndex >= 0}
  <div class="observation-link">{@render previous()}</div>
{/if}

<style>
  .playback { display:grid; gap:.4rem; min-width:0; color:var(--muted); }
  .past { padding:.55rem; border:1px solid #dfbd7640; border-radius:8px; background:#c29b5220; }
  .playback-heading, .transport-actions, .transport-settings { display:flex; gap:.35rem; align-items:center; justify-content:space-between; }
  .playback-heading strong { color:var(--gold); }
  .playback button { min-height:1.8rem; padding:.22rem .34rem; font-size:.74rem; }
  .transport-actions button { flex:1; white-space:nowrap; }
  .playback select { min-width:0; width:100%; font-size:.75rem; padding:.27rem .38rem; }
  .transport-settings select:last-child { flex:0 0 auto; width:4rem; }
  .playback input[type=range] { padding:0; background:transparent; accent-color:var(--gold); }
  .observation-link { display:flex; justify-content:center; }
  .observation-link button { color:var(--muted); background:transparent; border:0; padding:.12rem .35rem; min-height:1.7rem; font-size:.73rem; }
  .observation-link span { font-size:.9rem; padding-right:.15rem; }
</style>
