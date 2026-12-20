<script lang="ts">
  import { t, states } from './messages.js';
  import type { BattleController } from './controller.svelte.js';
  import { skillIcon } from './art.js';
  import { playbackText as p } from './playback-messages.js';
  import { skillName, entityName } from './catalog.js';
  import Art from './Art.svelte';
  import Playback from './Playback.svelte';
  let { model }: { model: BattleController } = $props();
  const live = $derived(model.snapshot);
  const input = $derived(live.window);
  const actor = $derived(live.entities.find(e => e.definition.id === input?.actor));
  const steering = $derived(input?.aiOptions);
  const cast = $derived(model.currentNode?.skill);
  const castTargets = $derived(cast?.target ? [cast.target] : cast?.automatic ?? []);
  const identify = (id: string) => [model.name(id), model.marker(id)].filter(Boolean).join(' · ');
  const label = $derived(model.view === 'replay' ? p.readonly : model.view === 'history' ? '历史回看'
    : model.view === 'settlement' ? p.between : t('live'));
</script>

<section class="controls" aria-label={label}>
  <div class="battle-progress">
    <span>{t('points')}</span>
    <span class="pips" aria-hidden="true">
      {#each Array.from({length: Math.min(20, live.pointLimit)}).keys() as index (index)}<i class:on={index < live.points}></i>{/each}
    </span>
    <strong>{live.points} / {live.pointLimit}</strong>
  </div>
  {#if cast}
    <p class="cast-summary" data-skill-cast aria-label="当前技能目标">
      <strong>{identify(cast.actor)} · {cast.name} → {castTargets.length ? castTargets.map(identify).join('、') : '无主目标'}</strong>
      {#if cast.recipients.length}<small>效果对象 · {cast.recipients.map(identify).join('、')}</small>{/if}
    </p>
  {/if}
  {#if model.view === 'replay' && live.status !== 'running' && live.status !== 'waiting'}
    <div class="battle-input"><h3>{states[live.status]}</h3></div>
  {:else if model.view === 'settlement'}
    <div class="battle-input settlement-input" aria-live="polite">
      <small>{p.between}</small>
      <h3>{model.currentNode?.label}</h3>
    </div>
  {:else if model.view === 'live'}
    <div class="battle-input" aria-live="polite">
      {#if input}
        <h3>{input.kind === 'target' ? t('target') + ' · ' : ''}{input.label}</h3>
        <div class="choices" class:targets={input.kind === 'target'}>
          {#each input.options as option (input.id + '/' + option.id)}
            {@const skill = actor && (input.kind === 'skill' || input.kind === 'enemy')}
            {@const unit = input.kind === 'target' && live.entities.find(e => e.definition.id === option.id)}
            {@const label = skill && actor ? skillName(actor, option.id, option.label, model.enemyMonster(actor.definition.enemyOccurrence)) : unit ? entityName(unit) : option.label}
            {@const category = actor && skill && model.definition.profiles.find(p => p.id === actor.definition.profile)?.skills.find(s => s.id === option.id)?.category}
            <button disabled={!model.canOperate} class:gold={input.kind === 'postAction'} data-option={option.id}
              onclick={() => model.submit(input.id, option.id)}>
              {#if skill && actor}<span class="skill-icon"><Art src={input.kind === 'enemy' ? model.portrait(actor) : skillIcon(actor,option.id)} alt="" kind="skill"/></span>
              {:else if unit}<span class="skill-icon"><Art src={model.portrait(unit)} alt=""/></span>{/if}
              <span>
                {#if steering}<small>{steering.includes(option.id) ? t('ai') : t('manual')}</small>
                {:else if category === 'basic' || category === 'skill'}<small>{t(category)}</small>
                {:else if unit && model.markers.has(option.id)}<small>{model.marker(option.id)}</small>{/if}
                <span>{label}</span>
              </span>
            </button>
          {/each}
        </div>
      {:else if live.status !== 'running'}<h3>{states[live.status]}</h3>{/if}
      {#if model.ultimates.length}
        <div class="ultimates">
          {#each model.ultimates as option (option.actor + '/' + option.skill)}
            <button disabled={!model.canOperate} data-ultimate={option.actor} onclick={() => model.queue(option,input?.id)}>
              {input?.ultimate === 'interrupt' ? t('insert') : t('queued')} {option.label}
            </button>
          {/each}
        </div>
      {/if}
      {#if input?.kind === 'postAction' && live.actionOrder.pending.length}
        <small>{t('waiting')} · {live.actionOrder.pending.map(p => p.label).join('、')}</small>
      {/if}
    </div>
  {/if}
  {#if model.view === 'settlement' || model.view === 'live'}
    <div class="advance">
      {#if model.view === 'settlement'}
        <button disabled={model.loading} class="gold" onclick={() => model.advance()}>{p.settle} <span aria-hidden="true">▸</span></button>
      {:else}
        {#if !model.genericSession}
          <button title={t('next')} disabled={!model.canOperate || live.status !== 'running'} onclick={() => model.advance(true)}>▷ {t('step')}</button>
        {/if}
        {#if !input}
          {#if live.status === 'running'}
            <button disabled={!model.canOperate} class="gold" onclick={() => model.advance()}>{t('advance')} <span aria-hidden="true">▸▸</span></button>
          {:else}
            <button disabled={!model.canOperate} class="gold" onclick={() => model.restart()}>{t('restart')}</button>
          {/if}
        {:else}
          <label class="auto"><input type="checkbox" bind:checked={model.auto}/>{t('automatic')}</label>
        {/if}
      {/if}
    </div>
  {/if}
  <Playback {model}/>
</section>

<style>
  .cast-summary { display:grid; gap:.12rem; margin:.2rem 0; overflow-wrap:anywhere; color:#c8edf1; }
  .cast-summary small { color:var(--muted); }
  .settlement-input { display:grid; place-items:center; gap:.3rem; padding:.45rem 0; text-align:center; }
  .settlement-input small { color:var(--muted); letter-spacing:.03em; }
</style>
