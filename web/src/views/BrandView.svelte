<script lang="ts">
  import { onMount } from 'svelte';
  import { copyAddress, printTestPage } from '../lib/actions';
  import { SHOP_TEL } from '../lib/brand';
  import { caps } from '../lib/caps.svelte';
  import { device } from '../lib/device.svelte';
  import { loadDocs } from '../lib/docs.svelte';
  import { L, t } from '../lib/i18n.svelte';
  import { ownIdentity, postBrand, readBrand, shop } from '../lib/shop.svelte';
  import { askConfirm, toast } from '../lib/ui.svelte';

  // #/brand/<code>: a link the shop sent
  let { code: given = '' }: { code?: string } = $props();
  const id = $derived((shop.brand?.id ?? '').replace(/(....)(....)(....)/, '$1-$2-$3'));

  let code = $state('');
  let name = $state('');
  let address = $state('');
  let phone = $state('');
  let logo = $state.raw<ImageBitmap | HTMLCanvasElement | null>(null);
  let busy = $state(false);
  let dirty = $state(false);
  let ready = $state(false);
  let sheet = $state<HTMLCanvasElement>();

  onMount(async () => {
    code = given;
    await fill();
  });
  async function fill() {
    ready = false; // no typing into fields about to be filled
    const own = await ownIdentity();
    name = own?.name ?? '';
    address = own?.address ?? '';
    phone = own?.phone ?? '';
    logo = own?.logo ?? null;
    dirty = false;
    ready = true;
  }

  async function work(job: () => Promise<unknown>, done: string) {
    busy = true;
    try {
      await job();
      toast(done, 'ok');
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      busy = false;
    }
  }
  const activate = () =>
    work(async () => {
      await postBrand('/activate', JSON.stringify({ code }));
      history.replaceState(null, '', '#/brand');
      await fill();
    }, L('Đã kích hoạt mạch này', 'This board is activated'));
  const save = () =>
    work(async () => {
      const { saveIdentity } = await loadDocs();
      await saveIdentity({ name: name.trim(), address: address.trim(), phone: phone.trim(), logo });
      dirty = false;
    }, L('Đã lưu nhận diện', 'Identity saved'));
  async function reset() {
    if (!(await askConfirm({ title: L('Về nhận diện Phúc An?', 'Back to the Phúc An identity?'), body: L('Logo và thông tin đã nhập bị xóa khỏi mạch. Mã kích hoạt vẫn giữ.', 'The logo and details are removed from the board. The activation stays.'), ok: L('Xóa', 'Remove'), danger: true }))) return;
    await work(async () => {
      await postBrand('/reset', '{}');
      await fill();
    }, L('Đã về nhận diện Phúc An', 'Back to the Phúc An identity'));
  }
  async function pick(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      logo = await (await loadDocs()).readLogo(file);
      dirty = true;
    } catch {
      toast(L('Không đọc được ảnh này. Dùng tệp PNG, JPG hoặc SVG.', 'This picture cannot be read. Use PNG, JPG or SVG.'), 'error');
    }
  }

  // the page as it will print, in place of a drawing that could differ from it
  $effect(() => {
    const own = name.trim() ? { name: name.trim(), address: address.trim(), phone: phone.trim(), logo } : null;
    const c = sheet;
    const p = device.printer;
    if (!c || !ready) return;
    const values = { name: p?.name ?? '', model: p?.model ?? '', serial: '…', pages: '…', date: new Date().toLocaleString('vi-VN'), paper: 'A4', address: location.host, firmware: '…' };
    const wait = setTimeout(async () => {
      const { drawSheet } = await loadDocs();
      const ctx = c.getContext('2d', { alpha: false })!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      drawSheet(ctx, c.width, c.height, values, undefined, own);
    }, 150);
    return () => clearTimeout(wait);
  });
</script>

<h1>{L('Nhận diện riêng', 'Own identity')}</h1>
<p class="muted">{L('Đổi logo, tên, địa chỉ và số điện thoại trên trang in thử thành của anh chị.', 'Your logo, name, address and phone on the test page.')}</p>

{#if !shop.brand}
  <p class="note">{ready ? L('Bản firmware này chưa có phần nhận diện riêng.', 'This firmware does not have this part.') : t('stConnecting')}</p>
{:else if !shop.brand.active}
  <div class="stack">
    <p>{L('Mạch này chưa kích hoạt. Gửi mã máy cho Phúc An để nhận mã kích hoạt.', 'This board is not activated. Send its number to Phúc An to get an activation code.')}</p>
    <ul class="rows">
      <li class="line"><span class="grow"><span class="muted small">{L('Mã máy', 'Board number')}</span><b class="mono id">{id}</b></span>
        <button class="btn" onclick={() => copyAddress(id)}>{L('Chép', 'Copy')}</button></li>
    </ul>
    <form class="stack tight" onsubmit={(e) => { e.preventDefault(); void activate(); }}>
      <label class="field">
        <span class="label">{L('Mã kích hoạt', 'Activation code')}</span>
        <textarea class="input code" rows="3" bind:value={code} placeholder="PA1.…" autocomplete="off" spellcheck="false"></textarea>
      </label>
      <div class="row wrap">
        <button class="btn primary" disabled={busy || !code.trim() || !device.online}>{L('Kích hoạt', 'Activate')}</button>
        <a class="btn" href={`tel:${SHOP_TEL}`}>{L('Gọi Phúc An', 'Call Phúc An')}</a>
      </div>
    </form>
  </div>
{:else if ready}
  <form class="stack" oninput={() => (dirty = true)} onsubmit={(e) => { e.preventDefault(); void save(); }}>
    <label class="field"><span class="label">{L('Tên cửa hàng, công ty', 'Shop or company name')}</span>
      <input class="input" bind:value={name} maxlength="60" required /></label>
    <label class="field"><span class="label">{L('Địa chỉ', 'Address')}</span>
      <input class="input" bind:value={address} maxlength="100" /></label>
    <label class="field"><span class="label">{L('Số điện thoại', 'Phone')}</span>
      <input class="input" type="tel" bind:value={phone} maxlength="30" /></label>
    <div class="field">
      <span class="label">Logo</span>
      <div class="row wrap">
        <label class="btn">{logo ? L('Đổi logo', 'Change logo') : L('Chọn logo', 'Choose a logo')}<input type="file" accept="image/*" onchange={pick} hidden /></label>
        {#if logo}<button class="btn ghost" type="button" onclick={() => { logo = null; dirty = true; }}>{L('Bỏ logo', 'No logo')}</button>{/if}
      </div>
      <span class="muted small">{L('Logo in đen trắng, rộng tối đa 8 cm. Không có logo thì in tên cửa hàng.', 'Printed in black and white, up to 8 cm wide. Without one the name is printed.')}</span>
    </div>
    <div class="row wrap">
      <button class="btn primary" disabled={busy || !name.trim() || !dirty || !device.online}>{busy ? L('Đang lưu…', 'Saving…') : L('Lưu', 'Save')}</button>
      <button class="btn" type="button" disabled={busy || dirty || !shop.brand.own || !caps.connected} onclick={printTestPage}>{t('btnTestPage')}</button>
      {#if shop.brand.own}<button class="btn ghost danger" type="button" disabled={busy} onclick={reset}>{L('Về Phúc An', 'Back to Phúc An')}</button>{/if}
    </div>
    <section>
      <h2>{L('Xem trước', 'Preview')}</h2>
      <canvas bind:this={sheet} width="1240" height="1754" aria-label={L('Trang in thử', 'Test page')}></canvas>
    </section>
  </form>
{/if}

<style>
  h1 + p {
    margin: 4px 0 24px;
  }
  .stack {
    gap: 24px;
  }
  .tight {
    gap: 16px;
  }
  .grow > * {
    display: block;
  }
  .id {
    font-size: 1.25rem;
  }
  .code {
    height: auto;
    padding: 12px 16px;
    font-family: var(--mono);
    overflow-wrap: anywhere;
    resize: none;
  }
  h2 {
    margin-bottom: 12px;
  }
  canvas {
    display: block;
    width: 100%;
    height: auto;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: #fff;
  }
</style>
