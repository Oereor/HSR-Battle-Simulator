<script lang="ts">
  import { battleScenarios } from '../battle/scene.js';
  import { OpeningController } from './opening.svelte.js';
  import { openingText } from './catalog.js';
  import { openingArt } from './art.js';
  import { t } from './messages.js';
  import Art from './Art.svelte';
  import Battle from './Battle.svelte';

  const model = new OpeningController();
  const scene = $derived(battleScenarios.find(row => row.id === model.scenario)!);
  const count = $derived(model.draft.techniques.length);
  const initiation = $derived(model.draft.initiation);
  const limit = $derived(count - Number(initiation.kind === 'technique'));
</script>

{#if model.session}
  {#key model.session.session}
    <Battle model={model.session} configure={() => model.configure()}/>
  {/key}
{:else}
  <main class="sim opening">
    <div class="shell">
      <header>
        <div><small>{t('battle')}</small><h1>{t('openingTitle')}</h1></div>
        <a href="#damage">{t('damageTool')} ↗</a>
      </header>
      <div class="scene">
        <select aria-label={t('scene')} value={model.scenario} onchange={e => model.select(e.currentTarget.value)}>
          {#each battleScenarios as row (row.id)}<option value={row.id}>{row.label}</option>{/each}
        </select>
        <span>{scene.location}</span>
      </div>
      <div class="columns">
        <section>
          <div class="toolbar">
            <h2>{t('techniques')}</h2>
            {#if scene.hasRecording}<button onclick={() => model.select(model.scenario, 'recorded')}>{t('preset')}</button>{/if}
            <button onclick={() => model.select(model.scenario, 'none')}>{t('noTechniques')}</button>
          </div>
          <p>{t('orderHelp')}</p>
          {#each model.ordered as member, i (member.actor)}
            {@const text = openingText(member.actor)}
            {@const art = openingArt(member.avatarId, text.id)}
            {@const use = model.draft.techniques[i]}
            <article class:active={!!use} data-member={member.actor}>
              <label>
                <input type="checkbox" aria-label={t('enable', { name:text.name })} checked={!!use}
                  disabled={!member.rules} onchange={e => model.toggle(member,e.currentTarget.checked)}/>
                <span class="number">{use ? i+1 : '–'}</span>
                <span class="avatar"><Art src={art.avatar} alt={text.name}/></span>
              </label>
              <div class="detail">
                <strong>{text.name}</strong>
                <span class="skill"><Art src={art.icon} kind="skill" alt=""/>{text.skill}</span>
                <p>{member.rules ? text.summary : t('unavailable')}</p>
                {#if use && member.targets.length}
                  <select aria-label={t('techniqueTarget')} value={use.target}
                    onchange={e => model.target(member.actor,e.currentTarget.value)}>
                    {#each member.targets as id (id)}<option value={id}>{openingText(id).name}</option>{/each}
                  </select>
                {/if}
              </div>
              {#if use && member.rules?.initiates}
                <small class="locked">{t('lockedLast')}</small>
              {:else if use}
                <div class="moves">
                  <button aria-label={t('up',{name:text.name})} disabled={!i} onclick={() => model.move(i,-1)}>↑</button>
                  <button aria-label={t('down',{name:text.name})} disabled={i+1 >= limit} onclick={() => model.move(i,1)}>↓</button>
                </div>
              {/if}
            </article>
          {/each}
        </section>
        <aside>
          <h2>{t('runSettings')}</h2>
          <label>{t('initiation')}
            <select value={initiation.kind === 'entry' ? '' : initiation.actor}
              onchange={e => {
                const actor = e.currentTarget.value;
                const member = model.team.find(m => m.actor === actor);
                model.initiate(member ? { kind: member.rules?.initiates ? 'technique' : 'attack', actor } : { kind:'entry' });
              }}>
              <option value="">{t('direct')}</option>
              {#each model.team as member (member.actor)}
                {#if member.rules?.initiates || member.rules?.fieldAttack}
                  <option value={member.actor}>{t(member.rules.initiates ? 'contact' : 'fieldAttack',
                    {name:openingText(member.actor).name})}</option>
                {/if}
              {/each}
            </select>
          </label>
          <small>{t(initiation.kind === 'entry' ? 'entryHelp' : initiation.kind === 'attack' ? 'attackHelp' : 'techniqueHelp')}</small>
          <label>{t('mode')}<select bind:value={model.mode}>
            <option value="seeded">{t('seeded')}</option><option value="observed">{t('observed')}</option>
          </select></label>
          <label>{t('seed')}<input type="number" min="0" max="4294967295" bind:value={model.seed}/></label>
          <footer>
            {#if model.invalid || model.error}<p role="alert">{model.invalid || model.error}</p>{/if}
            <small>{t('readyCount',{count})}</small>
            <button class="gold" disabled={!!model.invalid} onclick={() => model.start()}>{t('startBattle')}</button>
          </footer>
        </aside>
      </div>
    </div>
  </main>
{/if}

<style>
  .opening { padding:clamp(18px,4vh,54px) 4vw; background:linear-gradient(125deg,#0d1421eb,#101c30ed),url('./sky.svg') center/cover }
  .shell { max-width:1100px; margin:auto }
  header,.scene,.toolbar,article,article label,.moves,.skill { display:flex; align-items:center; gap:10px }
  header { justify-content:space-between; margin-bottom:22px }
  header small,.number,.skill,.sim .locked { color:var(--gold) }
  h1 { font-size:30px; margin:5px 0 0; letter-spacing:.06em }
  a,p,.scene { color:var(--muted) }
  a { text-decoration:none }
  .scene { padding:14px 18px; border-block:1px solid var(--line); background:linear-gradient(95deg,#273c56,transparent); gap:20px }
  .scene select { width:auto; font-size:17px; font-weight:700; color:white }
  .columns { display:grid; grid-template-columns:minmax(0,1fr) 310px; gap:22px; margin-top:22px }
  .toolbar h2 { margin-right:auto }
  section>p { margin:6px 0 14px }
  article,aside { border:1px solid var(--line); border-radius:9px; background:#111d2e }
  article { min-height:100px; padding:12px 16px; gap:16px; margin-top:9px }
  article.active { background:linear-gradient(100deg,#263952,#17253a); border-left:3px solid var(--gold); padding-left:14px }
  article label { cursor:pointer }
  .number { font-size:18px; min-width:12px }
  .avatar { display:block; width:68px; height:68px; border-radius:50%; overflow:hidden; background:#0d1726 }
  .opening :global(img),.opening :global(svg) { width:100%; height:100%; object-fit:contain }
  .skill :global(img),.skill :global(svg) { width:27px; height:27px }
  .detail { flex:1 }
  .detail select { width:auto; padding:3px 8px; margin-top:6px }
  strong { font-size:16px; margin-right:12px }
  .skill { display:inline-flex; vertical-align:middle; gap:5px }
  .detail p { font-size:13px; margin-top:4px }
  .moves { gap:5px }
  .moves button { font-size:18px; min-width:36px }
  aside { padding:23px; display:flex; flex-direction:column; gap:8px; background:#152135df }
  aside label { display:grid; gap:7px; margin-top:16px }
  aside select,aside input { min-height:42px }
  footer { margin-top:auto; padding-top:22px; text-align:center }
  footer button { width:100%; min-height:48px; font-size:17px; margin-top:9px; letter-spacing:.1em }
  [role=alert] { color:#ffbaab }
  @media(max-width:900px) {
    .columns { grid-template-columns:1fr }
    .scene { flex-wrap:wrap; gap:9px }
  }
  @media(max-width:600px) {
    article { gap:8px; padding:10px }
    article.active { padding-left:8px }
    article label { flex-direction:column-reverse; gap:4px }
    .avatar { width:44px; height:44px }
    .moves { flex-direction:column }
    .skill { display:flex }
    .locked { max-width:50px }
    h1 { font-size:24px }
  }
</style>
