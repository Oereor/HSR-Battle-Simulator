<script lang="ts">
  import type { EntityInspection, InspectedAttribute } from '../battle/inspection.js';
  import { formatBattlePercent } from '../battle/presentation.js';
  import { t, elementalStats, flatStats, statNames, elementNames, formatStat } from './messages.js';
  import { equipmentName } from './catalog.js';

  let { subject }: { subject: EntityInspection } = $props();
  const keyAttrs = ['atk','def','spd','crit_rate','crit_dmg'];
  const groups = $derived([
    { name:t('primaryStats'), rows:subject.attributes.filter(a => flatStats.has(a.effective.ref.stat)) },
    { name:t('advancedStats'), rows:subject.attributes.filter(a => !flatStats.has(a.effective.ref.stat) && !elementalStats.has(a.effective.ref.stat)) },
    { name:t('elements'), rows:subject.attributes.filter(a => elementalStats.has(a.effective.ref.stat)) },
  ]);
  const resistance = $derived(Object.entries(subject.entity.definition.resistances ?? {}));
  function locked(attr: InspectedAttribute) {
    const seed = attr.effective.seed;
    return seed.mode === 'split' && seed.effectiveOverride !== undefined;
  }
  function delta(attr: InspectedAttribute) {
    return attr.white === undefined ? undefined : attr.effective.value - attr.white;
  }
</script>

{#if subject.entity.definition.team === 'ally'}
  <div class="key-stats">
    {#each keyAttrs as key (key)}
      {@const attr = subject.attributes.find(a => a.effective.ref.stat === key)}
      {#if attr}
        {@const change = delta(attr)}
        <div title={String(attr.effective.value)}>
          <small>{statNames[key]}</small>
          <b>{formatStat(key,attr.effective.value)}</b>
          {#if locked(attr)}<em>{t('override')}</em>
          {:else if change !== undefined && change !== 0}
            <small>{formatStat(key,attr.white)} <em class:negative={change < 0}>{change > 0 ? '+' : ''}{formatStat(key,change)}</em></small>
          {/if}
        </div>
      {/if}
    {/each}
  </div>
{/if}
<details class="all-stats">
  <summary>{t('attributes')}</summary>
  {#each groups as group (group.name)}
    {#if group.rows.length}
      <h4>{group.name}</h4>
      {#each group.rows as attr (attr.effective.ref.stat)}
        {@const stat = attr.effective}
        {@const key = stat.ref.stat}
        <details data-stat={key}>
          <summary><span>{statNames[key] ?? key}</span> <b>{formatStat(key,stat.value)} {locked(attr) ? t('override') : ''}</b></summary>
          <dl>
            {#each [[t('white'),attr.white],[t('blue'),delta(attr)],[t('convertible'),attr.convertible],[t('converted'),attr.converted],[t('effective'),stat.value]] as pair (pair[0])}
              {#if typeof pair[1] === 'number'}<dt>{pair[0]}</dt><dd title={String(pair[1])}>{formatStat(key,pair[1])}</dd>{/if}
            {/each}
          </dl>
          <small>{t('sources')}</small>
          {#each stat.seed.sources ?? [] as source, i (i)}
            <p>{equipmentName(String(source.sourceId)) ?? source.source} · {source.sourceId} {source.propertyType ?? ''}
              · {source.bucket === 'ratio' ? formatBattlePercent(source.value) : formatStat(key, source.value)}</p>
          {/each}
          {#each stat.contributions as term, i (i)}
            <p>{term.source.effectId} · {term.source.instanceId} · {term.layer} · {#if term.aggregation}{term.aggregation.group} ({term.aggregation.policy}) · {formatStat(key,term.rawAmount ?? term.amount)} → {/if}{formatStat(key,term.amount)}</p>
          {/each}
          <details><summary>{t('explain')}</summary><pre>{JSON.stringify(stat,null,2)}</pre></details>
        </details>
      {/each}
    {/if}
  {/each}
  {#if resistance.length}
    <h4>{t('resistance')}</h4>
    <dl>{#each resistance as [key,value] (key)}
      <dt>{elementNames[key as keyof typeof elementNames]}</dt><dd title={String(value)}>{formatBattlePercent(value)}</dd>
    {/each}</dl>
  {/if}
</details>
