<script lang="ts">
  interface Props {
    src: string | undefined;
    alt: string;
    fallback?: string | undefined;
    kind?: 'buff' | 'debuff' | 'other' | 'unit' | 'skill';
  }
  let { src, alt, fallback, kind = 'unit' }: Props = $props();
  let failed = $state<string[]>([]);
  const path = $derived([src, fallback].find(candidate => candidate && !failed.includes(candidate)));
</script>

{#if path}
  {#key path}
    <img src={path} {alt} draggable="false"
      onerror={(event) => failed.push(event.currentTarget.getAttribute('src')!)} />
  {/key}
{:else}
  <svg viewBox="0 0 32 32" role="img" aria-label={alt || undefined} aria-hidden={!alt}
    fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">
    <path d="M16 1 31 16 16 31 1 16Z" fill="currentColor" opacity=".16"/>
    {#if kind === 'buff' || kind === 'debuff'}
      <path transform={kind === 'debuff' ? 'rotate(180 16 16)' : undefined}
        d="m9 16 7-7 7 7M9 23l7-7 7 7" stroke-width="3"/>
    {:else if kind === 'unit'}
      <circle cx="16" cy="12" r="5"/>
      <path d="M7 25q9-12 18 0"/>
    {:else if kind === 'skill'}
      <path d="M19 3 7 19h7l-1 10 12-16h-7Z" fill="currentColor"/>
    {:else}
      <path d="m16 5 3 8 8 3-8 3-3 8-3-8-8-3 8-3Z" fill="currentColor"/>
    {/if}
  </svg>
{/if}

<style>
  img, svg { display: block; width: 100%; height: 100%; object-fit: contain; }
</style>
