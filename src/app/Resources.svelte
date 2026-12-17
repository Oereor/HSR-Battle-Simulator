<script lang="ts">
  import type { BattleController } from './controller.svelte.js';
  import type { EntityState } from '../battle/types.js';
  import { formatBattleNumber as fmt, formatBattleToughness as toughness } from '../battle/presentation.js';
  import { elementNames, t } from './messages.js';
  import { elementIcon } from './art.js';
  import Art from './Art.svelte';
  let { model, unit, full = false }: { model: BattleController; unit: EntityState; full?: boolean } = $props();
  const def = $derived(unit.definition);
  const layer = $derived(unit.extraToughness);
  const implants = $derived(model.snapshot.modifiers.filter(m => m.holder === def.id && m.implant));
  const inspection = $derived(model.inspections(def.id));
  const resources = $derived(inspection.resources);
  const cap = $derived(resources.find(r => r.id === 'recoverable-hp'));
  const marker = $derived(inspection.recoveryMarker);
</script>

{#snippet gauge(label: string, value: number, max: number | undefined, color: string, format = fmt)}
  <span class="gauge {color}" title={label + ' ' + value + (max === undefined ? '' : ' / ' + max)}>
    <span><span>{label}</span> {format(value)}{max === undefined ? '' : ' / ' + format(max)}</span>
    {#if max !== undefined && max > 0}
      <span class="track"><i style:width={Math.min(100,Math.max(0,value/max*100)) + '%'}></i>
        {#if color === 'foe-hp'}
          {#if cap}<span class="blocked-hp" title={cap.name + ' ' + fmt(cap.value)} style:left={cap.value/max*100 + '%'}></span>{/if}
          {#if marker}
            <span class="recovery-marker" class:closed={!marker.available} style:left={marker.ratio*100 + '%'}
              title={t('recoveryThreshold') + ' ' + fmt(marker.ratio*100) + '%' + (marker.available ? '' : ' · ' + t('recoveryClosed'))}></span>
          {/if}
        {/if}
      </span>
    {/if}
  </span>
{/snippet}

<span class="resources" class:full>
  {#if def.weaknesses?.length || implants.length}
    <span class="weaknesses">
      {#if full}<small>{t('weakness')}</small>{/if}
      {#each def.weaknesses ?? [] as element (element)}
        <span title={elementNames[element]}><Art src={elementIcon(element)} alt={elementNames[element]}/></span>
        {#if full}<small>{elementNames[element]}</small>{/if}
      {/each}
      {#each implants as mod (mod.id)}
        {#if mod.implant}
          <span class="implant" title={t('implant') + ' · ' + model.name(mod.source)}>
            <Art src={elementIcon(mod.implant)} alt={t('implant') + ' ' + elementNames[mod.implant]}/>
          </span>
          {#if full}<small>{t('implant')} {elementNames[mod.implant]} · {model.name(mod.source)}</small>{/if}
        {/if}
      {/each}
    </span>
  {/if}
  {#if def.toughness}
    {@render gauge(t('toughness'),unit.toughness,def.toughness,'tough',toughness)}
    {#if layer}{@render gauge(t('virtual'),layer.remaining,layer.maximum,'virtual',toughness)}{/if}
  {/if}
  {#if !def.battleEvent}
    {@render gauge(full ? t('hp') : t('health'),unit.hp,unit.maxHp,def.team === 'enemy' ? 'foe-hp' : 'ally-hp')}
  {/if}
  {#if def.toughness && (unit.weaknessBroken || unit.toughnessLocked || full)}
    <span class="conditions">
      {unit.weaknessBroken ? t('broken') : full ? t('intact') : ''}
      {unit.toughnessLocked ? t('locked') : ''}
    </span>
  {/if}
  {#each resources as res (res.holder + '/' + res.id)}
    {#if full || (res.id !== 'energy-panel' && (res.id !== 'recoverable-hp' || def.team !== 'enemy'))}
      {@render gauge(res.name,res.value,res.max,res.id === 'energy' ? 'energy' : 'special')}
      {#if full && (res.holder !== def.id || res.description)}
        <small>{res.holder !== def.id ? model.name(res.holder) : ''} {res.description ?? ''}</small>
      {/if}
    {/if}
  {/each}
  {#if full && def.energyOwner === 'summoner' && def.summoner}
    <small>{t('sharedEnergy',{name:model.name(def.summoner)})}</small>
  {/if}
</span>
