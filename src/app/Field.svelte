<script lang="ts">
  import type { BattleController } from './controller.svelte.js';
  import type { EntityState } from '../battle/types.js';
  import { t, elementNames } from './messages.js';
  import { elementIcon, portrait, effectIcon, skillIcon } from './art.js';
  import { describeEffect, entityName } from './catalog.js';
  import Resources from './Resources.svelte';
  import Art from './Art.svelte';
  let { model }: { model: BattleController } = $props();
</script>

{#snippet unitCard(unit: EntityState, enemy: boolean)}
  {@const def = unit.definition}
  {@const id = def.id}
  {@const phase = def.hpOwner ? model.units.get(def.hpOwner)?.phase : unit.phase}
  {@const name = entityName(unit)}
  {@const identified = [name,model.marker(id)].filter(Boolean).join(' · ')}
  {@const target = model.targets.has(id)}
  {@const ready = !model.checkpoint && model.ultimates.find(option => option.actor === id)}
  {@const effects = model.inspections(id).effects.filter(e => e.visible !== false)}
  {@const burning = effects.some(e => e.key === 'complete-combustion')}
  {@const windowId = model.live.window?.id}
  <div class="combatant" data-entity={id} class:active={model.actor === id}
    class:target class:fallen={unit.lifecycle === 'dead'} class:servant={!enemy && !!def.summoner} class:burning>
    <button class="battle-unit" aria-label={target ? t('aim',{name:identified}) : t('inspect',{name:identified})}
      onclick={() => target && windowId ? model.submit(windowId,id) : model.inspect(id)}>
      <span class="artwork">
        <Art src={portrait(unit,enemy)} fallback={portrait(unit)} alt=""/>
        {#if target}<span class="reticle" aria-hidden="true"></span>{/if}
      </span>
      <span class="identity">
        {#if def.element}<span class="element"><Art src={elementIcon(def.element)} alt={elementNames[def.element]}/></span>{/if}
        <strong>{name}</strong>
        {#if model.marker(id)}<small>{model.marker(id)}</small>{/if}
        {#if enemy}<small>Lv.{def.level}</small>{/if}
        {#if phase !== undefined}<small>{t('phase',{phase})}</small>{/if}
        {#if unit.lifecycle === 'limbo'}<small>{t('awaitingPhase')}</small>{/if}
        {#if burning}<small>{t('burning')}</small>{/if}
      </span>
      <Resources {model} {unit}/>
      {#if effects.length}
        <span class="icons">
          {#each effects.slice(0, 5) as effect (effect.id)}
            {@const info = describeEffect(effect,model.snapshot,id)}
            <span class={effect.kind} title={info.name + ' · ' + info.description}>
              <Art src={effectIcon(info.iconPath, effect.values?.length === 1 ? effect.values[0]?.label : undefined)}
                alt={info.name} kind={effect.kind}/>
            </span>
          {/each}
          {#if effects.length > 5}<small>+{effects.length - 5}</small>{/if}
        </span>
      {/if}
    </button>
    <button class="info" aria-label={t('details') + ' · ' + identified} title={t('inspect',{name:identified})}
      onclick={() => model.inspect(id)}>i</button>
    {#if ready}
      <button class="ultimate" aria-label={t('queued') + ' ' + ready.label} title={ready.label}
        onclick={() => model.queue(ready,windowId)}>
        <Art src={skillIcon(unit,ready.skill)} alt={t('ready')} kind="skill"/>
      </button>
    {/if}
  </div>
{/snippet}

<section class="enemy-field" aria-label={t('enemies')} class:many={model.enemies.length > 3}>
  <div class="orbit" aria-hidden="true"></div>
  {#each model.enemies as enemy (enemy.definition.id)}
    {@render unitCard(enemy,true)}
  {:else}
    <p>{t('empty')}</p>
  {/each}
</section>
<section class="squad" aria-label={t('team')}>
  {#each model.groups as group (group[0]?.definition.id)}
    <div class="pair">
      {#each group as ally (ally.definition.id)}
        {@render unitCard(ally,false)}
      {/each}
    </div>
  {/each}
</section>
