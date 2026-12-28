<script lang="ts">
  import { i18n, L, setLang, t } from '../lib/i18n.svelte';

  import { savedTheme, setTheme, type Theme } from '../lib/theme';

  let theme = $state(savedTheme());
  const themes = $derived<[Theme, string][]>([['auto', L('Theo máy', 'System')], ['light', L('Sáng', 'Light')], ['dark', L('Tối', 'Dark')]]);
  let { audio, audioSupported, toggleAudio }: { audio: boolean; audioSupported: boolean; toggleAudio: () => void } = $props();
</script>

<h1>{L('Giao diện và âm báo', 'Appearance and sounds')}</h1>
<ul class="rows">
  <li class="line wrap">
    <b class="grow">{L('Nền', 'Theme')}</b>
    <div class="seg">
      {#each themes as [id, label] (id)}
        <button class:on={theme === id} aria-pressed={theme === id} onclick={() => setTheme((theme = id))}>{label}</button>
      {/each}
    </div>
  </li>
  {#if audioSupported}
    <li>
      <label class="line">
        <span class="grow"><b>{t('setSound')}</b><span class="muted small">{t('setSoundHint')}</span></span>
        <input class="switch" type="checkbox" checked={audio} onchange={toggleAudio} />
      </label>
    </li>
  {/if}
  <li class="line wrap">
    <b class="grow">{t('setLanguage')}</b>
    <div class="seg">
      <button class:on={i18n.lang === 'vi'} onclick={() => setLang('vi')}>Tiếng Việt</button>
      <button class:on={i18n.lang === 'en'} onclick={() => setLang('en')}>English</button>
    </div>
  </li>
</ul>

<style>
  h1 {
    margin-bottom: 16px;
  }
  .grow > * {
    display: block;
  }
</style>
