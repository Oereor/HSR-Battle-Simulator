<script lang="ts">
  import type { BattleController } from './controller.svelte.js';
  import type { EntityState } from '../battle/types.js';
  import { t, elementNames, states } from './messages.js';
  import { elementIcon, effectIcon, skillIcon } from './art.js';
  import { describeEffect, entityName } from './catalog.js';
  import { actualAttackTargets, type PlaybackDamage } from '../battle/playback.js';
  import { formatBattleNumber } from '../battle/presentation.js';
  import { playbackText as p } from './playback-messages.js';
  import Resources from './Resources.svelte';
  import Art from './Art.svelte';
  import NodeDamage from './NodeDamage.svelte';
  import { groupObservedHits } from './observed-hits.js';
  let { model, showDamage }: { model: BattleController; showDamage: () => void } = $props();
  const byTarget = $derived(groupObservedHits(model.currentNode?.damage ?? [], hit => hit.target));
  const shown = $derived(new Set([...model.enemies, ...model.groups.flat()].map(unit => unit.definition.id)));
  const offField = $derived([...byTarget].filter(([id]) => !shown.has(id)));
  const enemyDepartures = $derived(offField.filter(([id]) => model.units.get(id)?.definition.team !== 'ally'));
  const allyDepartures = $derived(offField.filter(([id]) => model.units.get(id)?.definition.team === 'ally'));
  const totals = $derived(model.currentNode?.totals);
  const cast = $derived(model.currentNode?.skill);
  const castTargets = $derived(new Set(cast?.target ? [cast.target, ...cast.automatic] : cast?.automatic));
  const recipients = $derived(new Set(cast?.recipients));
  const scoreSides = $derived(totals ? Object.values(totals).filter(Boolean).length : 0);
  const outcome = $derived(model.snapshot.gameTimer?.expired ? '战斗失败 · 游戏内时限耗尽' :
    model.snapshot.status === 'victory' || model.snapshot.status === 'defeat' ||
      model.snapshot.status === 'scenarioCompleted' ? states[model.snapshot.status] : undefined);
</script>

{#snippet damageFigures(id: string, hits: readonly PlaybackDamage[])}
  <span class="damage-numbers" data-damage-target={id}>
    {#each groupObservedHits(hits, hit => JSON.stringify([hit.side, hit.element, hit.trueDamage])) as [key, group] (key)}
      {@const first = group[0]!}
      <span data-element={first.trueDamage ? 'true' : first.element ?? 'unknown'}
        title={first.trueDamage ? p.trueDamage : first.element ? elementNames[first.element] : p.untyped}>
        {#if first.trueDamage}<small>{p.trueDamage}</small>{/if}
        <b>{formatBattleNumber(group.reduce((amount, hit) => amount + hit.amount, 0))}</b>
      </span>
    {/each}
  </span>
{/snippet}

{#snippet departures(rows: readonly (readonly [string, readonly PlaybackDamage[]])[])}
  {#if rows.length}
    <div class="departures" role="group" aria-label={p.departed}>
      {#each rows as [id, hits] (id)}
        <span class="departure"><small>{model.name(id) === id ? '离场单位' : model.name(id)} · 离场</small>
          {@render damageFigures(id, hits)}
        </span>
      {/each}
    </div>
  {/if}
{/snippet}

{#snippet unitCard(unit: EntityState, enemy: boolean)}
  {@const def = unit.definition}
  {@const id = def.id}
  {@const phase = def.hpOwner ? model.units.get(def.hpOwner)?.phase : unit.phase}
  {@const name = entityName(unit)}
  {@const identified = [name,model.marker(id)].filter(Boolean).join(' · ')}
  {@const target = model.targets.has(id)}
  {@const skillTarget = castTargets.has(id)}
  {@const effectRecipient = recipients.has(id)}
  {@const hits = byTarget.get(id) ?? []}
  {@const attackHits = actualAttackTargets(hits)}
  {@const primary = attackHits.some(hit => hit.presentation?.primary === id)}
  {@const role = primary ? 'primary' : attackHits.some(hit => hit.presentation?.primary) ? 'secondary' : attackHits.length ? 'recipient' : undefined}
  {@const focused = model.currentNode?.damage[model.hitCursor]?.target === id}
  {@const ready = model.canOperate && model.ultimates.find(option => option.actor === id)}
  {@const effects = model.inspections(id).effects.filter(e => e.visible !== false)}
  {@const burning = effects.some(e => e.key === 'complete-combustion')}
  {@const windowId = model.live.window?.id}
  <div class="combatant" data-entity={id} data-hit-role={role} data-target-preview={target || undefined}
    data-skill-target={skillTarget || undefined} data-effect-recipient={effectRecipient || undefined} class:active={model.actor === id}
    class:target class:hit={!!role} class:primary-hit={primary} class:focused-hit={focused} class:fallen={unit.lifecycle === 'dead'} class:servant={!enemy && !!def.summoner} class:burning>
    <button class="battle-unit" aria-label={target ? t('aim',{name:identified}) : t('inspect',{name:identified})}
      aria-describedby={hits.length || target || skillTarget || effectRecipient ? 'unit-feedback-' + id : undefined}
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
        {#if unit.temporaryDepartures}<small>{t('temporarilyAbsent')}</small>{/if}
        {#if burning}<small>{t('burning')}</small>{/if}
      </span>
      <Resources {model} {unit}/>
      {#if hits.length || target || skillTarget || effectRecipient}
        <span class="unit-feedback" id={'unit-feedback-' + id}>
          {#if target}<small class="preview-label">{p.preview}</small>{/if}
          {#if skillTarget}
            <small class="skill-target-label">{cast?.chosen && cast.target === id ? '所选目标' : '自动目标'}</small>
          {:else if effectRecipient && !role}<small class="effect-recipient-label">效果对象</small>{/if}
          {#if role}<small class="hit-label">{p[role]}</small>{/if}
          {#if hits.length}{@render damageFigures(id,hits)}{/if}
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

<section class="enemy-field" aria-label={t('enemies')} class:many={model.enemies.length > 3}
  class:reserve-score={scoreSides > 1 || (scoreSides > 0 && model.enemies.length >= 3)}
  class:has-score={scoreSides > 0} class:enemy-departures={enemyDepartures.length > 0}>
  <div class="orbit" aria-hidden="true"></div>
  <NodeDamage {model} explain={showDamage}/>
  {#each model.enemies as enemy (enemy.definition.id)}
    {@render unitCard(enemy,true)}
  {:else}
    {#if outcome}<h2 class="field-outcome">{outcome}</h2>{:else}<p>{t('empty')}</p>{/if}
  {/each}
  {@render departures(enemyDepartures)}
</section>
<section class="squad" aria-label={t('team')}>
  {#each model.groups as group (group[0]?.definition.id)}
    <div class="pair">
      {#each group as ally (ally.definition.id)}
        {@render unitCard(ally,false)}
      {/each}
    </div>
  {/each}
  {@render departures(allyDepartures)}
</section>

<style>
  .combatant.hit .battle-unit { border-color:#dabe7954; }
  .combatant.primary-hit .battle-unit { border-color:#f8d07f; box-shadow:inset 0 0 0 1px #f8d07f45; background:#dabe7912; }
  .combatant.focused-hit .battle-unit { outline:2px solid #f7e1a7; outline-offset:-2px; }
  .combatant[data-skill-target]:not(.hit) .battle-unit { box-shadow:inset 0 0 0 2px #a6d6e1a0; }
  .unit-feedback, .damage-numbers { display:flex; flex-wrap:wrap; justify-content:center; align-items:center; gap:.22rem .35rem; }
  .unit-feedback { align-self:center; max-width:100%; }
  .damage-numbers { font-size:clamp(.83rem,1.55vw,1.13rem); font-weight:800; font-variant-numeric:tabular-nums; }
  .damage-numbers > span { display:inline-flex; align-items:center; gap:.08rem; line-height:1.05; padding:.18rem .29rem; border-radius:.3rem; background:#0a1325df; }
  .damage-numbers small { color:inherit; font-size:.6em; }
  .preview-label, .hit-label, .skill-target-label, .effect-recipient-label { padding:.1rem .31rem; font-size:.66rem; border-radius:.25rem; }
  .preview-label { border:1px dashed #91c8ef; color:#b9e5ff; }
  .skill-target-label { border:1px solid #9ccbd4; color:#c8edf1; }
  .effect-recipient-label { color:#c8edf1; }
  .hit-label { border:1px solid #dabe797b; color:#f0d59a; background:#352d267d; }
  .primary-hit .hit-label { border-color:#f6d38a; color:#241c12; background:#f6d38a; font-weight:750; }
  .squad .unit-feedback { grid-column:1/-1; }
  .departures { display:flex; flex:1 0 100%; justify-content:center; flex-wrap:wrap; gap:.3rem; }
  .enemy-field.enemy-departures { padding-bottom:2.3rem; }
  .enemy-field .departures { position:absolute; inset:auto .4rem .32rem; }
  .departure { display:inline-flex; align-items:center; gap:.38rem; background:#0b1426e5; border:1px solid var(--line); border-radius:.35rem; padding:.13rem .35rem; }
  .departure small { color:var(--muted); }
  .enemy-field.reserve-score { padding-top:6rem; }
  .field-outcome { align-self:center; padding-bottom:1em; font-size:clamp(1.65rem,4vw,3.1rem); color:var(--gold); text-shadow:0 3px 18px #0a101c; }
  @media(max-width:1250px) { .enemy-field.has-score { padding-top:5.65rem; } }
  @media(max-width:700px) { .enemy-field.has-score { padding-top:4.6rem; } }
  [data-element=physical] { color:#d6d6e5 } [data-element=fire] { color:#ff9478 } [data-element=ice] { color:#84d9ff }
  [data-element=thunder] { color:#d4a1ff } [data-element=wind] { color:#86dfbe } [data-element=quantum] { color:#a2a6ff }
  [data-element=imaginary] { color:#f3df87 } [data-element=true] { color:white }
</style>
