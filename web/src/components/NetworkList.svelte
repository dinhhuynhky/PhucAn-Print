<script lang="ts" module>
  export interface Network {
    ssid: string;
    rssi: number;
    channel: number;
  }
</script>

<script lang="ts">
  import WifiBars from './WifiBars.svelte';
  import { wifiSignal } from '../lib/wifi-signal';

  let { networks, picked, onpick }: { networks: Network[]; picked: string; onpick: (ssid: string) => void } = $props();
</script>

<ul class="rows">
  {#each networks as n (n.ssid)}
    <li>
      <button type="button" class="line" aria-pressed={picked === n.ssid} onclick={() => onpick(n.ssid)}>
        <span class="grow">{n.ssid}</span>
        <WifiBars bars={wifiSignal(true, n.rssi).bars} />
      </button>
    </li>
  {/each}
</ul>

<style>
  button {
    padding: 10px 12px;
    border: 0;
    background: none;
    text-align: left;
    overflow-wrap: anywhere;
    cursor: pointer;
  }
  button:hover {
    background: var(--surface-2);
  }
  button[aria-pressed='true'] {
    background: var(--accent-soft);
    font-weight: 600;
  }
</style>
