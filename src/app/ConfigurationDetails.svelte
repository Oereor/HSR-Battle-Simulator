<script lang="ts">
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Dialog from '$lib/components/ui/dialog/index.js';
  import type { describeBuild } from './configuration.svelte.js';
  import { openingArt } from './art.js';
  import { equipmentName, skillTitle } from './catalog.js';
  import { statNames, elementNames, formatStat } from './messages.js';
  import Art from './Art.svelte';

  let { detail, onclose, onremove }: { detail: ReturnType<typeof describeBuild> | undefined;
    onclose: () => void; onremove: (key: string) => void } = $props();
  const relicSlots: Record<number, string> = { 1: '头部', 2: '手部', 3: '躯干', 4: '脚部', 5: '位面球', 6: '连结绳' };
  const skillCategories: Record<string, string> = {
    basic: '普攻', skill: '战技', ultimate: '终结技', talent: '天赋', technique: '秘技',
    enhancedBasic: '强化普攻', enhancedSkill: '强化战技',
  };
</script>

<Dialog.Root open={!!detail} onOpenChange={open => { if (!open) onclose(); }}>
  <Dialog.Content class="config-dialog config-detail-dialog" showCloseButton={false}>
    {#if detail}
      {@const build = detail.entry.build}
      {@const resolved = detail.resolved.ok ? detail.resolved.value : undefined}
      <Dialog.Header class="config-detail-header">
        <span class="config-detail-avatar"><Art src={openingArt(build.avatarId).avatar} alt=""/></span>
        <div>
          <Dialog.Title>{detail.name}</Dialog.Title>
          <Dialog.Description>Lv. {build.level} · {build.eidolon} 星魂{resolved ? ' · ' + elementNames[resolved.player.element] : ''}</Dialog.Description>
        </div>
        <Button variant="ghost" class="config-detail-close" onclick={onclose}>关闭</Button>
      </Dialog.Header>

      {#if resolved}
        <section class="config-detail-section">
          <h3>角色属性</h3>
          <dl class="config-stats">
            {#each Object.entries(resolved.player.stats) as [stat, value] (stat)}
              {#if statNames[stat]}<div><dt>{statNames[stat]}</dt><dd>{formatStat(stat, value)}</dd></div>{/if}
            {/each}
          </dl>
        </section>
      {/if}
      <section class="config-detail-section">
        <h3>光锥</h3>
        {#if build.lightCone}
          <p>{equipmentName(String(build.lightCone.id)) ?? '未收录光锥'} · Lv. {build.lightCone.level} · 叠影 {build.lightCone.rank}</p>
        {:else}<p>未装备光锥</p>{/if}
      </section>
      <section class="config-detail-section">
        <h3>遗器</h3>
        {#if build.relics.length}
          {#if resolved?.player.relicSets.length}
            <p>{resolved.player.relicSets.map(set => (equipmentName(String(set.id)) ?? '未收录套装名称') + ' · ' + set.count + ' 件').join(' / ')}</p>
          {/if}
          <ul class="config-relics">
            {#each build.relics as relic (relic.type)}
              {@const name = equipmentName(relic.tid)}
              <li><strong>{relicSlots[relic.type] ?? '遗器'}</strong>
                <span>{name ? name + ' · ' : ''}+{relic.level}</span>
                <small>{relic.subAffixes.length} 项副属性</small>
              </li>
            {/each}
          </ul>
        {:else}<p>未装备遗器</p>{/if}
      </section>
      <section class="config-detail-section">
        <h3>技能与行迹</h3>
        <p>已点亮 {build.traces.filter(trace => trace.rawLevel > 0).length} 项行迹</p>
        {#if resolved}
          <dl class="config-skill-levels">
            {#each resolved.levels as level (level.skillId)}
              {@const known = Object.entries(resolved.player.skills).find(([, skill]) => skill.id === level.skillId)}
              <div><dt>{skillTitle(level.skillId) ?? known?.[1].name ?? skillCategories[known?.[0] ?? ''] ?? '未收录名称的技能'}</dt>
                <dd>Lv. {level.effective}{level.delta ? '（' + level.raw + ' +' + level.delta + '）' : ''}</dd>
              </div>
            {/each}
          </dl>
        {/if}
      </section>
      {#if detail.diagnostics.length}
        <details class="config-detail-section"><summary>支持诊断</summary>
          <ul>{#each detail.diagnostics as issue, index (index)}<li>{issue.reason}</li>{/each}</ul>
        </details>
      {/if}
      <Dialog.Footer>
        <Button variant="ghost" onclick={() => onremove(build.key)}>删除此配装</Button>
      </Dialog.Footer>
    {/if}
  </Dialog.Content>
</Dialog.Root>
