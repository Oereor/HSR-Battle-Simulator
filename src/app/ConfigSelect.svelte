<script lang="ts">
  import { Select } from 'bits-ui';
  let { value, label, items, onchange, disabled = false }: { value: string; label: string;
    items: readonly { value: string; label: string }[]; onchange: (value: string) => void; disabled?: boolean } = $props();
</script>
<Select.Root type="single" {value} items={[...items]} {disabled} onValueChange={onchange}>
  <Select.Trigger aria-label={label} class="config-select-trigger">{items.find(item => item.value === value)?.label ?? '—'} <span aria-hidden="true">⌄</span></Select.Trigger>
  <Select.Portal><Select.Content class="config-select-content" sideOffset={5}><Select.Viewport>
    {#each items as item (item.value)}<Select.Item value={item.value} label={item.label} class="config-select-item">{item.label}</Select.Item>{/each}
  </Select.Viewport></Select.Content></Select.Portal>
</Select.Root>
<style>
  :global(.config-select-trigger) { display:flex; justify-content:space-between; gap:12px; width:100%; text-align:left; padding:9px 12px; background:var(--cfg-background); color:var(--cfg-text); border:1px solid var(--cfg-border); border-radius:8px }
  :global(.config-select-trigger:focus-visible) { outline:2px solid var(--cfg-gold); outline-offset:2px }
  :global(.config-select-content) { z-index:100; max-height:320px; max-width:92vw; overflow:auto; background:var(--cfg-panel-raised); border:1px solid var(--cfg-border); color:var(--cfg-text); border-radius:8px; padding:5px; min-width:var(--bits-select-anchor-width) }
  :global(.config-select-item) { padding:9px 12px; cursor:pointer; border-radius:4px }
  :global(.config-select-item[data-highlighted]) { background:var(--cfg-panel-hover); outline:none }
  :global(.config-select-item[data-selected]) { color:var(--cfg-gold) }
</style>
