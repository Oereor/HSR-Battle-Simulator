<script lang="ts">
  import type { BattleController } from './controller.svelte.js';
  import type { EntityState } from '../battle/types.js';
  import { t, elementNames } from './messages.js';
  import { elementIcon, effectIcon, skillIcon } from './art.js';
  import { describeEffect, entityName } from './catalog.js';
  import { actualAttackTargets, aggregatePlaybackDamage } from '../battle/playback.js';
  import { formatBattleNumber } from '../battle/presentation.js';
  import { playbackText as p } from './playback-messages.js';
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
  {@const hits = (model.hitCursor < 0 ? model.currentNode?.damage ?? [] : model.currentNode?.damage.slice(model.hitCursor, model.hitCursor + 1) ?? []).filter(hit => hit.target === id)}
  {@const attackHits = actualAttackTargets(hits)}
  {@const primary = attackHits.some(hit => hit.presentation?.primary === id)}
  {@const ready = model.canOperate && model.ultimates.find(option => option.actor === id)}
  {@const effects = model.inspections(id).effects.filter(e => e.visible !== false)}
  {@const burning = effects.some(e => e.key === 'complete-combustion')}
  {@const windowId = model.live.window?.id}
  <div class="combatant" data-entity={id} class:active={model.actor === id}
    class:target class:hit={attackHits.length > 0} class:primary class:fallen={unit.lifecycle === 'dead'} class:servant={!enemy && !!def.summoner} class:burning>
    <button class="battle-unit" aria-label={target ? t('aim',{name:identified}) : t('inspect',{name:identified})}
      onclick={() => target && windowId ? model.submit(windowId,id) : model.inspect(id)}>
      <span class="artwork">
        <Art src={model.portrait(unit,enemy)} fallback={model.portrait(unit)} alt=""/>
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
      {#if hits.length}
        <span class="damage-numbers">
          {#each aggregatePlaybackDamage(hits) as damage (damage.sequence)}
            <span data-element={damage.trueDamage ? 'true' : damage.element ?? 'unknown'}>
              {damage.trueDamage ? p.trueDamage : damage.element ? elementNames[damage.element] : p.untyped} {formatBattleNumber(damage.amount)}
            </span>
          {/each}
        </span>
      {/if}
      {#if effects.length}
        <span class="icons">
          {#each effects.slice(0, 5) as effect (effect.id)}
            {@const info = describeEffect(effect,model.snapshot,id,occurrence => model.enemyMonster(occurrence))}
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

<style>
  .combatant.hit { outline:1px solid #e8c97e; outline-offset:3px; border-radius:8px }
  .combatant.primary { outline:3px solid #ffe8a0; box-shadow:0 0 18px #f5cf7166 }
  .damage-numbers { display:flex; flex-wrap:wrap; justify-content:center; gap:.35rem; font-size:1rem; font-weight:800; padding:.25rem; background:#07101cbb }
  [data-element=physical] { color:#d6d6e5 } [data-element=fire] { color:#ff9478 } [data-element=ice] { color:#84d9ff }
  [data-element=thunder] { color:#d4a1ff } [data-element=wind] { color:#86dfbe } [data-element=quantum] { color:#a2a6ff }
  [data-element=imaginary] { color:#f3df87 } [data-element=true] { color:white }
</style>
