<script lang="ts">
  import { i18n, L, setLang, t } from '../lib/i18n.svelte';

  let { audio, audioSupported, toggleAudio }: { audio: boolean; audioSupported: boolean; toggleAudio: () => void } = $props();
</script>

<h1>{L('Âm báo và ngôn ngữ', 'Sounds and language')}</h1>
<ul class="rows">
  {#if audioSupported}
    <li>
      <label class="line">
        <span class="grow"><b>{t('setSound')}</b><span class="muted small">{t('setSoundHint')}</span></span>
        <input type="checkbox" checked={audio} onchange={toggleAudio} />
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
    margin-bottom: 18px;
  }
  .grow > * {
    display: block;
  }
  input {
    width: 26px;
    height: 26px;
    accent-color: var(--fill);
  }
</style>
