<script lang="ts">
  import { damageEstimates, formatBattleNumber as format, summarizeAttackDamage } from '../../battle/presentation.js';
  import type { BattleDamageTrace, TraceEntry } from '../../battle/types.js';
  import type { BattleController } from '../controller.svelte.js';
  import { messages as m } from './messages.js';
  import { hitLabel } from './damage.js';

  let { history, model, selected, choose, showTrace }: {
    history: readonly TraceEntry[]; model: BattleController; selected: string;
    choose: (id: string) => void; showTrace: (sequence: number) => void;
  } = $props();
  let attacks = $derived(summarizeAttackDamage(history));
  let attack = $derived(attacks.find(a => a.id === selected) ?? attacks.at(-1));
  let hits = $derived(history.filter((event): event is TraceEntry & { detail: BattleDamageTrace } => {
    if (!attack || event.kind !== 'damage') return false;
    const detail = event.detail as BattleDamageTrace;
    return (detail.kind === 'break' ? detail.id : detail.attack) === attack.id;
  }));
  let targets = $derived(attack ? [...attack.targets].map(([id, amount]) => ({ id, amount, label: model.name(id) })) : []);
</script>

<section class="battle-attack-damage">
  <label>{m.attack}
    <select aria-label={m.attack} value={attack?.id === selected ? selected : ''} disabled={!attacks.length}
      onchange={e => choose(e.currentTarget.value)}>
      <option value="">{m.followAttack}</option>
      {#each attacks.toReversed() as a (a.id)}
        <option value={a.id}>#{a.firstSequence} · {model.name(a.actor)} · {a.label} · {format(a.total)}</option>
      {/each}
    </select>
  </label>
  {#if attack}
    <h3>{model.name(attack.actor)} · {attack.label}{model.snapshot.frames.some(f => f.id === attack?.id) ? m.running : ''}</h3>
    {#each damageEstimates(hits) as note (note)}<p>{note}</p>{/each}
    <div class="columns">
      <div>
        <table>
          <thead><tr><th>{m.target}</th><th>{m.damage}</th></tr></thead>
          <tbody>
            {#each targets as target (target.id)}
              <tr><td>{target.label}{targets.some(t => t.id !== target.id && t.label === target.label) ? ' · ' + target.id : ''}</td>
                <td title={String(target.amount)}>{format(target.amount)}</td></tr>
            {/each}
            <tr><td>{m.total}</td><td title={String(attack.total)}><strong>{format(attack.total)}</strong></td></tr>
          </tbody>
        </table>
      </div>
      <div class="scroll">
        <table>
          <thead><tr><th>{m.hitNode}</th><th>{m.hitTarget}</th><th>{m.damage}</th></tr></thead>
          <tbody>
            {#each hits as hit (hit.sequence)}
              <tr>
                <td><button onclick={() => showTrace(hit.sequence)}>#{hit.sequence} · {hitLabel(hit.detail)}</button></td>
                <td title={hit.detail.target}>{model.name(hit.detail.target)}</td>
                <td title={String(hit.detail.creditedDamage ?? hit.detail.result.damage)}>{format(hit.detail.creditedDamage ?? hit.detail.result.damage)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </div>
  {:else}
    <p>{m.noDamage}</p>
  {/if}
</section>

<style>
  .battle-attack-damage label { margin-bottom: 1rem; }
  td:last-child, th:last-child { text-align: right; }
  strong { font-size: 1.2rem; }
  p { color: var(--muted); }
</style>
