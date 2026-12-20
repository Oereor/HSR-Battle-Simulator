<script lang="ts">
  import type { BattleController } from './controller.svelte.js';
  import { actualAttackTargets } from '../battle/playback.js';
  import { formatBattleNumber as format } from '../battle/presentation.js';
  import { playbackText as p } from './playback-messages.js';
  import { elementNames } from './messages.js';
  import { groupObservedHits } from './observed-hits.js';

  let { model, detail = false, explain }: {
    model: BattleController; detail?: boolean; explain?: () => void;
  } = $props();
  const node = $derived(model.currentNode);
  const hits = $derived(node?.damage ?? []);
  const selection = $derived(hits[model.hitCursor]);
  const sides = ['ally', 'enemy', 'unknown'] as const;
  const scores = $derived(sides.flatMap(side => {
    const amount = node?.totals[side];
    return amount ? [{ side, amount }] : [];
  }));
  const attacks = $derived(detail ? groupObservedHits(actualAttackTargets(hits), hit => hit.attack) : []);
</script>

{#if detail}
  <section class="node-details" aria-label="结算明细">
    <div class="node-details-heading">
      <h2>结算明细</h2>
      {#if node}<span>{node.label}</span>{/if}
      {#if hits.length}<button type="button" onclick={() => model.tab = 'damage'}>伤害分析</button>{/if}
    </div>
    {#if hits.length}
      {#each attacks as [id, attack] (id)}
        {@const presentation = attack[0]?.presentation}
        <div class="node-attack">
          <strong>{presentation ? p.patterns[presentation.pattern] : p.unknownPattern}</strong>
          {#if presentation?.primary}
            <span>{p.primary} · {model.name(presentation.primary)}</span>
          {:else if presentation}
            <span>{p.noPrimary}</span>
          {/if}
          {#if presentation?.pattern === 'bounce'}
            <ol aria-label={p.bounceOrder}>
              {#each attack as hit (hit.sequence)}
                <li><button onclick={() => model.hitCursor = hits.indexOf(hit)}>{model.name(hit.target)}</button></li>
              {/each}
            </ol>
          {/if}
        </div>
      {/each}
      <label class="node-hit-picker">{p.hits}
        <select aria-label={p.hits} bind:value={model.hitCursor}>
          <option value={-1}>{p.aggregate} · {hits.length} 段</option>
          {#each hits as hit, index (hit.sequence)}
            <option value={index}>{index + 1} · {model.name(hit.target)} · {format(hit.amount)}</option>
          {/each}
        </select>
      </label>
      {#if selection}
        <div class="node-hit-detail">
          <strong>{model.name(selection.target)} · {selection.trueDamage ? p.trueDamage : selection.element ? elementNames[selection.element] : p.untyped}</strong>
          <dl>
            <div><dt>{p.theoretical}</dt><dd>{selection.theoreticalDamage === undefined ? '—' : format(selection.theoreticalDamage)}</dd></div>
            <div><dt>{p.credited}</dt><dd>{format(selection.creditedDamage)}</dd></div>
            <div><dt>{p.hpLoss}</dt><dd>{selection.hpLoss === undefined ? '—' : format(selection.hpLoss)}</dd></div>
          </dl>
        </div>
      {/if}
    {:else}
      <p>{p.noDamage}</p>
    {/if}
  </section>
{:else if scores.length}
  <section class="node-score" aria-label={p.total}>
    <header>{p.total} <button type="button" aria-label={p.detailsButton} onclick={explain}>明细</button></header>
    <div class="node-total">
      {#each scores as { side, amount } (side)}
        <div data-side={side}><span>{p[side]}</span><b>{format(amount)}</b></div>
      {/each}
    </div>
  </section>
{/if}

<style>
  .node-score {
    position:absolute; top:.65rem; right:clamp(.55rem,1.8vw,1.5rem); z-index:3;
    padding:.38rem .65rem .45rem; color:#f0deaa; background:#101827e0;
    border:1px solid #eecb8440; border-radius:8px; font-variant-numeric:tabular-nums;
  }
  .node-score header { display:flex; align-items:center; justify-content:space-between; gap:.5rem; font-size:.68rem; }
  .node-score button { padding:0 .33rem; min-height:1.2rem; font-size:.63rem; color:var(--muted); background:transparent; }
  .node-total { display:flex; gap:.75rem; align-items:baseline; }
  .node-total > div { display:grid; gap:.08rem; text-align:right; }
  .node-total span { color:var(--muted); font-size:.64rem; }
  .node-total b { line-height:1; font-size:clamp(1.15rem,2.3vw,1.77rem); letter-spacing:-.035em; }
  .node-total [data-side=enemy] b { color:#ffb09c; }
  .node-total [data-side=unknown] b { color:#edf3fe; }
  .node-details { padding:1rem clamp(.75rem,2vw,2rem); background:var(--panel); }
  .node-details-heading { display:flex; align-items:center; flex-wrap:wrap; gap:.45rem .8rem; margin-bottom:.6rem; }
  .node-details-heading button { margin-left:auto; font-size:.77rem; padding:.24rem .55rem; }
  .node-details-heading span, .node-attack span, .node-hit-picker, .node-details > p { color:var(--muted); }
  .node-attack { display:flex; flex-wrap:wrap; align-items:center; gap:.35rem .7rem; padding:.35rem 0; }
  .node-attack ol { display:flex; flex-wrap:wrap; gap:.4rem 1.5rem; margin:0; padding-inline-start:1.65rem; }
  .node-attack button { min-height:1.6rem; padding:0 .35rem; }
  .node-hit-picker { display:flex; flex-wrap:wrap; align-items:center; gap:.5rem; margin-top:.65rem; }
  .node-hit-picker select { max-width:min(100%,25rem); }
  .node-hit-detail { padding:.6rem .8rem; margin-top:.65rem; border:1px solid var(--line); border-radius:8px; }
  .node-hit-detail dl { display:flex; flex-wrap:wrap; gap:.35rem 1.2rem; margin:.35rem 0 0; }
  .node-hit-detail dl div { display:flex; gap:.35rem; }
  .node-hit-detail dd { margin:0; font-weight:700; font-variant-numeric:tabular-nums; }
  @media(max-width:700px) { .node-score { top:.35rem; padding:.26rem .46rem .35rem; } }
</style>
