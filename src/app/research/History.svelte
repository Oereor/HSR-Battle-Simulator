<script lang="ts">
  import { tick } from 'svelte';
  import type { ActionHistoryRow, ActionKind, TraceEntry } from '../../battle/types.js';
  import { formatBattleNumber as format, formatBattlePercent as percent } from '../../battle/presentation.js';
  import { actionNames, checkpointNames, formatAV } from '../messages.js';
  import type { BattleController } from '../controller.svelte.js';
  import { messages as m, stages } from './messages.js';

  let { model, actions, row, history, showTrace, filters = $bindable() }: {
    model: BattleController;
    actions: readonly ActionHistoryRow[];
    row: ActionHistoryRow | undefined;
    history: readonly TraceEntry[];
    showTrace: (sequence: number) => void;
    filters: { actor: string; random: boolean; kinds: string[] };
  } = $props();
  let table: HTMLDivElement;
  let checkpoint = $derived(model.checkpoint);
  let order = $derived(model.snapshot.actionOrder);
  let checkpoints = $derived.by(() => {
    void model.epoch;
    const limit = model.view === 'settlement' ? checkpoint?.trace : undefined;
    return model.battle.inspectionCheckpoints().filter(point => limit === undefined || point.trace <= limit).toReversed();
  });
  const kinds = Object.keys(actionNames) as ActionKind[];
  let actorIds = $derived([...new Set([...model.snapshot.entities.map(e => e.definition.id),
    ...actions.flatMap(a => a.context.actor ? [a.context.actor] : [])])]);
  let actor = $derived(actorIds.includes(filters.actor) ? filters.actor : '');
  let visible = $derived(actions.filter(a => filters.kinds.includes(a.kind) && (!actor || a.context.actor === actor)
    && (!filters.random || a.randomCount > 0)));
  let decisions = $derived(history.filter(e => ['decision', 'choice', 'continue', 'ultimateIntent'].includes(e.kind)));
  let context = $derived(checkpoint?.snapshot.window?.context ?? row?.context);
  let relations = $derived(order.natural.flatMap(group => group.relations.map(({ before, after }) => ({
    before: group.actions.find(a => a.id === before)!.entity, after: group.actions.find(a => a.id === after)!.entity,
  }))));

  function decision(event: TraceEntry) {
    const item = event.detail as { selected?: string; distribution?: readonly { id: string; label: string; probability: number }[] };
    return {
      label: item.distribution?.find(option => option.id === item.selected)?.label ?? item.selected ?? m.queued,
      candidates: item.distribution?.map(option => option.label + ' ' + percent(option.probability)).join(' / ') ?? '—',
    };
  }

  async function latest() {
    filters.actor = '';
    filters.random = false;
    filters.kinds = [...kinds];
    model.selectHistory(actions.at(-1)?.id);
    await tick();
    table?.querySelector('[aria-pressed="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }
</script>

<div class="research-controls">
  <label>{m.actor}
    <select aria-label={m.actor} value={actor} onchange={e => { filters.actor = e.currentTarget.value; }}>
      <option value="">{m.all}</option>
      {#each actorIds as id (id)}
        {@const name = model.name(id)}
        <option value={id}>{name}{actorIds.some(other => other !== id && model.name(other) === name) ? ' · ' + id : ''}</option>
      {/each}
    </select>
  </label>
  <label class="wide">{m.checkpoint}
    <select aria-label={m.checkpoint} value={model.explicitCheckpoint ? checkpoint?.id : ''} onchange={e => {
      const cp = checkpoints.find(c => c.id === e.currentTarget.value);
      model.selectHistory(cp?.action ?? model.actionId, cp?.id);
    }}>
      <option value="">{m.followAction}</option>
      {#each checkpoints as cp (cp.id)}
        <option value={cp.id}>#{cp.trace} · {cp.window?.label ?? checkpointNames[cp.boundary]} · AV {formatAV(cp.av)}</option>
      {/each}
    </select>
  </label>
  <button onclick={latest}>{m.latest}</button>
</div>
<div class="toggles">
  {#each kinds as kind (kind)}
    <label><input type="checkbox" value={kind} bind:group={filters.kinds} />{actionNames[kind]}</label>
  {/each}
  <label><input type="checkbox" bind:checked={filters.random} />{m.randomOnly}</label>
</div>
<div class="columns">
  <section class="battle-history" aria-label={m.history}>
    <div class="scroll" bind:this={table}>
      <table>
        <thead><tr><th>#</th><th>{m.av}</th><th>{m.delta}</th><th>{m.type}</th><th>{m.performer}</th><th>{m.action}</th><th>{m.damage}</th></tr></thead>
        <tbody>
          {#each visible as action (action.id)}
            <tr data-selected={row?.id === action.id}>
              <td>{action.number}</td>
              <td title={String(action.av)}>{formatAV(action.av)}</td>
              <td title={String(action.deltaAV)}>+{formatAV(action.deltaAV)}</td>
              <td><span class="badge" data-kind={action.kind}>{actionNames[action.kind]}</span></td>
              <td>{action.context.actor ? model.name(action.context.actor) : m.system}
                {#if action.randomCount}<small>{m.random(action.randomCount)}</small>{/if}
              </td>
              <td><button class="battle-row-action" aria-pressed={row?.id === action.id}
                onclick={() => model.selectHistory(action.id)}>{action.label}</button></td>
              <td title={String(action.damage)}>{action.damage ? format(action.damage) : '—'}</td>
            </tr>
          {/each}
        </tbody>
      </table>
      {#if !visible.length}<p>{m.noAction}</p>{/if}
    </div>
  </section>
  <section class="scroll">
    {#if row}
      <h3>{row.label}</h3>
      {#if checkpoint?.boundary !== 'input'}
        {#if row.targets.length}
          <table>
            <thead><tr><th>{m.target}</th><th>{m.damage}</th></tr></thead>
            <tbody>
              {#each row.targets as target (target.entity)}
                <tr><td>{model.name(target.entity)}</td><td title={String(target.damage)}>{format(target.damage)}</td></tr>
              {/each}
              <tr><td>{m.total}</td><td title={String(row.damage)}><strong>{format(row.damage)}</strong></td></tr>
            </tbody>
          </table>
          <button class="damage-link" onclick={() => { model.tab = 'damage'; }}>{m.inspectAttacks}</button>
        {/if}
        {#if row.continuations.length}<details><summary>{m.resumed}</summary><pre>{JSON.stringify(row.continuations, null, 2)}</pre></details>{/if}
        {#if row.resourceChanges.length}<details><summary>{m.changes}</summary><pre>{JSON.stringify(row.resourceChanges, null, 2)}</pre></details>{/if}
      {/if}
    {/if}
    {#if context}<details><summary>{m.context}</summary><pre>{JSON.stringify(context, null, 2)}</pre></details>{/if}
    <details>
      <summary>{m.scheduler}</summary>
      {#if order.pending.length}
        <h3>{m.requests}</h3>
        <table>
          <thead><tr><th>{m.performer}</th><th>{m.request}</th><th>{m.stage}</th></tr></thead>
          <tbody>
            {#each order.pending as request (request.id)}
              {@const stage = request.waiting ?? request.stage}
              <tr><td>{model.name(request.actor)}</td>
                <td><details><summary>{request.label}</summary><pre>{JSON.stringify(request, null, 2)}</pre></details></td>
                <td>{request.runnable ? m.runnable : stages[stage] ?? stage}</td></tr>
            {/each}
          </tbody>
        </table>
      {/if}
      <table>
        <thead><tr><th>{m.unit}</th><th>{m.remaining}</th><th>{m.speed}</th><th>{m.eligible}</th></tr></thead>
        <tbody>
          {#each order.natural as group (group.actions[0]!.id)}
            {#each group.actions as entry (entry.id)}
              <tr><td>{model.name(entry.entity)}</td>
                <td title={String(group.remainingAV)}>{formatAV(group.remainingAV)}</td>
                <td title={String(entry.effectiveSpeed)}>{formatAV(entry.effectiveSpeed)}</td>
                <td>{entry.eligible ? m.available : m.locked}</td></tr>
            {/each}
          {/each}
        </tbody>
      </table>
      {#if relations.length}
        <table>
          <thead><tr><th>{m.first}</th><th>{m.second}</th></tr></thead>
          <tbody>
            {#each relations as relation (relation)}
              <tr><td>{model.name(relation.before)}</td><td>{model.name(relation.after)}</td></tr>
            {/each}
          </tbody>
        </table>
      {/if}
      <details><summary>{m.order}</summary><pre>{JSON.stringify(order, null, 2)}</pre></details>
      <details><summary>{m.frames}</summary><pre>{JSON.stringify(model.snapshot.frames, null, 2)}</pre></details>
      {#if checkpoint && !model.genericSession}<details><summary>{m.liveFrames}</summary><pre>{JSON.stringify(model.live.frames, null, 2)}</pre></details>{/if}
    </details>
    {#if decisions.length}
      <h3 class="choices">{m.decisions}</h3>
      <table>
        <thead><tr><th>{m.node}</th><th>{m.result}</th><th>{m.candidates}</th></tr></thead>
        <tbody>
          {#each decisions as item (item.sequence)}
            {@const choice = decision(item)}
            <tr><td><button onclick={() => showTrace(item.sequence)}>#{item.sequence} · {item.label}</button></td>
              <td>{choice.label}</td><td>{choice.candidates}</td></tr>
          {/each}
        </tbody>
      </table>
    {/if}
  </section>
</div>

<style>
  .toggles { display: flex; flex-wrap: wrap; gap: .6rem 1rem; margin: 1rem 0; }
  .toggles label { display: flex; align-items: center; cursor: pointer; }
  .toggles input { width: 1rem; margin: 0; accent-color: var(--gold); }
  .battle-history tr[data-selected=true] { background: #ceb67e20; }
  .battle-history tbody tr { position: relative; }
  .battle-history .battle-row-action::after { position: absolute; content: ""; inset: 0; }
  .battle-history tbody tr:hover { background: #b5dcff14; }
  .battle-history td { white-space: nowrap; }
  .badge { font-size: .8rem; color: #9ed8f1; }
  [data-kind=ultimate], .battle-history [aria-pressed=true] { color: var(--gold); }
  [data-kind=followUp], [data-kind=extra] { color: #bbafff; }
  small { display: block; color: var(--muted); }
  .battle-history .battle-row-action { text-align: left; white-space: normal; width: 100%; min-width: 7rem; border: 0; color: inherit; background: transparent; padding: 0; }
  .battle-history .battle-row-action:hover { text-decoration: underline; }
  .damage-link, .choices { margin-top: .6rem; }
</style>
