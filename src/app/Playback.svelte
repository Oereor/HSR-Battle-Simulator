<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { BattleController } from './controller.svelte.js';
  import { playbackText as p } from './playback-messages.js';
  let { model }: { model: BattleController } = $props();
  onDestroy(() => model.dispose());
</script>

<section class="playback" aria-label={p.position}>
  <button disabled={model.previousObservationIndex < 0} onclick={() => model.nextObservation(-1)}>◂ {p.previous}</button>
  {#if model.readOnly}
    <button disabled={model.cursor >= model.nodes.length - 1} onclick={() => model.nextObservation()}>{p.next} ▸</button>
    <button disabled={model.nodes.length < 2} onclick={() => model.playing ? model.pause() : model.play()}>{model.playing ? p.pause : p.play}</button>
  {/if}
  <label>{p.position}
    <select aria-label={p.position} value={model.cursor} onchange={e => model.observe(Number(e.currentTarget.value))}>
      {#if !model.readOnly}<option value={-1}>{p.livePosition}</option>{/if}
      {#each model.availableObservations as node, index (node.checkpoint.id)}
        <option value={index}>{index + 1} · {node.label}</option>
      {/each}
    </select>
  </label>
  {#if model.readOnly}
    <label>{p.speed}<select aria-label={p.speed} bind:value={model.speed}>
      {#each [0.5, 1, 2, 4, 8] as speed (speed)}<option value={speed}>{speed}×</option>{/each}
    </select></label>
    <strong>{p.readonly}</strong><span>{model.cursor + 1} / {model.nodes.length}</span>
  {/if}
  {#if model.loading}<span role="status">{p.importing} {Math.floor(model.loadProgress * 100)}%</span><button onclick={() => model.cancelImport()}>{p.cancel}</button>{/if}
</section>

<style>
  .playback { display:flex; align-items:center; flex-wrap:wrap; gap:.6rem; padding:.7rem 2vw; background:var(--panel); border-bottom:1px solid var(--line) }
  label { display:flex; align-items:center; gap:.4rem; color:var(--muted); min-width:0 }
  select { max-width:250px; min-width:0 }
  strong { color:var(--gold) }
  @media(max-width:600px) { .playback { gap:.4rem } select { max-width:150px } }
</style>
