<script lang="ts">
  import GenericConfiguration from './GenericConfiguration.svelte';
  import LegacySimulator from './LegacySimulator.svelte';
  import { configText as m } from './phase4-messages.js';
  let research = $state(location.hash === '#research');
</script>
<svelte:window onhashchange={() => { research = location.hash === '#research'; }}/>
{#if research}<a class="research-back" href="#battle">← {m.general}</a><LegacySimulator/>{:else}<GenericConfiguration/>{/if}
<style>.research-back { display:block; color:#ead2a1; background:#111d2e; padding:10px 4vw; text-decoration:none }</style>
