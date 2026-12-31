<script lang="ts">
  import { caps } from '../lib/caps.svelte';
  import { defaultPaper, PAPERS, type PaperId } from '../lib/layout';
  import type { MarginMode } from '../lib/print-options';
  import { loadPrintDefaults, savePrintDefaults, type PrintDpi } from '../lib/print-defaults';
  import { L, t } from '../lib/i18n.svelte';

  const saved = loadPrintDefaults();
  let paper = $state<PaperId>(saved.paper && saved.paper in PAPERS ? saved.paper : defaultPaper());
  let marginMode = $state<MarginMode>(saved.marginMode ?? 'normal');
  let darkness = $state(saved.darkness ?? 0);
  let contrast = $state(saved.contrast ?? 0);
  let dpi = $state<PrintDpi | undefined>(saved.dpi);

  const papers = $derived(caps.papers);
  $effect(() => {
    if (papers.length && !papers.includes(paper)) paper = papers[0];
  });
  $effect(() => savePrintDefaults({ ...saved, paper, marginMode, darkness, contrast, dpi }));
  const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
</script>

<h1>{L('Cài đặt in', 'Print settings')}</h1>
<p class="muted intro">
  {L(
    'Giá trị chọn sẵn khi in từ trang này. Lưu trên trình duyệt này, không áp dụng cho lệnh in từ iPhone hay Windows.',
    'Starting values when printing from this page. Kept in this browser; jobs sent from iPhone or Windows are not affected.',
  )}
</p>
<div class="stack card card-pad">
  <label class="field">
    <span class="label">{t('paperCountLbl')}</span>
    <select class="input" bind:value={paper}>
      {#each papers as id (id)}<option value={id}>{PAPERS[id].name} ({PAPERS[id].mm})</option>{/each}
    </select>
  </label>
  {#if !caps.capt && caps.dpis.length > 1}
    <div class="field">
      <span class="label">{t('dpiLbl')}</span>
      <div class="seg">
        <button class:on={dpi === 300} onclick={() => (dpi = 300)}>{t('dpiFast')}</button>
        <button class:on={dpi !== 300} onclick={() => (dpi = 600)}>{t('dpiSharp')}</button>
      </div>
    </div>
  {/if}
  <div class="field">
    <span class="label">{t('marginLbl')}</span>
    <div class="seg">
      <button class:on={marginMode === 'normal'} onclick={() => (marginMode = 'normal')}>{t('marginNormal')}</button>
      <button class:on={marginMode === 'narrow'} onclick={() => (marginMode = 'narrow')}>{t('marginNarrow')}</button>
      <button class:on={marginMode === 'wide'} onclick={() => (marginMode = 'wide')}>{t('marginWide')}</button>
    </div>
  </div>
  <label class="field">
    <span class="label">{t('darknessLbl')} <span class="muted mono">{signed(darkness)}</span></span>
    <input class="range" type="range" min="-30" max="30" step="2" bind:value={darkness} />
  </label>
  <label class="field">
    <span class="label">{t('contrastLbl')} <span class="muted mono">{signed(contrast)}</span></span>
    <input class="range" type="range" min="-30" max="30" step="2" bind:value={contrast} />
  </label>
</div>

<style>
  .intro {
    margin: 8px 0 24px;
  }
  .stack {
    gap: 24px;
    justify-items: start;
  }
  .stack > :global(label) {
    width: 100%;
  }
  input[type='range'] {
    width: 100%;
    height: 44px;
    margin: 0;
    accent-color: var(--fill);
  }
</style>
