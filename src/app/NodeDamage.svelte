<script lang="ts">
  import type { BattleController } from './controller.svelte.js';
  import { actualAttackTargets, aggregatePlaybackDamage } from '../battle/playback.js';
  import { formatBattleNumber } from '../battle/presentation.js';
  import { formationOccupants } from '../battle/formation.js';
  import { playbackText as p } from './playback-messages.js';
  import { elementNames } from './messages.js';
  let { model }: { model: BattleController } = $props();
  const node = $derived(model.currentNode);
  const totals = $derived(node?.totals);
  const hits = $derived(node?.damage ?? []);
  const attackGroups = $derived([...new Map(actualAttackTargets(hits).map(hit => [hit.attack!, hit])).values()]);
  const displayed = $derived(model.hitCursor < 0 ? aggregatePlaybackDamage(hits) : hits.slice(model.hitCursor, model.hitCursor + 1));
  const present = $derived(new Set([...formationOccupants(model.snapshot.entities, 'enemy'), ...formationOccupants(model.snapshot.entities, 'ally')].map(e => e.definition.id)));
</script>

<section class="node-damage" aria-label={p.total}>
  <div class="node-total"><strong>{p.total}</strong>
    {#if totals && (totals.ally || totals.enemy || totals.unknown)}
      {#each ['ally', 'enemy', 'unknown'] as side (side)}
        {#if totals[side as keyof typeof totals]}<span>{p[side as 'ally']} <b>{formatBattleNumber(totals[side as keyof typeof totals])}</b></span>{/if}
      {/each}
    {:else}<b>0</b>{/if}
  </div>
  {#if hits.length}
    <div class="node-hits">
      {#each attackGroups as attack (attack.attack)}<small class="target-semantics">
        {attack.presentation ? p.patterns[attack.presentation.pattern] : p.unknownPattern} ·
        {attack.presentation ? attack.presentation.primary ? p.primary + ' ' + model.name(attack.presentation.primary) : p.noPrimary : p.unknownPrimary}
      </small>{/each}
      <label>{p.hits}<select aria-label={p.hits} bind:value={model.hitCursor}>
        <option value={-1}>{p.aggregate}</option>
        {#each hits as hit, index (hit.sequence)}<option value={index}>{index + 1} · {model.name(hit.target)} · {formatBattleNumber(hit.amount)}</option>{/each}
      </select></label>
      {#if model.hitCursor >= 0}<small>{p.stateHint}</small>
        {#each displayed as hit (hit.sequence)}<details><summary>{p.details}</summary>
          <p>{p.theoretical} {hit.theoreticalDamage === undefined ? '—' : formatBattleNumber(hit.theoreticalDamage)}</p>
          <p>{p.credited} {formatBattleNumber(hit.creditedDamage)}</p>
          <p>{p.hpLoss} {hit.hpLoss === undefined ? '—' : formatBattleNumber(hit.hpLoss)}</p>
          <small>Trace {hit.sequence} · {hit.id} · {hit.attack ?? '—'}</small>
        </details>{/each}
      {/if}
      {#each displayed.filter(hit => !present.has(hit.target)) as hit (hit.sequence)}
        <span class="damage-value" data-damage-target={hit.target} data-element={hit.trueDamage ? 'true' : hit.element ?? 'unknown'}>
          {model.name(hit.target)} · {hit.trueDamage ? p.trueDamage : hit.element ? elementNames[hit.element] : p.untyped}
          <b>{formatBattleNumber(hit.amount)}</b>
          {#if !present.has(hit.target)}<small>{p.departed}</small>{/if}
        </span>
      {/each}
    </div>
  {/if}
</section>

<style>
  .node-damage { padding:.7rem 2vw; border-bottom:1px solid var(--line); background:#101a2bd9 }
  .node-total { display:flex; justify-content:flex-end; align-items:center; flex-wrap:wrap; gap:1rem }
  .node-total strong { color:var(--gold) } .node-total b { font-size:1.4rem }
  .node-hits { display:flex; align-items:center; justify-content:flex-end; flex-wrap:wrap; gap:.6rem; margin-top:.6rem }
  label { color:var(--muted); display:flex; gap:.4rem; align-items:center } select { max-width:240px }
  .damage-value { display:inline-flex; gap:.3rem; align-items:center; border:1px solid currentColor; border-radius:5px; padding:.3rem .5rem }
  small { color:var(--muted); font-size:.7rem }
  [data-element=physical] { color:#d6d6e5 } [data-element=fire] { color:#ff9478 } [data-element=ice] { color:#84d9ff }
  [data-element=thunder] { color:#d4a1ff } [data-element=wind] { color:#86dfbe } [data-element=quantum] { color:#a2a6ff }
  [data-element=imaginary] { color:#f3df87 } [data-element=true] { color:white }
</style>
