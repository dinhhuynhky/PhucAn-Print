<script lang="ts">
  import { ui } from '../lib/ui.svelte';
  import { t } from '../lib/i18n.svelte';

  const q = $derived(ui.ask!);
  // svelte-ignore state_referenced_locally
  let value = $state(ui.ask!.value ?? '');
  let box: HTMLDialogElement;

  $effect(() => {
    box.showModal();
  });
  function answer(a: string | null) {
    const { resolve } = q;
    ui.ask = null;
    resolve(a);
  }
</script>

<dialog
  bind:this={box}
  aria-labelledby="ask-title"
  oncancel={(e) => {
    e.preventDefault();
    answer(null);
  }}
>
  <form
    onsubmit={(e) => {
      e.preventDefault();
      if (q.value === undefined || value.trim()) answer(value.trim());
    }}
  >
    <h2 id="ask-title">{q.title}</h2>
    {#if q.body}<p class="muted">{q.body}</p>{/if}
    {#if q.value !== undefined}<input class="input" bind:value aria-labelledby="ask-title" />{/if}
    <div class="acts">
      <button class="btn" type="button" onclick={() => answer(null)}>{t('btnCancel')}</button>
      <button class="btn {q.danger ? 'danger' : 'primary'}">{q.ok}</button>
    </div>
  </form>
</dialog>

<style>
  dialog {
    inset: 0 0 var(--kb);
    margin: auto;
    max-height: calc(100dvh - var(--kb) - 24px);
    width: min(420px, calc(100vw - 32px));
    padding: 24px;
    border: 0;
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow-lg);
  }
  dialog::backdrop {
    background: var(--scrim);
  }
  form {
    display: grid;
    gap: 16px;
  }
  h2 {
    overflow-wrap: anywhere;
  }
  .acts {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    margin-top: 4px;
  }
  .acts .btn {
    white-space: normal;
  }
</style>
