<script lang="ts">
  import CircleCheck from '@lucide/svelte/icons/circle-check';
  import { device } from '../lib/device.svelte';
  import { errorGuide, troubles } from '../lib/printer-status';
  import { L, t } from '../lib/i18n.svelte';
  import JobRows from '../components/JobRows.svelte';

  const list = $derived(troubles());
  const guide = $derived(errorGuide());
  const stopped = $derived((device.printer?.jobs ?? []).filter((j) => j.state === 'aborted'));
  const stepsOf = (code?: string) => guide.find((g) => g.code === code)?.steps ?? [];
</script>

<h1>{L('Báo lỗi', 'Problems')}</h1>

<div class="stack page">
  <section role="status">
    {#if !device.loaded}
      <p class="muted">{t('stConnecting')}</p>
    {:else if !list.length}
      <p class="note fine"><CircleCheck size={22} /><b>{L('Không có lỗi. Máy in sẵn sàng.', 'No problems. The printer is ready.')}</b></p>
    {:else}
      {#each list as s (s.reason ?? s.text)}
        <div class="now {s.tone}">
          <h2>{s.text}{#if s.code}<span class="code">{t('errCode', { code: s.code })}</span>{/if}</h2>
          {#if s.hint}<p>{s.hint}</p>{/if}
          {#if stepsOf(s.code).length}
            <ol>{#each stepsOf(s.code) as step (step)}<li>{step}</li>{/each}</ol>
          {/if}
        </div>
      {/each}
    {/if}
  </section>

  {#if stopped.length}
    <section>
      <h2>{L('Lệnh in bị dừng gần đây', 'Recently stopped jobs')}</h2>
      <JobRows jobs={stopped} />
    </section>
  {/if}

  <section>
    <h2>{L('Bảng mã lỗi', 'Error codes')}</h2>
    <p class="muted small lead">{L('Mạch chỉ báo được lỗi mà máy in gửi về. Có dòng máy không báo kẹt giấy, mở nắp hoặc mực.', 'The board can only show what the printer reports. Some models do not report jams, an open cover or ink.')}</p>
    <ul class="rows">
      {#each guide as g (g.code)}
        <li>
          <details>
            <summary class="line"><b class="mono id">{g.code}</b><span class="grow">{g.name}</span></summary>
            <ol>{#each g.steps as step (step)}<li>{step}</li>{/each}</ol>
          </details>
        </li>
      {/each}
    </ul>
  </section>
</div>

<style>
  h1 {
    margin-bottom: 16px;
  }
  .page {
    gap: 24px;
  }
  .fine {
    display: flex;
    align-items: center;
    gap: 12px;
    background: var(--ok-soft);
    color: var(--ok);
  }
  .now {
    padding: 16px;
    border-radius: var(--radius);
    background: var(--err-soft);
  }
  .now.warn {
    background: var(--warn-soft);
  }
  .now.busy {
    background: var(--surface-2);
  }
  .now + .now {
    margin-top: 12px;
  }
  .now h2 {
    margin: 0 0 4px;
    color: var(--err);
  }
  .now.busy h2 {
    color: var(--text);
  }
  .now.warn h2 {
    color: var(--warn);
  }
  .code {
    margin-left: 8px;
    font-size: 0.875rem;
  }
  ol {
    margin: 8px 0 0;
    padding-left: 24px;
  }
  details ol {
    margin: 0 16px 16px;
  }
  li li + li {
    margin-top: 4px;
  }
  summary {
    cursor: pointer;
  }
  .id {
    width: 40px;
  }
  .lead {
    margin-bottom: 8px;
  }
</style>
