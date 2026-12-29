<script lang="ts">
  import { onMount } from 'svelte';
  import type { BattleController } from './controller.svelte.js';
  import type { EntityState } from '../battle/types.js';
  import { formatBattlePercent, formatBattleNumber } from '../battle/presentation.js';
  import { t, formatAV, effectNames, statNames, elementNames } from './messages.js';
  import { elementIcon, effectIcon, pathIcon } from './art.js';
  import { describeEffect, entityName } from './catalog.js';
  import Art from './Art.svelte';
  import Resources from './Resources.svelte';
  import Attributes from './Attributes.svelte';

  let { model }: { model: BattleController } = $props();
  const subject = $derived(model.inspections(model.selectedId!));
  const unit = $derived(subject.entity);
  const def = $derived(unit.definition);
  const phase = $derived(def.hpOwner ? model.units.get(def.hpOwner)?.phase : unit.phase);
  const visible = $derived(subject.effects.filter(e => e.visible !== false));
  const hidden = $derived(subject.effects.filter(e => e.visible === false));
  const groups = $derived(Object.entries(effectNames).map(([kind,label]) =>
    ({ label, rows:visible.filter(e => e.kind === kind) })));
  let dialog: HTMLDialogElement;
  onMount(() => {
    dialog.showModal?.();
    return () => dialog.close?.();
  });
  function identified(id: string) {
    return [model.name(id), model.marker(id)].filter(Boolean).join(' · ');
  }
  function label(unit: EntityState) {
    const id = unit.definition.id;
    const name = entityName(unit);
    const ambiguous = unit.definition.summoner || model.snapshot.entities.some(e => e.definition.id !== id && entityName(e) === name);
    return name + (ambiguous ? ' · ' + id : '') + (unit.lifecycle === 'departed' ? ' · ' + t('gone') :
      unit.lifecycle === 'dead' ? ' · ' + t('dead') : unit.lifecycle === 'limbo' ? ' · ' + t('awaitingPhase') :
        unit.temporaryDepartures ? ' · ' + t('temporarilyAbsent') : '');
  }
</script>

<dialog class="battle-inspect" aria-label={t('details')} bind:this={dialog} oncancel={() => model.drawer = false}
  onpointerdown={e => { if (e.clientX < dialog.getBoundingClientRect().left) model.drawer = false; }}>
  <header>
    <select aria-label={t('selector')} value={model.selectedId} onchange={e => model.inspect(e.currentTarget.value)}>
      {#each model.snapshot.entities as other (other.definition.id)}
        <option value={other.definition.id}>{label(other)}</option>
      {/each}
    </select>
    <button aria-label={t('close')} onclick={() => model.drawer = false}>×</button>
  </header>
  {#key def.id}
    {#if model.view === 'history'}<p class="warning" title={String(model.snapshot.av)}>{t('historical')} · AV {formatAV(model.snapshot.av)}</p>{/if}
    <div class="profile">
      <div class="headshot"><Art src={model.portrait(unit)} alt=""/></div>
      <div>
        <h2>{entityName(unit)} <small>Lv.{def.level}</small>
          {#if def.element}<span class="element"><Art src={elementIcon(def.element)} alt={elementNames[def.element]}/></span>{/if}
          {#if def.path}<span class="element"><Art src={pathIcon(def.path)} alt={def.path}/></span>{/if}
        </h2>
        {#if def.summoner}
          <small>{def.battleEvent || def.team === 'enemy' ? t('summoner') : t('owner')} · {model.name(def.summoner)}</small>
        {/if}
        {#if unit.actionAssociation}<small>{t('actionAssociation')} · {model.name(unit.actionAssociation)}</small>{/if}
        {#if unit.temporaryDepartures}<small>{t('temporarilyAbsent')}</small>{/if}
        {#if def.natural === false}<small>{t('noNaturalTurn')}</small>{/if}
        {#if def.hpOwner}
          <small>{t('hpOwner')} · {model.name(def.hpOwner)}</small>
        {/if}
        {#if phase !== undefined}<small>{t('phase',{phase})}</small>{/if}
        <Resources {unit} {model} full/>
      </div>
    </div>
    {#if !def.battleEvent}<Attributes {subject}/>{/if}
    <section class="battle-target-effects">
      <h2>{t('effects')} <small>{visible.length}</small></h2>
      {#each groups as group (group.label)}
        {#if group.rows.length}
          <h4>{group.label}</h4>
          {#each group.rows as effect (effect.id)}
            {@const info = describeEffect(effect,model.snapshot,def.id,occurrence => model.enemyMonster(occurrence))}
            {@const life = effect.lifetime}
            <details class="effect">
              <summary>
                <span class="effect-icon {effect.kind}">
                  <Art src={effectIcon(info.iconPath,effect.values?.length === 1 ? effect.values[0]?.label : undefined)} kind={effect.kind} alt=""/>
                </span>
                <span class="explanation">
                  <span class="effect-heading"><b>{info.name}</b>
                    {#if effect.stacks !== undefined}<small>{t('stacks',{stacks:effect.stacks})}</small>{/if}
                    {#if life && life.entity === def.id && effect.holder === def.id}
                      <small>{t('turns',{turns:life.turns})}</small>
                    {/if}
                  </span>
                  <span>{info.description}</span>
                </span>
              </summary>
              <div class="terms">
                {#if effect.dispellable === false}<p>{t('permanent')}</p>{/if}
                <p>{t('source')} · {identified(effect.source)}　{t('holder')} · {identified(effect.holder)}</p>
                <p>{t('recipients')} · {effect.recipients.map(identified).join('、')}</p>
                {#if life}<p>{t('clock')} · {identified(life.entity)} · {life.boundary === 'start' ? t('begin') : t('end')} · {t('remaining',{turns:life.turns})}</p>{/if}
                {#if effect.parent}<p>{t('parent')} · {effect.parent}</p>{/if}
                {#each effect.values ?? [] as term, i (i)}
                  <p>{t('actual')} · {statNames[term.label] ?? term.label} {term.format === 'percent' ? formatBattlePercent(term.value) : formatBattleNumber(term.value)}</p>
                {/each}
                <pre>{JSON.stringify({ statusId:info.statusId, ...effect },null,2)}</pre>
              </div>
            </details>
          {/each}
        {/if}
      {/each}
      {#if !visible.length}<p>{t('none')}</p>{/if}
    </section>
    <details class="diagnostics"><summary>{t('diagnostics')}</summary>
      {#if hidden.length}<details><summary>{t('internal')}</summary><pre>{JSON.stringify(hidden,null,2)}</pre></details>{/if}
      <pre>{JSON.stringify(unit,null,2)}</pre>
    </details>
  {/key}
</dialog>
