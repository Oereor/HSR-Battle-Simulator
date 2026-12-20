<script lang="ts">
  import type { BattleController } from '../controller.svelte.js';
  import { actionNames, checkpointNames, formatAV, waveLabel } from '../messages.js';
  import { messages as m, metrics, eventNames } from './messages.js';
  import { observation, readExchange, sameReading, type Observation, type Metric } from './exchange.js';
  import { projectActionHistory } from '../../battle/presentation.js';
  import { parsePortableReplay } from '../../battle/portable-replay.js';
  import { formatOperationAxis } from '../../battle/operation-axis.js';
  import { playbackText as p } from '../playback-messages.js';
  import History from './History.svelte';
  import Damage from './Damage.svelte';
  import Trace from './Trace.svelte';

  let { model }: { model: BattleController } = $props();
  let checkpoint = $derived(model.checkpoint);
  let traceLimit = $derived(checkpoint && (model.genericSession || model.explicitCheckpoint) ? checkpoint.trace : model.revealedTrace);
  let snapshot = $derived(model.snapshot);
  let axis = $state<{ session: number; text: string }>();
  // Runtime owns the mutable log. Clone it lazily only for mounted research views.
  let all = $derived.by(() => { void model.epoch; return model.battle.history(); });
  let scopedTrace = $derived(traceLimit === undefined ? all : all.filter(entry => entry.sequence <= traceLimit!));
  let actions = $derived.by(() => {
    void model.epoch;
    if (traceLimit === undefined) return model.battle.actionHistory();
    return projectActionHistory(scopedTrace, checkpoint ? new Map([[checkpoint.action, checkpoint.id]]) : new Map());
  });
  let inspectedAction = $derived(model.actionId ?? (model.view === 'settlement' ? checkpoint?.action : undefined));
  let row = $derived(actions.find(a => a.id === inspectedAction));
  let history = $derived.by(() => {
    if (!row) return scopedTrace;
    const ids = new Set(row.trace);
    return scopedTrace.filter(entry => ids.has(entry.sequence));
  });

  let scope = $derived(JSON.stringify([model.session, model.actionId, checkpoint?.id, model.explicitCheckpoint]));
  let traceFilter = $state('all');
  let pinned = $state<{ scope: string; sequence: number }>();
  let visible = $derived(traceFilter === 'damage' ? history.filter(entry => entry.kind === 'damage') : history);
  let event = $derived((pinned?.scope === scope && visible.find(e => e.sequence === pinned?.sequence)) || visible.at(-1));
  let attack = $state<{ scope: string; id: string }>();
  let filters = $state({ actor: '', random: false, kinds: Object.keys(actionNames) });
  let json = $state('');
  let area: HTMLTextAreaElement = $state()!;
  let status = $state<{ epoch: number; text: string }>();
  let metric = $state<Metric>('hp');
  let toleranceValue = $state<number | undefined>(0);
  let observed: HTMLInputElement = $state()!;
  let tolerance: HTMLInputElement = $state()!;
  let readings = $derived(model.observations.toSorted((a, b) => a.sequence - b.sequence));
  let firstDiff = $derived(readings.find(r => Math.abs(r.simulated - r.observed) > r.tolerance));

  function showTrace(sequence: number) {
    traceFilter = 'all';
    pinned = { scope, sequence };
    model.tab = 'trace';
  }

  function attempt(task: () => void) {
    model.error = '';
    status = undefined;
    try { task(); } catch (error) { model.error = error instanceof Error ? error.message : String(error); }
  }

  function record() {
    attempt(() => {
      if (row && !checkpoint) throw new Error(m.missingCheckpoint);
      const item = observation(metric, observed.valueAsNumber, tolerance.valueAsNumber, snapshot, checkpoint,
        model.selectedId, metric === 'cut' ? event : history.at(-1));
      model.observations = [...model.observations.filter(r => !sameReading(item, r)), item];
      observed.value = '';
    });
  }

  function locate(reading: Observation) {
    attempt(() => {
      const anchor = reading.checkpoint ? model.battle.checkpoint(reading.checkpoint) : undefined;
      if ((reading.checkpoint && !anchor) || !all.some(e => e.sequence === reading.sequence))
        throw new Error(m.missingAnchor);
      // The action trace may include callbacks after its saved state. Keep those
      // reachable for damage records made while following that action.
      const follow = anchor && reading.sequence > anchor.trace && actions.some(a =>
        a.checkpoint === anchor.id && a.trace.includes(reading.sequence));
      model.selectHistory(anchor?.action, follow ? undefined : anchor?.id);
      if (reading.entity && model.snapshot.entities.some(e => e.definition.id === reading.entity))
        model.selectedId = reading.entity;
      if (!history.some(e => e.sequence === reading.sequence)) throw new Error(m.missingAnchor);
      showTrace(reading.sequence);
    });
  }

  function generate() {
    attempt(() => {
      json = JSON.stringify({ battle: model.exportReplay(), observations: model.observations }, null, 2);
      area.value = json;
      area.select();
      status = { epoch: model.epoch, text: m.generated };
    });
  }

  function download() {
    attempt(() => {
      const replay = model.exportReplay();
      if (replay.schema !== 4) return;
      const file = new Blob([JSON.stringify(replay, null, 2) + '\n'], { type: 'application/json' });
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'hsr-battle-replay.json';
      try {
        link.click();
        status = { epoch: model.epoch, text: m.downloaded };
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 0);
      }
    });
  }

  async function load(text: string) {
    model.error = '';
    status = undefined;
    try {
      const raw = JSON.parse(text);
      if ((raw.battle ?? raw).schema === 4) {
        await model.loadPortable(parsePortableReplay(JSON.stringify(raw.battle ?? raw)));
        status = { epoch: model.epoch, text: m.restored };
        return;
      }
      const transfer = readExchange(text);
      if (transfer.replay.end <= 128) model.importReplay(transfer.replay, transfer.observations);
      else await model.importReplayAsync(transfer.replay, transfer.observations);
      status = { epoch: model.epoch, text: m.restored };
    } catch (error) { model.error = error instanceof Error ? error.message : String(error); }
  }
</script>

{#if model.tab}
  <section class="research">
    <header class="battle-detail-heading">
      <strong>
        {#if checkpoint}{m.checkpoint} · {checkpoint.snapshot.window?.label ?? checkpointNames[checkpoint.boundary]}
        {:else if row}{m.unfinished}
        {:else}{m.live}{/if}
      </strong>
      {#if row}
        <span>{m.step(row.number)} · {actionNames[row.kind]} · {row.context.actor ? model.name(row.context.actor) : m.system}</span>
      {/if}
      <span>{waveLabel(snapshot)} · {m.cycle(snapshot.cycle)} · AV {formatAV(snapshot.av)} · {m.points} {snapshot.points} · {m.revision} {snapshot.revision}</span>
    </header>

    {#if model.tab === 'history'}
      <History {model} {actions} {row} {history} {showTrace} bind:filters />
    {:else if model.tab === 'damage'}
      <Damage {history} {model} {showTrace} selected={attack?.scope === scope ? attack.id : ''}
        choose={id => { attack = { scope, id }; }} />
    {:else if model.tab === 'trace'}
      <section class="battle-records">
        <div class="research-controls">
          <label>{m.filter}
            <select aria-label={m.filter} bind:value={traceFilter} onchange={() => { pinned = undefined; }}>
              <option value="all">{m.allEvents}</option><option value="damage">{m.damage}</option>
            </select>
          </label>
          <label class="wide">{m.event}
            <select aria-label={m.event} value={event?.sequence} disabled={!visible.length}
              onchange={e => { pinned = { scope, sequence: Number(e.currentTarget.value) }; }}>
              {#each visible.toReversed() as item (item.sequence)}
                <option value={item.sequence}>#{item.sequence} · {eventNames[item.kind] ?? item.kind} · {item.label}</option>
              {/each}
            </select>
          </label>
          <button onclick={() => { pinned = undefined; }}>{m.latestEvent}</button>
        </div>
        {#if event}<Trace {model} {event} {history} />{:else}<p>{m.noEvent}</p>{/if}
      </section>
    {:else if model.tab === 'observations'}
      <section class="battle-evidence">
        <p>{checkpoint ? m.recordAt + ' ' + checkpoint.id : row ? m.pending : m.recordLive + ' ' + model.live.revision}
          · {model.selectedId ? model.name(model.selectedId) : m.battle}</p>
        <div class="research-controls">
          <label>{m.metric}
            <select aria-label={m.metric} bind:value={metric}>
              {#each Object.entries(metrics) as [id, label] (id)}<option value={id}>{label}</option>{/each}
            </select>
          </label>
          {#if metric === 'cut'}
            <label class="wide">{m.damageNode}
              <select aria-label={m.damageNode} value={event?.kind === 'damage' ? event.sequence : ''}
                onchange={e => { pinned = { scope, sequence: Number(e.currentTarget.value) }; }}>
                <option disabled value="">—</option>
                {#each history.filter(e => e.kind === 'damage').toReversed() as item (item.sequence)}
                  <option value={item.sequence}>#{item.sequence} · {item.label}</option>
                {/each}
              </select>
            </label>
          {/if}
          <label>{m.reading}<input aria-label={m.reading} type="number" min="0" step="any" bind:this={observed} /></label>
          <label>{m.tolerance}<input aria-label={m.tolerance} type="number" min="0" step="any" bind:value={toleranceValue} bind:this={tolerance} /></label>
          <button onclick={record}>{m.record}</button>
        </div>
        {#if readings.length}
          <p class:diff={!!firstDiff}>{firstDiff ? m.firstDiff + ' · #' + firstDiff.sequence + ' · ' + firstDiff.subject : m.match}</p>
          <div class="scroll">
            <table>
              <thead><tr><th>{m.node}</th><th>{m.observation}</th><th>{m.game}</th><th>{m.simulated}</th><th>{m.difference}</th><th>{m.tolerance}</th></tr></thead>
              <tbody>
                {#each readings as r (r)}
                  <tr class:diff={Math.abs(r.simulated - r.observed) > r.tolerance}>
                    <td><button onclick={() => locate(r)}>#{r.sequence}</button></td>
                    <td>{r.subject} · {metrics[r.metric]}</td><td>{r.observed}</td><td>{r.simulated}</td>
                    <td>{r.simulated - r.observed}</td><td>{r.tolerance}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {/if}
      </section>
    {:else if model.tab === 'replay'}
      <section class="battle-exchange">
        {#if model.loading}<p role="status">{p.importing} {Math.floor(model.loadProgress * 100)}%</p><button onclick={() => model.cancelImport()}>{p.cancel}</button>{/if}
        <p>{m.exchangeHint}</p>
        <label>{m.json}<textarea aria-label={m.json} bind:this={area} bind:value={json} spellcheck="false" rows="8"></textarea></label>
        <div class="research-controls">
          {#if model.genericSession}<button disabled={model.loading} onclick={download}>{m.download}</button>{/if}
          {#if model.genericSession && (model.readOnly || model.live.status === 'victory' || model.live.status === 'defeat')}
            <button disabled={model.loading} onclick={() => {
              const session = model.genericSession;
              if (session) axis = { session: model.session, text: formatOperationAxis(session) };
            }}>查看操作轴</button>
          {/if}
          <button onclick={generate}>{m.generate}</button>
          <button disabled={model.loading} onclick={() => load(area.value)}>{m.load}</button>
          <span role="status">{status?.epoch === model.epoch ? status.text : ''}</span>
        </div>
        {#if axis?.session === model.session}
          <label>操作轴<textarea readonly aria-label="操作轴" value={axis.text} rows="12"></textarea></label>
        {/if}
      </section>
    {/if}
  </section>
{/if}

<style>
  .research { color: #e2e8f5; background: var(--panel); min-width: 0; padding: 1rem clamp(.75rem,2vw,2rem); font-size: .88rem; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
  .battle-detail-heading { display: flex; gap: .7rem 1.2rem; align-items: center; flex-wrap: wrap; color: var(--muted); padding-bottom: .9rem; margin-bottom: 1rem; border-bottom: 1px solid var(--line); }
  .battle-detail-heading strong { font-size: 1rem; }
  .diff { color: #ffbca3; }
  .research :global(.research-controls) { display: flex; flex-wrap: wrap; align-items: flex-end; gap: .75rem; margin: .8rem 0; }
  .research :global(.wide) { flex: 1 1 17rem; }
  .research :global(.scroll) { overflow: auto; max-height: 55vh; scrollbar-color: #495670 transparent; }
  .research :global(.columns) { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 1.5rem; }
  .research :global(.columns > *) { min-width: 0; }
  .research :global(strong), .research :global(summary) { color: var(--gold); }
  .research :global(label) { display: grid; gap: .35rem; color: var(--muted); min-width: 0; font-size: .81rem; }
  .research :global(pre) { background: #0a111f; color: #bfd6ef; }
  .research :global(details) { padding: .45rem 0; }
  .research :global(h3) { margin: 0 0 .7rem; font-size: 1rem; }
  .research :global(table) { font-size: .85rem; margin: 0; }
  .research :global(thead) { position: sticky; top: 0; background: #202b3d; color: #becce2; }
  .research :global(td), .research :global(th) { border-bottom: 1px solid var(--line); padding: .55rem; vertical-align: middle; }
  .research :global(th) { min-width: 0; white-space: nowrap; }
  .research :global(td:last-child) { color: inherit; }
  .research :global(input), .research :global(textarea), .research :global(select) { color: #e3ecfa; background: #10192b; border: 1px solid #455372; }
  .research :global(select) { min-height: 2.15rem; }
  .research :global(input[type=number]) { width: 9rem; }
  .research :global(button) { font-size: .84rem; }
  @media (max-width: 920px) {
    .research :global(.columns) { grid-template-columns: minmax(0, 1fr); }
  }
</style>
