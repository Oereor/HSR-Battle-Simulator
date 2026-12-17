<script lang="ts">
  import { formatEstimate, formatBattleNumber as format, formatBattlePercent as percent,
    formatBattleToughness as toughness } from '../../battle/presentation.js';
  import type { BattleDamageTrace, Fact, TraceEntry } from '../../battle/types.js';
  import type { BattleController } from '../controller.svelte.js';
  import { actionNames, formatAV, formatStat, statNames } from '../messages.js';
  import { messages as m, skillCategories } from './messages.js';
  import { factors, hitLabel } from './damage.js';

  let { event, model, history }: { event: TraceEntry; model: BattleController; history: readonly TraceEntry[] } = $props();
  let damage = $derived(event.kind === 'damage' ? event.detail as BattleDamageTrace : undefined);
  // Read only published facts within the selected history. An open attack may not have a closing fact yet.
  const facts = $derived(history.filter(e => e.kind === 'event' && e.context?.action === event.context?.action)
    .map(e => e.detail as Fact));
  const cast = $derived(facts.find(f => f.kind === 'skillStarted' && f.skill === event.context?.skill));
  const hit = $derived(facts.find(f => f.kind === 'damage' && f.damageId === damage?.id));
  const attack = $derived(facts.find(f => f.kind === 'attackEnded' && f.attack === hit?.attack));
  const decimals = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 6 });
</script>

<section class="battle-trace-detail">
  <h3>#{event.sequence} · {event.label}</h3>
  <p>{m.revision} {event.revision} · <span title={String(event.av)}>AV {formatAV(event.av)}</span> · {m.cause} {event.cause}</p>
  {#if damage}
    {#if hit}
      <p>
        {#if event.context?.actionKind}{actionNames[event.context.actionKind]}{/if}
        {#if cast?.category} · {m.cast} {cast.skillName ?? cast.skill}（{skillCategories[cast.category]}）{/if}
        {#if attack?.category} · {m.attackType} {skillCategories[attack.category]}{/if}
        {#if hit.category} · {m.damageType} {skillCategories[hit.category]}{/if}
      </p>
    {/if}
    {#if damage.kind === 'regular' && damage.estimate}<p>{formatEstimate(damage.estimate)}</p>{/if}
    <p>{model.name(damage.actor)} → {model.name(damage.target)} · {hitLabel(damage)}
      {#if damage.kind === 'super-break'}
        · {model.name(damage.provider)} · {damage.conversion} · {percent(damage.result.conversionMultiplier)}
        · {m.toughness} {toughness(damage.result.eligibleToughnessReduction)}
      {:else if damage.kind === 'break'}
        · {m.origin} {damage.origin.cause}{damage.modifier ? ' · ' + m.status + ' ' + damage.modifier : ''}
      {/if} · {damage.id}</p>
    <div class="columns">
      <div>
        <table>
          <thead><tr><th>{m.theory}</th><th>{m.hpChange}</th><th>{m.toughnessChange}</th></tr></thead>
          <tbody>
            <tr><td title={String(damage.result.damage)}><strong>{format(damage.result.damage)}</strong></td>
              <td>{format(damage.hpBefore)} → {format(damage.hpAfter)}</td>
              <td>{toughness(damage.toughnessBefore)} → {toughness(damage.toughnessAfter)}</td></tr>
          </tbody>
        </table>
        {#if damage.creditedDamage !== undefined}
          <p>{m.damage} · {format(damage.creditedDamage)}</p>
        {/if}
        <dl>
          <div><dt>{m.base}</dt><dd>{decimals.format(damage.kind === 'regular' ? damage.result.base.damage : damage.result.baseDamage)}</dd></div>
          {#each factors(damage) as [label, multiplier] (label)}
            <div><dt>{label}</dt><dd title={String(multiplier)}>×{decimals.format(multiplier)}</dd></div>
          {/each}
        </dl>
        <details><summary>{m.factors}</summary><pre>{JSON.stringify(damage.result, null, 2)}</pre></details>
      </div>
      <div>
        {#if damage.kind === 'super-break'}
          <details><summary>{m.conversions}</summary><pre>{JSON.stringify({
            attack: damage.attack, scope: damage.scope, coefficient: damage.coefficient, records: damage.records,
          }, null, 2)}</pre></details>
        {:else if (damage.kind === 'regular' || damage.kind === 'elation') && damage.toughness.base > 0}
          {@const raw = damage.toughness}
          <table>
            <thead><tr><th>{m.baseToughness}</th><th>{m.potential}</th><th>{m.applied}</th></tr></thead>
            <tbody><tr><td>{toughness(raw.base)}</td><td>{toughness(raw.potential)}</td>
              <td>{toughness(raw.applied + raw.extraApplied)}</td></tr></tbody>
          </table>
          <details><summary>{m.details}</summary><pre>{JSON.stringify(raw, null, 2)}</pre></details>
        {/if}
        <details>
          <summary>{m.reads} · {damage.reads.length}</summary>
          {#each damage.reads as read, i (i)}
            <details>
              <summary>{model.name(read.ref.entity)} · {statNames[read.ref.stat] ?? read.ref.stat} · {read.ref.view} · {formatStat(read.ref.stat, read.value)}</summary>
              <pre>{JSON.stringify(read, null, 2)}</pre>
            </details>
          {/each}
        </details>
      </div>
    </div>
  {/if}
  <details open={!damage}><summary>{m.raw}</summary><pre>{JSON.stringify(event, null, 2)}</pre></details>
</section>

<style>
  p { color: var(--muted); }
  strong { font-size: 1.2rem; }
  dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr)); gap: .55rem 1.3rem; }
  dl > div { display: flex; justify-content: space-between; gap: .3rem; padding: .4rem 0; border-bottom: 1px solid var(--line); }
  dt { color: var(--muted); }
  dd { color: #b6e0ff; }
</style>
