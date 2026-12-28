<script lang="ts">
  import X from '@lucide/svelte/icons/x';
  import { dismiss, ui } from '../lib/ui.svelte';
</script>

<div class="toasts" aria-live="polite">
  {#each ui.toasts as t (t.id)}
    <div class="toast {t.kind}">
      <span class="grow">{t.text}</span>
      {#each t.actions as a}
        <button
          class="btn ghost act"
          onclick={() => {
            dismiss(t.id);
            a.run();
          }}>{a.label}</button
        >
      {/each}
      <button class="icon-btn" aria-label="Dismiss" onclick={() => dismiss(t.id)}><X size={16} /></button>
    </div>
  {/each}
</div>

<style>
  /* bottom left: dialogs keep their buttons on the right */
  .toasts {
    position: fixed;
    left: 18px;
    bottom: 18px;
    bottom: max(18px, env(safe-area-inset-bottom));
    z-index: 100;
    display: grid;
    gap: 8px;
    width: min(420px, calc(100vw - 24px));
  }
  .toast {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 9px 8px 9px 14px;
    border-radius: 12px;
    background: var(--text);
    border: 1px solid var(--border);
    color: #f8fafc;
    box-shadow: var(--shadow-lg);
    animation: up 0.18s ease-out;
    font-weight: 500;
  }
  .toast.error {
    background: var(--err);
    border-color: transparent;
    color: #fff;
  }
  .toast .icon-btn {
    color: inherit;
    opacity: 0.7;
    margin: -9px -4px -9px 0;
  }
  .act {
    color: inherit;
    min-height: 44px;
    margin-block: -9px;
    padding: 0 10px;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .act:hover:not(:disabled) {
    background: rgba(127, 127, 127, 0.2);
  }
  @keyframes up {
    from {
      transform: translateY(8px);
      opacity: 0;
    }
  }
  /* phones: at the top, clear of the full-screen dialogs' buttons */
  @media (max-width: 760px) {
    .toasts {
      right: 12px;
      left: 12px;
      bottom: auto;
      top: max(12px, env(safe-area-inset-top));
      width: auto;
    }
  }
</style>
