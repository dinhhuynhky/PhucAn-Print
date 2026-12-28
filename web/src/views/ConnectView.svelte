<script lang="ts">
  import { onMount } from 'svelte';
  import { board, watchBoard } from '../lib/board.svelte';
  import { device } from '../lib/device.svelte';
  import { copyAddress } from '../lib/actions';
  import { SYSTEMS } from '../lib/systems';
  import { i18n, L, t } from '../lib/i18n.svelte';

  let { system }: { system: string } = $props();
  const s = $derived(SYSTEMS.find((x) => x.id === system) ?? SYSTEMS[0]);
  const text = $derived(i18n.lang === 'en' ? s.en : s.vi);
  const name = $derived(device.printer?.name || t('defaultStation'));
  const ipp = $derived(`http://${board.status?.ip || location.hostname}:631/ipp/print`);
  onMount(watchBoard);
</script>

<h1>{L('In từ thiết bị của bạn', 'Print from your device')}</h1>
<nav aria-label={L('Hệ điều hành', 'Operating system')}>
  {#each SYSTEMS as x (x.id)}
    <a href={`#/connect/${x.id}`} aria-current={x === s ? 'page' : undefined}>{x.name}</a>
  {/each}
</nav>

<ol>
  {#each text.steps as step}
    <li>
      {#if step.includes('{name}')}
        {step.split('{name}')[0]}<b>{name}</b>{step.split('{name}')[1]}
      {:else}
        {step}
      {/if}
    </li>
  {/each}
</ol>
{#if s.copyIpp}
  <div class="addr">
    <span class="grow">{ipp}</span>
    <button class="btn" onclick={() => copyAddress(ipp)}>{t('copyBtn')}</button>
  </div>
{/if}
<p class="note">{text.help}</p>

<style>
  nav {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 16px 0 24px;
  }
  nav a {
    display: grid;
    place-items: center;
    min-height: 44px;
    padding: 0 16px;
    border: 1px solid var(--border);
    border-radius: 22px;
    background: var(--surface);
    color: inherit;
    font-weight: 600;
    text-decoration: none;
  }
  nav a[aria-current] {
    border-color: var(--fill);
    background: var(--accent-soft);
    color: var(--accent);
  }
  ol {
    margin: 0 0 16px;
    padding: 24px 16px 8px;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow);
    list-style: none;
    counter-reset: n;
  }
  li {
    position: relative;
    padding: 0 0 16px 46px;
    counter-increment: n;
  }
  li::before {
    content: counter(n);
    position: absolute;
    left: 0;
    top: -2px;
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border-radius: 50%;
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 600;
  }
  .addr {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 16px;
    padding: 12px 12px 12px 16px;
    border: 1px solid var(--border);
    background: var(--surface);
    border-radius: var(--radius-sm);
  }
  .addr span {
    overflow-wrap: anywhere;
    user-select: all;
  }
</style>
