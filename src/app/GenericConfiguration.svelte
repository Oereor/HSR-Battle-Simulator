<script lang="ts">
  import { onMount } from 'svelte';
  import { Checkbox } from '$lib/components/ui/checkbox/index.js';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Card from '$lib/components/ui/card/index.js';
  import * as Dialog from '$lib/components/ui/dialog/index.js';
  import { battleScenarios } from '../battle/scene.js';
  import { stageCatalog } from '../battle/stage-catalog.js';
  import { ConfigurationController } from './configuration.svelte.js';
  import { configText as m } from './phase4-messages.js';
  import { equipmentName, openingText } from './catalog.js';
  import { enemyPortrait, openingArt } from './art.js';
  import Art from './Art.svelte';
  import Battle from './Battle.svelte';
  import ConfigSelect from './ConfigSelect.svelte';
  import ConfigurationDetails from './ConfigurationDetails.svelte';
  import SolverPanel from './SolverPanel.svelte';
  import { SolverController } from './solver.svelte.js';
  import './config-theme.css';
  import './configuration.css';

  const model = new ConfigurationController();
  const solver = new SolverController();
  const slots = [1, 2, 3, 4];
  const stages = stageCatalog.keys().map(key => {
    const stage = stageCatalog.lookup(key);
    return { value: String(key.stageId),
      label: key.mode === 'arbitration' && stage.ok ? '异相仲裁 · 喜笑与悲泣 · ' + stage.value.name :
        [m.modes[key.mode], '第 ' + key.season + ' 期', '第 ' + key.floor + ' 层', '节点 ' + key.node].join(' · ') };
  });
  const presets = battleScenarios.map(scene => ({ value: scene.id, label: scene.label }));
  let libraryFile = $state<HTMLInputElement>();
  let replayFile = $state<HTMLInputElement>();
  let selected = $state<string>();
  let confirmClear = $state(false);
  let presetOpen = $state(false);
  let managementOpen = $state(false);
  let slotMenu = $state<number>();
  const detail = $derived(model.entries.find(item => item.entry.build.key === selected));
  const initiation = $derived(model.draft.opening.initiation);
  const initiators = $derived([{ value: '', label: m.direct }, ...model.team.flatMap(member => [
    ...(member.rules?.fieldAttack ? [{ value: 'attack/' + member.actor, label: model.name(member.actor) + ' · ' + m.attack }] : []),
    ...(member.rules?.initiates ? [{ value: 'technique/' + member.actor, label: model.name(member.actor) + ' · ' + m.technique }] : []),
  ])]);
  const techniques = $derived(model.draft.opening.techniques);
  const techniqueRows = $derived(model.team.map(member => {
    const index = techniques.findIndex(use => use.actor === member.actor);
    const build = model.party.find(slot => slot.detail.resolved.ok && slot.detail.resolved.value.player.id === member.actor)?.detail.entry.build;
    const skill = openingText(member.actor);
    return { member, index, build, skill, use: techniques[index] };
  }).sort((a, b) => (a.index < 0 ? techniques.length : a.index) - (b.index < 0 ? techniques.length : b.index)));
  const lastReorderable = $derived(techniques.length - 1 - Number(initiation.kind === 'technique'));

  function labelBuild(item: typeof model.entries[number], index: number) {
    const cone = item.entry.build.lightCone;
    return '配装 ' + (index + 1) + ' · ' + (cone ? equipmentName(String(cone.id)) ?? '未收录光锥' : '未装备光锥');
  }

  function choose(item: typeof model.entries[number]) {
    const build = item.entry.build;
    const current = model.party.find(slot => slot.detail.entry.build.avatarId === build.avatarId);
    if (current?.key === build.key) { model.remove(build.key); return; }
    if (current) { model.replace(current.key, build.key); return; }
    model.add(build.key);
  }

  function chooseFiles(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    if (input.files?.length) void model.import([...input.files]);
    input.value = '';
  }

  function chooseReplay(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (file) void model.importReplay(file);
    input.value = '';
  }

  onMount(() => {
    void model.restore();
    return () => { solver.dispose(); model.dispose(); };
  });
</script>

<svelte:window onkeydown={event => {
  if (event.key === 'Escape') { managementOpen = false; slotMenu = undefined; }
}} />

{#if model.session && !model.configuring}
  <Battle model={model.session} configure={() => { model.configuring = true; }}/>
{:else}
  <main class="config-shell" aria-busy={!model.ready || model.busy}>
    <div class="config-frame">
      <header class="config-header">
        <div class="config-heading">
          <a class="config-product" href="#battle">HSR 战斗模拟器</a>
          <h1>{m.title}</h1>
        </div>
        <div class="config-header-actions">
          {#if model.session}<Button variant="outline" onclick={() => model.resume()}>{m.resume}</Button>{/if}
          <Button variant="outline" onclick={() => replayFile?.click()} disabled={model.replayLoading}>导入回放</Button>
          <Button variant="ghost" aria-label="配置管理" aria-expanded={managementOpen} onclick={() => managementOpen = !managementOpen}>更多 <span aria-hidden="true">⌄</span></Button>
          {#if managementOpen}
            <div class="config-flyout">
              <Button variant="ghost" onclick={() => { presetOpen = true; managementOpen = false; }}>{m.preset}</Button>
              <Button variant="ghost" href="#research">{m.research}</Button>
              <Button variant="ghost" onclick={() => { confirmClear = true; managementOpen = false; }} disabled={!model.ready}>{m.clear}</Button>
            </div>
          {/if}
        </div>
      </header>

      <input class="config-file" bind:this={libraryFile} aria-label={m.import} type="file" accept=".json,application/json"
        multiple disabled={!model.ready || model.busy} onchange={chooseFiles}/>
      <input class="config-file" bind:this={replayFile} aria-label={m.replayImport} type="file" accept=".json,application/json"
        disabled={model.replayLoading} onchange={chooseReplay}/>

      <nav class="config-flow" aria-label="配置步骤">
        <Button variant="ghost" class={model.step === 'party' ? 'config-step-active' : ''} aria-current={model.step === 'party' ? 'step' : undefined}
          onclick={() => model.step = 'party'}>{m.party}</Button>
        <span aria-hidden="true">›</span>
        <Button variant="ghost" class={model.step === 'opening' ? 'config-step-active' : ''} aria-current={model.step === 'opening' ? 'step' : undefined}
          onclick={() => model.step = 'opening'} disabled={!!model.partyError}>{m.techniques}</Button>
      </nav>

      {#if model.replayLoading}
        <div class="config-feedback" role="status">{m.replayLoading} {Math.trunc(model.replayProgress * 100)}%
          <Button variant="ghost" onclick={() => model.cancelImport()}>{m.replayCancel}</Button>
        </div>
      {/if}
      {#if model.error}<p role="alert" class="config-error">{model.error}</p>{/if}

      {#if model.step === 'party'}
        <div class="config-grid">
          <div class="config-stack">
            <Card.Root class="config-panel">
              <div class="config-section-head"><h2>{m.party}</h2><span class="config-muted">{model.party.length} / 4</span></div>
              <div class="config-slots">
                {#each slots as slot (slot)}
                  {@const member = model.party.find(item => item.slot === slot)}
                  {#if member}
                    {@const build = member.detail.entry.build}
                    {@const alternatives = model.entries.filter(item => item.supported && item.entry.build.avatarId === build.avatarId)}
                    <article class="party-member" aria-label={'站位 ' + slot}>
                      <span class="config-slot-index">{slot}</span>
                      <span class="config-party-art"><Art src={openingArt(build.avatarId).avatar} alt=""/></span>
                      <strong>{member.detail.name}</strong>
                      <small>Lv. {build.level} · E{build.eidolon}</small>
                      <small class="config-build-label" title={labelBuild(member.detail, model.entries.indexOf(member.detail))}>{labelBuild(member.detail, model.entries.indexOf(member.detail))}</small>
                      <Button variant="ghost" class="config-slot-menu" aria-label={member.detail.name + ' · 站位与配装'}
                        aria-expanded={slotMenu === slot} onclick={() => slotMenu = slotMenu === slot ? undefined : slot}>⋯</Button>
                      {#if slotMenu === slot}
                        {@const index = model.party.indexOf(member)}
                        <div class="config-flyout config-slot-actions">
                          <Button variant="ghost" aria-label={m.moveUp + ' ' + member.detail.name} disabled={!index}
                            onclick={() => { model.move(member.key, -1); slotMenu = undefined; }}>← {m.moveUp}</Button>
                          <Button variant="ghost" aria-label={m.moveDown + ' ' + member.detail.name} disabled={index === model.party.length - 1}
                            onclick={() => { model.move(member.key, 1); slotMenu = undefined; }}>{m.moveDown} →</Button>
                          {#if alternatives.length > 1}
                            <ConfigSelect label={m.build + ' ' + member.detail.name} value={member.key}
                              items={alternatives.map(item => ({ value: item.entry.build.key, label: labelBuild(item, model.entries.indexOf(item)) }))}
                              onchange={value => { model.replace(member.key, value); slotMenu = undefined; }}/>
                          {/if}
                          <Button variant="ghost" aria-label={m.remove + ' ' + member.detail.name}
                            onclick={() => { model.remove(member.key); slotMenu = undefined; }}>{m.remove}</Button>
                        </div>
                      {/if}
                    </article>
                  {:else}
                    <div class="config-empty-slot" aria-label={'站位 ' + slot + ' 空槽'}><span class="config-slot-index">{slot}</span><span aria-hidden="true">+</span><small>空槽</small></div>
                  {/if}
                {/each}
              </div>
            </Card.Root>
            <Card.Root class="config-panel">
              <div class="config-section-head"><h2>{m.library} <small>{model.entries.length}</small></h2>
                <Button class="config-import" onclick={() => libraryFile?.click()} disabled={!model.ready || model.busy}>
                  {model.busy ? m.importing : '导入角色配置'}
                </Button>
              </div>
              {#if model.importSummary}
                <div class="config-feedback" role="status">
                  <span>新增 {model.importSummary.added} 份配装{model.importSummary.errors.length ? ' · 导入失败 ' + model.importSummary.errors.length + ' 项' : ''}</span>
                  {#if model.importSummary.errors.length}<details><summary>查看诊断</summary><ul>{#each model.importSummary.errors as item, index (index)}<li>{item}</li>{/each}</ul></details>{/if}
                </div>
              {/if}
              {#if model.entries.length}
                <div class="config-library">
                  {#each model.entries as item, index (item.entry.build.key)}
                    {@const build = item.entry.build}
                    {@const inParty = model.party.some(member => member.key === build.key)}
                    {@const sameAvatar = model.party.some(member => member.detail.entry.build.avatarId === build.avatarId)}
                    <article class="config-character" data-build={build.key} class:chosen={inParty}>
                      <Button variant="ghost" class="config-character-pick" aria-label={inParty ? '移出队伍' : m.add} aria-pressed={inParty}
                        disabled={!item.supported || (model.party.length === 4 && !sameAvatar)} onclick={() => choose(item)}>
                        <span class="config-character-art"><Art src={openingArt(build.avatarId).avatar} alt=""/></span>
                        <span class="config-character-text"><strong>{item.name}</strong><small>Lv. {build.level} · E{build.eidolon}</small>
                          <small title={labelBuild(item,index)}>{labelBuild(item,index)}</small>
                        </span>
                      </Button>
                      <Button variant="ghost" class="config-character-more" aria-label={m.details} title={m.details}
                        onclick={() => selected = build.key}>⋯</Button>
                      {#if !item.supported}<span class="config-character-state">待支持</span>{:else if inParty}<span class="config-character-state">已编队</span>{/if}
                    </article>
                  {/each}
                </div>
              {:else}
                <div class="config-library-empty">
                  <strong>角色库为空</strong>
                  <p>导入本地 Enka JSON，或载入已验证的队伍配置。</p>
                  <Button variant="outline" onclick={() => presetOpen = true} disabled={!model.ready}>{m.preset}</Button>
                </div>
              {/if}
            </Card.Root>
          </div>

          <Card.Root class="config-panel config-stage-panel">
            <div class="config-section-head"><h2>战斗场景</h2>{#if model.stage.ok}<span class="config-muted">{model.stage.value.waves.length} 波</span>{/if}</div>
            <ConfigSelect label={m.stage} value={String(model.draft.stage)} items={stages} onchange={value => model.selectStage(Number(value))}/>
            {#if model.stage.ok}
              {@const stage = model.stage.value}
              {#if stage.environment.aha}<p class="config-mechanism">关卡机制 · 欢愉使者</p>{/if}
              {#if stage.objective.kind === 'complete-waves' && stage.objective.timeLimit.kind === 'action-value'}
                <p class="config-mechanism">游戏内时限 · {stage.objective.timeLimit.max} AV</p>
              {/if}
              {#if stage.effects?.length}
                <p class="config-mechanism">棋局特性 · {stage.effects.map(effect => effect.name).join('、')}</p>
              {/if}
              {#if stage.quadrantOptions?.length}
                <ConfigSelect label="裁决象限" value={String(model.draft.quadrant ?? '')}
                  items={stage.quadrantOptions.map(option => ({ value: String(option.id), label: option.name }))}
                  onchange={value => model.update({ quadrant: Number(value) })}/>
              {/if}
              {#each stage.waves as wave, index (index)}
                <section class="config-wave">
                  <h3>第 {index + 1} 波</h3>
                  <ul>
                    {#each wave as enemy (enemy.occurrenceId)}
                      {@const name = stage.occurrences.find(occurrence => occurrence.occurrenceId === enemy.occurrenceId)?.data.name ?? '未知敌人'}
                      <li><span class="config-enemy-art"><Art src={enemyPortrait(enemy.monsterId)} alt=""/></span><span>{name}</span></li>
                    {/each}
                  </ul>
                </section>
              {/each}
              {#if stage.activityDefaults}
                <div class="config-stage-settings">
                  {#each ['invasionLevel', 'supportLevel'] as field (field)}
                    {@const key = field as 'invasionLevel' | 'supportLevel'}
                    <label>{key === 'invasionLevel' ? m.invasion : m.support}
                      <select value={model.draft.activity?.[key] ?? stage.activityDefaults[key]} onchange={event =>
                        model.update({ activity: { ...model.draft.activity, [key]: Number(event.currentTarget.value) as 1 | 2 | 3 } })}>
                        {#each [1,2,3] as level (level)}<option value={level}>{level}</option>{/each}
                      </select>
                    </label>
                  {/each}
                </div>
              {/if}
              {#if stage.diagnostics.length}
                <details class="config-stage-settings"><summary>关卡支持说明</summary>
                  <ul>{#each stage.diagnostics as issue, index (index)}<li>{issue.reason}</li>{/each}</ul>
                </details>
              {/if}
            {/if}
            <details class="config-stage-settings"><summary>场景设置</summary>
              <label>{m.world}<select value={model.draft.worldLevel ?? ''} onchange={event => model.setWorld(event.currentTarget.value)}>
                <option value="">默认</option>{#each [0,1,2,3,4,5,6] as level (level)}<option value={level}>{level}</option>{/each}
              </select></label>
            </details>
            <div class="config-panel-action">
              {#if model.partyError}<p class="config-muted">{model.partyError}</p>{/if}
              <Button class="config-primary-action" disabled={!model.ready || !!model.partyError} onclick={() => model.step = 'opening'}>{m.next} <span aria-hidden="true">→</span></Button>
            </div>
          </Card.Root>
        </div>
      {:else}
        <div class="config-grid config-opening-grid">
          <Card.Root class="config-panel">
            <div class="config-section-head"><h2>秘技顺序</h2>
              <Button variant="ghost" disabled={!techniques.length} onclick={() => model.resetOpening()}>清除秘技</Button>
            </div>
            <ol class="config-techniques">
              {#each techniqueRows as { member, index, build, skill, use } (member.actor)}
                {@const name = model.name(member.actor)}
                {@const art = build && openingArt(build.avatarId, skill.id)}
                <li class="config-technique" class:active={!!use}>
                  <span class="config-technique-index" aria-label={use ? '第 ' + (index + 1) + ' 个施放' : undefined}>{use ? index + 1 : '–'}</span>
                  <span class="config-technique-avatar"><Art src={art ? art.avatar : undefined} alt=""/></span>
                  <div class="config-technique-copy">
                    <strong>{name}</strong>
                    <span class="config-technique-skill">
                      {#if skill.skill}<span class="config-technique-icon"><Art src={art ? art.icon : undefined} alt="" kind="skill"/></span>{skill.skill}
                      {:else}{m.noTechnique}{/if}
                    </span>
                    {#if member.rules?.initiates}<small>这项秘技用于开战，最后施放。</small>
                    {:else if member.rules?.requiresAttack}<small>由该角色进行场景攻击时生效。</small>{/if}
                    {#if use && member.targets.length}
                      <ConfigSelect label={m.target + ' ' + name} value={use.target ?? ''} items={member.targets.map(target => ({ value: target, label: model.name(target) }))}
                        onchange={value => model.target(member.actor, value)}/>
                    {/if}
                  </div>
                  <div class="config-technique-actions">
                    <Checkbox aria-label={name} checked={!!use} disabled={!member.rules} onCheckedChange={checked => model.toggle(member, checked)}/>
                    {#if use && !member.rules?.initiates}
                      <Button variant="ghost" aria-label={m.up + ' ' + name} disabled={index <= 0} onclick={() => model.moveTechnique(index, -1)}>↑</Button>
                      <Button variant="ghost" aria-label={m.down + ' ' + name} disabled={index >= lastReorderable} onclick={() => model.moveTechnique(index, 1)}>↓</Button>
                    {/if}
                  </div>
                </li>
              {/each}
            </ol>
            <Button variant="outline" onclick={() => model.step = 'party'}>← {m.back}</Button>
          </Card.Root>

          <Card.Root class="config-panel config-stage-panel">
            <div class="config-section-head"><h2>开战设置</h2></div>
            <label class="config-field">{m.initiation}
              <ConfigSelect label={m.initiation} value={initiation.kind === 'entry' ? '' : initiation.kind + '/' + initiation.actor}
                items={initiators} onchange={value => model.selectInitiation(value)}/>
            </label>
            <label class="config-field">{m.seed}<input type="number" min="0" max="4294967295" value={model.draft.seed}
              onchange={event => model.update({ seed: event.currentTarget.valueAsNumber })}/></label>
            {#if model.openingError}<p class="config-error" role="alert">{model.openingError}</p>{/if}
            <div class="config-panel-action">
              <Button class="config-primary-action" disabled={!model.ready || !!model.partyError || !!model.openingError} onclick={() => model.start()}>{m.start}</Button>
            </div>
            <SolverPanel {solver} configuration={() => model.battleConfiguration()}
              disabled={!model.ready || !!model.partyError || !!model.openingError}
              loadingReplay={model.replayLoading} play={replay => model.importSolvedReplay(replay)}/>
          </Card.Root>
        </div>
      {/if}
      {#if model.storage}<p class="config-storage" role="status">{model.storage}</p>{/if}
    </div>
  </main>
{/if}

<Dialog.Root bind:open={presetOpen}>
  <Dialog.Content class="config-dialog" showCloseButton={false}>
    <Dialog.Header><Dialog.Title>{m.preset}</Dialog.Title><Dialog.Description>选择已验证的配置作为编队和场景的起点。</Dialog.Description></Dialog.Header>
    <div class="config-presets">
      {#each presets as scene (scene.value)}
        <Button variant="outline" onclick={() => { model.preset(scene.value); presetOpen = false; }}>{scene.label}</Button>
      {/each}
    </div>
    <Dialog.Footer><Button variant="ghost" onclick={() => presetOpen = false}>{m.close}</Button></Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={confirmClear}>
  <Dialog.Content class="config-dialog" showCloseButton={false}>
    <Dialog.Header><Dialog.Title>{m.clear}</Dialog.Title><Dialog.Description>{m.clearConfirm}</Dialog.Description></Dialog.Header>
    <Dialog.Footer>
      <Button variant="outline" onclick={() => confirmClear = false}>{m.cancel}</Button>
      <Button variant="destructive" onclick={() => { model.clear(); confirmClear = false; }}>{m.confirm}</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

<ConfigurationDetails {detail} onclose={() => selected = undefined} onremove={key => { model.removeEntry(key); selected = undefined; }}/>
