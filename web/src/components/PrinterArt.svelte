<script lang="ts">
  // Plain drawings of a kind of printer, never of an exact model: the firmware reports
  // what the printer can do, not what it looks like. Paper and light follow the status.
  import { caps } from '../lib/caps.svelte';
  import { printerStatus } from '../lib/printer-status';

  const kind = $derived(caps.kind);
  const status = $derived(printerStatus());
  const empty = $derived(status.code === 'E02');
  const jam = $derived(status.code === 'E03');
  const printing = $derived(status.printing);
</script>

{#snippet sheet(x: number, y: number, w: number, h: number)}
  <rect class="paper" {x} {y} width={w} height={h} rx="2" />
  <path class="ink" d={`M${x + 10} ${y + 11}h${w - 36}M${x + 10} ${y + 19}h${w - 20}M${x + 10} ${y + 27}h${w - 28}`} />
{/snippet}
{#snippet crumpled(x: number, y: number)}
  <path class="paper jam" d={`M${x} ${y}l4-15 11 6 9-11 10 10 11-8 9 9 10-5 6 14z`} />
{/snippet}

<svg viewBox="0 0 200 150" class={status.tone} class:printing class:away={status.tone === 'err' && !status.code} aria-hidden="true" focusable="false">
  {#if kind === 'none'}
    <!-- nothing attached: an outline and a loose USB plug -->
    <rect class="ghost" x="34" y="34" width="132" height="66" rx="14" />
    <path class="ghost" d="M56 52h88M56 100l-7 16h102l-7-16" />
    <path class="wire" d="M100 146v-9" />
    <rect class="dark" x="92" y="122" width="16" height="16" rx="3" />
    <rect class="metal" x="95" y="113" width="10" height="9" rx="1" />
  {:else}
    <ellipse class="ground" cx="100" cy="140" rx="82" ry="6" />
    {#if kind === 'label'}
      <rect class="body" x="50" y="22" width="100" height="112" rx="18" />
      <path class="panel" d="M50 62V40a18 18 0 0 1 18-18h64a18 18 0 0 1 18 18v22z" />
      <circle class="dark" cx="100" cy="46" r="17" />
      {#if !empty}<circle class="paper" cx="100" cy="46" r="14" /><circle class="dark" cx="100" cy="46" r="5" />{/if}
      <rect class="dark" x="66" y="82" width="68" height="6" rx="3" />
      {#if jam}
        {@render crumpled(65, 101)}
      {:else if !empty}
        <svg x="60" y="85" width="80" height="52">
          <g class="feed">
            <rect class="paper" x="12" y="-6" width="56" height="42" rx="2" />
            <path class="code" d="M22 8v16M26 8v16M32 8v16M35 8v16M41 8v16M47 8v16M50 8v16M57 8v16" />
          </g>
        </svg>
      {/if}
      <circle class="led" cx="136" cy="73" r="3.5" />
    {:else if kind === 'laser'}
      <!-- pages come out on top -->
      <svg x="40" y="0" width="120" height="50">
        {#if jam}
          {@render crumpled(25, 48)}
        {:else if printing}
          <g class="feed up">{@render sheet(24, 8, 72, 60)}</g>
        {/if}
      </svg>
      <path class="panel" d="M46 58l8-16h92l8 16z" />
      <rect class="dark" x="58" y="46" width="84" height="5" rx="2.5" />
      <path class="tray" d="M46 114h108l9 21H37z" />
      {#if !empty}<path class="paper" d="M58 114h84l6 15H52z" />{/if}
      <rect class="body" x="28" y="54" width="144" height="64" rx="14" />
      <path class="seam" d="M44 84h112" />
      <rect class="panel" x="76" y="96" width="48" height="8" rx="4" />
      <circle class="led" cx="154" cy="70" r="4" />
      <circle class="btn-dot" cx="141" cy="70" r="4" />
    {:else}
      <!-- inkjet: paper stands at the back, pages come out in front; a lid when it scans -->
      {#if !empty}<rect class="paper" x="62" y="8" width="76" height="50" rx="2" />{/if}
      <path class="tray" d="M54 26h8v32h-8zM138 26h8v32h-8z" />
      <rect class="body" x="24" y="56" width="152" height="66" rx="14" />
      {#if kind === 'multifunction'}
        <rect class="panel" x="20" y="46" width="160" height="22" rx="9" />
        <path class="seam" d="M34 60h132" />
      {/if}
      <rect class="dark" x="52" y="92" width="96" height="16" rx="5" />
      <path class="tray" d="M54 118h92l7 17H47z" />
      {#if jam}
        {@render crumpled(65, 118)}
      {:else if printing}
        <svg x="56" y="100" width="88" height="38"><g class="feed">{@render sheet(8, -4, 72, 38)}</g></svg>
      {/if}
      <circle class="led" cx="160" cy="82" r="4" />
      <circle class="btn-dot" cx="40" cy="82" r="4" /><circle class="btn-dot" cx="52" cy="82" r="4" />
    {/if}
  {/if}
</svg>

<style>
  svg {
    display: block;
    width: 100%;
    height: auto;
  }
  /* the board does not answer: this is the last thing it said */
  .away {
    opacity: 0.4;
  }
  svg svg {
    width: revert-layer;
    height: revert-layer;
    overflow: hidden;
  }
  .body,
  .panel,
  .tray,
  .paper {
    stroke: var(--art-line);
    stroke-width: 1.25;
    stroke-linejoin: round;
  }
  .body {
    fill: var(--art-1);
  }
  .panel {
    fill: var(--art-2);
  }
  .tray {
    fill: var(--art-3);
  }
  .paper {
    fill: #fff;
  }
  .dark {
    fill: var(--art-4);
  }
  .metal,
  .btn-dot {
    fill: var(--art-line);
  }
  .ground {
    fill: var(--art-3);
    opacity: 0.55;
  }
  .ink,
  .seam,
  .code,
  .wire,
  .ghost {
    fill: none;
    stroke: var(--art-line);
    stroke-width: 2;
    stroke-linecap: round;
  }
  .ink {
    stroke: #c9ced7;
  }
  .code {
    stroke: #3a414d;
    stroke-linecap: butt;
  }
  .ghost {
    stroke-dasharray: 5 6;
  }
  .wire {
    stroke-width: 5;
  }
  .jam {
    stroke: var(--danger);
    stroke-width: 2;
  }
  .led {
    fill: var(--art-line);
  }
  .ok .led {
    fill: var(--success);
  }
  .busy .led {
    fill: var(--busy);
    animation: pulse 1s ease-in-out infinite alternate;
  }
  .warn .led {
    fill: var(--caution);
  }
  .err .led {
    fill: var(--danger);
  }
  .printing .feed {
    animation: down 2.4s ease-out infinite;
  }
  .printing .up {
    animation-name: up;
  }
  @keyframes down {
    from {
      transform: translateY(-40px);
    }
    70%,
    to {
      transform: none;
    }
  }
  @keyframes up {
    from {
      transform: translateY(44px);
    }
    70%,
    to {
      transform: none;
    }
  }
</style>
