<script lang="ts">
  import { t, formatAV, actionNames, executionPhases } from './messages.js';
  import Art from './Art.svelte';
  import type { BattleController } from './controller.svelte.js';
  let { model }: { model: BattleController } = $props();
  const order = $derived(model.snapshot.actionOrder);
  const current = $derived(order.current);
  const turn = $derived(order.naturalTurn);
</script>

{#snippet entry(id: string, subtitle: string, style: string, av?: number)}
  {@const unit = model.units.get(id)}
  {@const resource = unit?.definition.naturalActionResource}
  <button class="turn {style}" class:hostile={unit?.definition.team === 'enemy'}
    data-entity={id} title={av === undefined ? subtitle : subtitle + ' · ' + av + ' AV'}
    onclick={() => model.inspect(id)}>
    <span class="medallion"><Art src={unit && model.portrait(unit)} alt=""/></span>
    <span class="turn-label"><strong>{model.name(id)}</strong>
      {#if model.marker(id)}<small>{model.marker(id)}</small>{/if}
      {#if subtitle || resource}<small>{subtitle} {resource ? model.snapshot.fieldResources?.[resource] ?? '' : ''}</small>{/if}
    </span>
    {#if av !== undefined}<b>{formatAV(av)}</b>{/if}
  </button>
{/snippet}

<aside class="rail" aria-label={t('timeline')}>
  <h2>{t('timeline')}<small>AV</small></h2>
  <div class="cycle" title={String(order.cycleRemainingAV)}>{t('timer')} <b>{formatAV(order.cycleRemainingAV)}</b></div>
  {#if model.snapshot.gameTimer}
    <div class="cycle">剩余时限 <b>{formatAV(model.snapshot.gameTimer.remainingAV)} / {model.snapshot.gameTimer.limitAV} AV</b></div>
    {#if model.snapshot.fieldResources?.['arbitration/rage-layers']}
      <div class="cycle">轮次最终伤害提高 <b>{model.snapshot.fieldResources['arbitration/rage-layers']} 层</b></div>
    {/if}
  {/if}
  <div class="rail-scroll">
    {#if current?.context.actor}
      {@render entry(current.context.actor, actionNames[current.context.actionKind ?? 'system'] + ' · ' +
        (executionPhases[current.phase] ?? current.label), 'current')}
    {:else if current}
      <p>{current.label}</p>
    {/if}
    {#each order.suspended as paused (paused.action)}
      {#if paused.actor}{@render entry(paused.actor, t('suspend'), 'suspended')}{/if}
    {/each}
    {#if turn?.suspended && !order.suspended.some(c => c.turn === turn.id)}
      {@render entry(turn.actor, t('suspend'), 'suspended')}
    {/if}
    {#each order.pending as pending (pending.id)}
      {#if pending.stage !== 'executing' && pending.id !== current?.context.request}
        {@render entry(pending.actor, actionNames[pending.kind] + ' · ' + t('pending'),
          turn?.subsequent.some(s => s.request === pending.id) ? 'subsequent' : 'pending')}
      {/if}
    {/each}
    <div class="natural">
      {#each order.natural as group (group.actions[0]?.id)}
        {#each group.actions as row (row.id)}
          {@render entry(row.entity, '', '', group.remainingAV)}
        {/each}
      {/each}
    </div>
  </div>
</aside>
