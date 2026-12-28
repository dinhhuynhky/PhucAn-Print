<script lang="ts" module>
  export interface Network {
    ssid: string;
    rssi: number;
    channel: number;
  }
</script>

<script lang="ts">
  import CircleCheck from '@lucide/svelte/icons/circle-check';
  import WifiBars from './WifiBars.svelte';
  import { wifiSignal } from '../lib/wifi-signal';
  import { L } from '../lib/i18n.svelte';

  let { networks, picked, onpick }: { networks: Network[]; picked: string; onpick: (ssid: string) => void } = $props();
  const FIRST = 5; // the password field stays near on phones
  let all = $state(false);
  const shown = $derived(all ? networks : networks.filter((n, i) => i < FIRST || n.ssid === picked));
</script>

<ul class="rows">
  {#each shown as n (n.ssid)}
    <li class:on={picked === n.ssid}>
      <button type="button" class="line" aria-pressed={picked === n.ssid} onclick={() => onpick(n.ssid)}>
        <WifiBars bars={wifiSignal(true, n.rssi).bars} />
        <span class="grow"><b>{n.ssid}</b><span class="small muted">{n.rssi} dBm</span></span>
        {#if picked === n.ssid}<CircleCheck size={22} />{/if}
      </button>
    </li>
  {/each}
  {#if shown.length < networks.length}
    <li><button type="button" class="line more" onclick={() => (all = true)}>{L(`Xem thêm ${networks.length - shown.length} mạng`, `Show ${networks.length - shown.length} more`)}</button></li>
  {/if}
</ul>

<style>
  button {
    min-height: 60px;
    border: 0;
    background: none;
    text-align: left;
    overflow-wrap: anywhere;
    cursor: pointer;
  }
  .grow > * {
    display: block;
    line-height: 1.35;
  }
  button:hover {
    background: var(--surface-2);
  }
  .on button {
    border-radius: inherit;
    background: var(--accent-soft);
    box-shadow: inset 0 0 0 1.5px var(--fill);
  }
  .on:first-child {
    border-radius: 15px 15px 0 0;
  }
  .on:last-child {
    border-radius: 0 0 15px 15px;
  }
  .on:first-child:last-child {
    border-radius: 15px;
  }
  .on :global(svg:last-child) {
    flex: none;
    color: var(--accent);
  }
  .more {
    min-height: 48px;
    justify-content: center;
    color: var(--accent);
    font-weight: 600;
  }
</style>
