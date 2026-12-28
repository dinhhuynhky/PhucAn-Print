<script lang="ts" module>
  export type Kind = 'none' | 'laser' | 'label' | 'inkjet' | 'multifunction';
</script>

<script lang="ts">
  // Drawings of a kind of printer. The paper and the light follow the real status:
  // the page passes what the firmware reports.
  import type { Status } from '../lib/printer-status';

  let { kind, dark = false, status }: { kind: Kind; dark?: boolean; status: Status } = $props();
  const empty = $derived(status.code === 'E02');
  const jam = $derived(status.code === 'E03');
  const printing = $derived(status.printing);
  const id = $props.id();
</script>

{#snippet sheet(x: number, y: number, w: number, h: number)}
  <rect class="paper" {x} {y} width={w} height={h} rx="1.5" />
  <path class="ink" d={`M${x + 9} ${y + 9}h${w - 34}M${x + 9} ${y + 16}h${w - 18}M${x + 9} ${y + 23}h${w - 26}`} />
{/snippet}
{#snippet crumpled(x: number, y: number)}
  <path class="paper jam" d={`M${x} ${y}l4-15 11 6 9-11 10 10 11-8 9 9 10-5 6 14z`} />
{/snippet}

<svg viewBox="0 0 240 160" class="{status.tone} {dark ? 'black' : ''}" class:printing class:away={status.tone === 'err' && !status.code} aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="{id}b" x2="0" y2="1"><stop class="b1" /><stop class="b2" offset="1" /></linearGradient>
    <linearGradient id="{id}d" x2="0" y2="1"><stop stop-color="#2f3744" /><stop stop-color="#5a6577" offset="1" /></linearGradient>
  </defs>
  {#if kind === 'none'}
    <!-- nothing attached: an outline and a loose USB plug -->
    <path class="ghost" d="M62 38h116l14 20H48zM40 66a8 8 0 0 1 8-8h144a8 8 0 0 1 8 8v44a8 8 0 0 1-8 8H48a8 8 0 0 1-8-8z" />
    <path class="wire" d="M120 160v-12" />
    <rect fill="#4a5464" x="112" y="133" width="16" height="16" rx="3" />
    <rect fill="#9aa4b4" x="115" y="124" width="10" height="9" rx="1" />
  {:else}
    <ellipse class="ground" cx="120" cy="138" rx="104" ry="12" />
    {#if kind === 'label'}
      <rect fill="url(#{id}b)" x="66" y="18" width="108" height="116" rx="16" />
      <path class="shade" d="M66 60h108v-26a16 16 0 0 0-16-16H82a16 16 0 0 0-16 16z" />
      <rect fill="url(#{id}d)" x="88" y="26" width="64" height="30" rx="8" />
      {#if !empty}<circle class="paper" cx="120" cy="43" r="14" /><circle fill="#5a6577" cx="120" cy="43" r="4.5" />{/if}
      <path class="base" d="M66 122h108v4a12 12 0 0 1-12 12H78a12 12 0 0 1-12-12z" />
      <rect fill="#2f3744" x="82" y="82" width="76" height="7" rx="3.5" />
      {#if jam}
        {@render crumpled(85, 102)}
      {:else if !empty}
        <svg x="80" y="86" width="80" height="58">
          <g class="feed">
            <rect class="paper" x="10" y="-6" width="60" height="46" rx="1.5" />
            <path class="code" d="M22 8v18M26 8v18M32 8v18M35 8v18M41 8v18M47 8v18M50 8v18M57 8v18" />
          </g>
        </svg>
      {/if}
      <circle class="led" cx="160" cy="72" r="3.5" />
    {:else if kind === 'laser'}
      <!-- pages come out on top, blank paper goes in at the front -->
      <path class="top" d="M64 36h112l18 24H46z" />
      <path fill="url(#{id}d)" d="M78 41h84l11 16H67z" />
      <svg x="60" y="0" width="120" height="56">
        {#if jam}
          {@render crumpled(25, 52)}
        {:else if printing}
          <g class="feed up">{@render sheet(26, 10, 68, 56)}</g>
        {/if}
      </svg>
      <path class="base" d="M38 104h164v16a8 8 0 0 1-8 8H46a8 8 0 0 1-8-8z" />
      <rect fill="url(#{id}b)" x="38" y="58" width="164" height="56" rx="8" />
      <path class="seam" d="M48 74h144" />
      <rect class="shade" x="104" y="82" width="32" height="5" rx="2.5" />
      <path fill="#2f3744" d="M76 100h88a4 4 0 0 1 4 4v14H72v-14a4 4 0 0 1 4-4z" />
      {#if !empty}
        <path class="paper" d="M84 112h72l8 34H76z" />
        <path class="ink" d="M84 140h72" />
      {/if}
      <circle class="led" cx="186" cy="66" r="3.5" />
      <circle class="dot" cx="175" cy="66" r="3" />
    {:else}
      <!-- inkjet: paper stands at the back, pages come out in front; a lid when it scans -->
      {#if !empty}<path class="paper" d="M80 10h80l4 46H76z" />{/if}
      <path class="base" d="M72 34h6l-2 22h-8zM162 34h6l4 22h-8z" />
      {#if kind === 'multifunction'}
        <rect class="top" x="26" y="46" width="188" height="20" rx="8" />
        <path class="seam" d="M40 60h160" />
      {/if}
      <path class="base" d="M34 104h172v14a10 10 0 0 1-10 10H44a10 10 0 0 1-10-10z" />
      <rect fill="url(#{id}b)" x="30" y="62" width="180" height="54" rx="9" />
      <path fill="#2f3744" d="M72 90h96a4 4 0 0 1 4 4v22H68V94a4 4 0 0 1 4-4z" />
      <path class="shade" d="M74 116h92l8 20H66z" />
      {#if jam}
        {@render crumpled(85, 122)}
      {:else if printing}
        <svg x="70" y="98" width="100" height="44"><g class="feed">{@render sheet(14, -4, 72, 42)}</g></svg>
      {/if}
      <circle class="led" cx="196" cy="80" r="3.5" />
      <circle class="dot" cx="46" cy="80" r="3.5" /><circle class="dot" cx="58" cy="80" r="3.5" />
    {/if}
  {/if}
</svg>

<style>
  svg {
    --b1: #ffffff;
    --b2: #dde2ea;
    --line: #b9c1cd;
    display: block;
    width: 100%;
    height: auto;
  }
  .black {
    --b1: #626c7b;
    --b2: #434b57;
    --line: #7e8897;
  }
  :global([data-theme='dark']) svg:not(.black) {
    --b1: #e4e8ee;
    --b2: #b4bcc8;
    --line: #8d97a6;
  }
  svg svg {
    width: revert-layer;
    height: revert-layer;
    overflow: hidden;
  }
  .b1 {
    stop-color: var(--b1);
  }
  .b2 {
    stop-color: var(--b2);
  }
  .top {
    fill: var(--b2);
  }
  .shade,
  .dot {
    fill: var(--line);
  }
  .seam {
    fill: none;
    stroke: var(--line);
    stroke-width: 1.5;
  }
  .base {
    fill: #465061;
  }
  .paper {
    fill: #fff;
    stroke: #c3cad5;
  }
  .ground {
    fill: #7f93b5;
    opacity: 0.2;
  }
  .ink {
    fill: none;
    stroke: #c9d0db;
    stroke-width: 2;
  }
  .code {
    stroke: #3a414d;
    stroke-width: 2;
  }
  .ghost {
    fill: none;
    stroke: var(--muted);
    stroke-width: 2;
    stroke-dasharray: 5 6;
  }
  .wire {
    stroke: #9aa4b4;
    stroke-width: 5;
  }
  .jam {
    stroke: var(--danger);
    stroke-width: 2;
  }
  .led {
    fill: var(--line);
  }
  .ok .led {
    fill: var(--success);
  }
  .busy .led {
    fill: var(--sky);
    animation: pulse 1s ease-in-out infinite alternate;
  }
  .warn .led {
    fill: var(--caution);
  }
  .err .led {
    fill: var(--danger);
  }
  /* the board does not answer: this is the last thing it said */
  .away {
    opacity: 0.4;
  }
  .printing .feed {
    animation: down 2.4s ease-out infinite;
  }
  .printing .up {
    animation-name: up;
  }
  @keyframes down {
    from {
      transform: translateY(-46px);
    }
    70%,
    to {
      transform: none;
    }
  }
  @keyframes up {
    from {
      transform: translateY(48px);
    }
    70%,
    to {
      transform: none;
    }
  }
</style>
