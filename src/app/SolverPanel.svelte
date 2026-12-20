<script lang="ts">
  import { Button } from '$lib/components/ui/button/index.js';
  import { Checkbox } from '$lib/components/ui/checkbox/index.js';
  import type { BattleConfiguration } from '../battle/assemble.js';
  import type { PortableReplay } from '../battle/portable-replay.js';
  import type { SolverProgress, SolverResult } from '../battle/solver.js';
  import type { SolverController } from './solver.svelte.js';

  let { solver, configuration, disabled, loadingReplay, play }: {
    solver: SolverController;
    configuration: () => BattleConfiguration;
    disabled: boolean;
    loadingReplay: boolean;
    play: (replay: PortableReplay) => Promise<void>;
  } = $props();

  const statusText: Record<SolverResult['status'], string> = {
    solved: '目标达成 · 已独立验证',
    'ordinary-win': '已独立验证胜利 · 未达到额外目标',
    budget: '搜索预算耗尽',
    cancelled: '搜索已取消',
    'no-solution-found': '当前搜索范围内未找到胜利路线',
    unsupported: '配置或机制尚不支持',
    'execution-failed': '搜索执行失败',
    'verification-failed': '候选路线独立验证失败',
  };
  const phaseText: Record<SolverProgress['phase'], string> = {
    rollout: '策略试跑', frontier: '扩展备选路线', verification: '独立复验', finished: '搜索结束',
  };

  let target = $state('0');
  let seconds = $state<number | undefined>(30);
  let searchOpening = $state(false);
  const validBudget = $derived(seconds !== undefined && Number.isSafeInteger(seconds) && seconds >= 1 && seconds <= 120);
  const { running, cancelling, status, progress, best, diagnostic } = $derived(solver);

  function start() {
    if (running || disabled || !validBudget || seconds === undefined) return;
    solver.start(configuration(), {
      searchOpening, budget: { ms: seconds * 1_000 }, ...(target === '0' ? { targetCycle: 0 } : {}),
    });
  }

  function download() {
    if (!best) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(best.replay)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'hsr-solver-replay.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

</script>

<section class="solver-panel" aria-label="自动求解">
  <h3>自动求解</h3>
  <div class="solver-settings">
    <label class="config-field">目标
      <select bind:value={target} disabled={running}><option value="0">0T 通关</option><option value="win">通关</option></select>
    </label>
    <label class="config-field">时间预算（秒）
      <input type="number" min="1" max="120" step="1" bind:value={seconds} disabled={running}/>
    </label>
  </div>
  <label class="solver-option"><Checkbox bind:checked={searchOpening} disabled={running}/>搜索秘技与开战配置</label>
  <div class="solver-actions">
    {#if running}
      <Button variant="outline" disabled={cancelling} onclick={() => solver.cancel()}>{cancelling ? '正在取消…' : '取消搜索'}</Button>
    {:else}
      <Button variant="outline" disabled={disabled || !validBudget || loadingReplay} onclick={start}>开始求解</Button>
    {/if}
  </div>
  {#if !validBudget}<p class="config-muted">浏览器预算为 1–120 秒。更长的搜索请用 CLI。</p>{/if}
  {#if running || status}
    <p class="config-muted" role="status">{running ? '求解中' : status && statusText[status]}
      {#if progress}
        {#if running} · {phaseText[progress.phase]}{/if}
        · {(progress.elapsedMs / 1_000).toFixed(1)} 秒 · {progress.nodes} 节点 · {progress.branches} 分支
        {#if progress.elapsedMs > 0} · {(progress.nodes * 1_000 / progress.elapsedMs).toFixed(1)} 节点/秒{/if}
        · 最佳第 {progress.bestWave} 波 / {progress.bestCycle}T
      {/if}
    </p>
  {/if}
  {#if diagnostic}<p class="config-error">{diagnostic}</p>{/if}
  {#if best}
    <p>已验证胜利 · {best.result.cycle}T · {best.result.actionValue.toFixed(2)} AV</p>
    <div class="solver-actions">
      <Button variant="outline" disabled={running || loadingReplay} onclick={() => { if (best) void play(best.replay); }}>查看求解回放</Button>
      <Button variant="ghost" onclick={download}>下载回放</Button>
    </div>
    <details><summary>操作轴</summary><pre>{best.axis}</pre></details>
  {/if}
</section>

<style>
  .solver-panel { display: grid; gap: .65rem; border-top: 1px solid var(--cfg-border, #2b3b4f); padding-top: .85rem; }
  .solver-panel h3, .solver-panel p { margin: 0; }
  .solver-settings, .solver-actions, .solver-option { display: flex; flex-wrap: wrap; gap: .65rem; align-items: center; }
  .solver-settings > label { flex: 1 0 7rem; }
  .solver-settings select { color: inherit; background: var(--cfg-panel, #172334); border: 1px solid var(--cfg-border, #2b3b4f); border-radius: .35rem; padding: .45rem; }
  .solver-option { color: var(--cfg-muted); font-size: .82rem; }
  .solver-panel pre { white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; }
</style>
