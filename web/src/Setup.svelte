<script lang="ts">
  // First-time setup, served by the board's own hotspot (captive portal). A
  // separate small page: the device UI and pdf.js are not loaded here.
  //
  // What the firmware does (src/wifi.c): it answers POST /api/setup, waits 1 s,
  // then joins the Wi-Fi with its hotspot still on. The hotspot follows the
  // router's channel, so the phone may drop off it. It gives up after 30 s and
  // reopens the hotspot for 10 minutes; once joined, the hotspot closes 30 s later.
  import { onDestroy, onMount } from 'svelte';
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';
  import Eye from '@lucide/svelte/icons/eye';
  import EyeOff from '@lucide/svelte/icons/eye-off';
  import RefreshCw from '@lucide/svelte/icons/refresh-cw';
  import LoaderCircle from '@lucide/svelte/icons/loader-circle';
  import Check from '@lucide/svelte/icons/check';
  import Copy from '@lucide/svelte/icons/copy';
  import logo from './brand/phucan-logo-ngang-mau.svg';
  import logoP from './brand/phucan-logo-P.svg';
  import NetworkList, { type Network } from './components/NetworkList.svelte';
  import AskDialog from './components/AskDialog.svelte';
  import type { SetupStatus } from './lib/board.svelte';
  import { copyText } from './lib/clipboard';
  import { askConfirm, ui } from './lib/ui.svelte';
  import { AP_PREFIX, SHOP_TEL } from './lib/brand';
  import { i18n, L, setLang } from './lib/i18n.svelte';

  type Step = 'welcome' | 'network' | 'password' | 'name' | 'connect' | 'done';
  const STEPS: Step[] = ['network', 'password', 'name', 'connect'];
  let step = $state<Step>('welcome');

  let status = $state<SetupStatus | null>(null);
  let networks = $state<Network[]>([]);
  let scanning = $state(false);
  let scanError = $state('');
  let ssid = $state('');
  let typing = $state(false); // entering a hidden network's name
  let password = $state('');
  let shown = $state(false);
  let name = $state('');
  let savedName = '';
  let error = $state('');
  let copied = $state('');

  const enc = new TextEncoder();
  const ssidOk = $derived(ssid.length > 0 && enc.encode(ssid).length <= 32);
  const passBytes = $derived(enc.encode(password).length);
  const passOk = $derived(passBytes === 0 || (passBytes >= 8 && passBytes <= 63));
  const nameOk = $derived(name.trim().length > 0 && enc.encode(name.trim()).length <= 48);
  const host = $derived(status?.hostname ? `${status.hostname}.local` : '');
  const apName = $derived(status?.ap_name || `${AP_PREFIX}-XXXX`);

  async function get<T>(url: string, ms = 4000): Promise<T> {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), ms);
    try {
      const r = await fetch(url, { cache: 'no-store', signal: stop.signal });
      const j = await r.json();
      if (!r.ok) throw new Error(j.message || `HTTP ${r.status}`);
      return j as T;
    } finally {
      clearTimeout(timer);
    }
  }
  async function post(url: string, body?: unknown): Promise<{ message?: string }> {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.message || `HTTP ${r.status}`);
    return j;
  }

  onMount(async () => {
    document.documentElement.lang = i18n.lang;
    try {
      status = await get<SetupStatus>('/api/setup/status');
      const n = await get<{ name: string }>('/api/printer-name');
      name = savedName = n.name;
    } catch {
      /* the next step asks again */
    }
  });

  function go(s: Step) {
    step = s;
    scrollTo(0, 0);
    if (s === 'network' && !networks.length) void scan();
  }

  async function scan() {
    if (scanning) return;
    scanning = true;
    scanError = '';
    try {
      networks = (await get<{ networks: Network[] }>('/api/setup/scan', 20000)).networks;
    } catch (e) {
      scanError =
        (e as Error).name === 'AbortError' || e instanceof TypeError
          ? L(`Không liên lạc được với mạch. Kiểm tra điện thoại còn ở Wi-Fi ${apName} không.`, `The board does not answer. Check that the phone is still on ${apName}.`)
          : (e as Error).message;
    } finally {
      scanning = false;
    }
  }

  // --- joining
  type Phase = 'sending' | 'joining' | 'lost';
  let phase = $state<Phase>('sending');
  let poll: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => clearTimeout(poll));

  async function join() {
    error = '';
    phase = 'sending';
    go('connect');
    try {
      if (name.trim() !== savedName) {
        await post('/api/printer-name', { name: name.trim() });
        savedName = name.trim();
      }
      await post('/api/setup', { ssid, password, mode: 'dhcp' });
    } catch (e) {
      error =
        e instanceof TypeError
          ? L(`Không gửi được tới mạch. Kết nối lại Wi-Fi ${apName} rồi thử lại.`, `Could not reach the board. Rejoin ${apName} and try again.`)
          : (e as Error).message;
      return go('password');
    }
    phase = 'joining';
    let missed = 0;
    const check = async () => {
      try {
        const s = await get<SetupStatus>('/api/setup/status', 3000);
        missed = 0;
        status = s;
        phase = 'joining';
        if (!s.pending) {
          if (s.error) {
            error =
              s.error === 5
                ? L('Đã vào được Wi-Fi nhưng mạch không lưu được. Thử lại một lần nữa.', 'Joined, but the board could not save it. Try once more.')
                : L(`Không vào được ${ssid}. Thường là sai mật khẩu hoặc mạch ở quá xa bộ phát.`, `Could not join ${ssid}. Usually a wrong password, or the board is too far from the router.`);
            return go('password');
          }
          if (s.connected && s.ip) {
            password = '';
            return go('done');
          }
        }
      } catch {
        // the phone left the hotspot, or the hotspot moved to the router's channel
        if (++missed >= 3) phase = 'lost';
      }
      poll = setTimeout(check, 2000);
    };
    poll = setTimeout(check, 1500);
  }

  async function copy(text: string) {
    if (await copyText(text)) {
      copied = text;
      setTimeout(() => (copied = ''), 2500);
    }
  }

  let handed = $state('');
  async function handover() {
    const ok = await askConfirm({
      title: L('Xóa Wi-Fi và IP đã lưu?', 'Erase the saved Wi-Fi and IP?'),
      body: L('Giữ nút BOOT trên mạch 5 giây trước khi bấm xóa.', 'Hold the BOOT button on the board for 5 seconds first.'),
      ok: L('Xóa Wi-Fi', 'Erase Wi-Fi'),
      danger: true,
    });
    if (!ok) return;
    try {
      handed = (await post('/api/setup/handover')).message || '';
    } catch (e) {
      handed = (e as Error).message;
    }
  }
  const back: Partial<Record<Step, Step>> = { network: 'welcome', password: 'network', name: 'password' };
</script>

<div class="wizard" data-step={step}>
  {#if step === 'welcome'}
    <main>
      <div class="plate"><img src={logo} alt="Cửa hàng máy tính Phúc An" width="240" height="64" /></div>
      <h1>{L('Đưa máy in lên Wi-Fi', 'Put the printer on Wi-Fi')}</h1>
      <p class="lead">
        {L('Mất khoảng 2 phút. Anh chị cần tên và mật khẩu Wi-Fi 2.4 GHz của nơi đặt máy in.', 'About 2 minutes. You need the name and password of the 2.4 GHz Wi-Fi where the printer stands.')}
      </p>
      {#if status?.connected}
        <p class="note">{L('Mạch đang có Wi-Fi. Làm tiếp để đổi sang mạng khác.', 'The board is already on Wi-Fi. Continue to change the network.')}</p>
      {/if}
      <button class="btn primary big block" onclick={() => go('network')}>{L('Bắt đầu', 'Start')}</button>
      <div class="foot small">
        <button class="link" onclick={() => setLang(i18n.lang === 'vi' ? 'en' : 'vi')}>{i18n.lang === 'vi' ? 'English' : 'Tiếng Việt'}</button>
      </div>
      <details>
        <summary>{L('Dành cho kỹ thuật', 'For technicians')}</summary>
        <p class="muted">{apName}{status?.firmware ? `, ${L('phiên bản', 'version')} ${status.firmware}` : ''}</p>
        <div class="foot">
          <a href="/diagnostics.txt">{L('Nhật ký', 'Log')}</a>
          <button class="link" onclick={handover}>{L('Xóa Wi-Fi để bàn giao', 'Erase Wi-Fi for handover')}</button>
        </div>
        {#if handed}<p class="note" role="status">{handed}</p>{/if}
      </details>
    </main>
  {:else}
    <header>
      {#if back[step]}
        <button class="icon-btn" onclick={() => go(back[step]!)} aria-label={L('Quay lại', 'Back')}><ArrowLeft size={22} /></button>
      {:else}
        <span class="plate p"><img src={logoP} alt="Phúc An" width="22" height="25" /></span>
      {/if}
      {#if step !== 'done'}
        {@const at = STEPS.indexOf(step)}
        <div class="steps" role="img" aria-label={L(`Bước ${at + 1} trên ${STEPS.length}`, `Step ${at + 1} of ${STEPS.length}`)}>
          {#each STEPS as s, i (s)}<span class:past={i <= at}></span>{/each}
        </div>
      {/if}
    </header>
    <main>
      {#if step === 'network'}
        <h1>{L('Chọn Wi-Fi', 'Choose the Wi-Fi')}</h1>
        <p class="lead">{L('Mạch chỉ dùng được Wi-Fi 2.4 GHz.', 'The board only works on 2.4 GHz Wi-Fi.')}</p>
        {#if scanning && !networks.length}
          <p class="wait"><LoaderCircle class="spin" size={20} /> {L('Đang tìm Wi-Fi quanh đây…', 'Looking for Wi-Fi nearby…')}</p>
        {:else if networks.length && !typing}
          <NetworkList
            {networks}
            picked={ssid}
            onpick={(v) => {
              ssid = v;
              password = '';
              error = '';
              go('password');
            }}
          />
        {:else if !typing && !scanError}
          <p class="note">{L('Không thấy mạng 2.4 GHz nào. Đưa mạch lại gần bộ phát rồi tìm lại.', 'No 2.4 GHz network found. Move the board closer to the router and search again.')}</p>
        {/if}
        {#if scanError}<p class="note err" role="alert">{scanError}</p>{/if}
        {#if typing}
          <form
            onsubmit={(e) => {
              e.preventDefault();
              if (ssidOk) go('password');
            }}
          >
            <label class="field">
              <span class="label">{L('Tên Wi-Fi', 'Wi-Fi name')}</span>
              <input class="input" enterkeyhint="next" bind:value={ssid} maxlength="32" autocomplete="off" autocapitalize="off" spellcheck="false" />
            </label>
            <button class="btn primary big block" disabled={!ssidOk}>{L('Tiếp tục', 'Continue')}</button>
          </form>
        {/if}
        <div class="pair">
          <button class="btn" onclick={() => { typing = false; void scan(); }} disabled={scanning}><RefreshCw size={17} /> {L('Tìm lại', 'Search again')}</button>
          {#if !typing}<button class="btn" onclick={() => { typing = true; ssid = ''; }}>{L('Nhập tên mạng', 'Type the name')}</button>{/if}
        </div>
      {:else if step === 'password'}
        <h1>{L('Nhập mật khẩu', 'Enter the password')}</h1>
        <p class="lead">{L('Wi-Fi', 'Wi-Fi')} <b>{ssid}</b></p>
        {#if error}<p class="note err" role="alert">{error}</p>{/if}
        <form
          onsubmit={(e) => {
            e.preventDefault();
            if (passOk) go('name');
          }}
        >
          <div class="field">
            <label class="label" for="pass">{L('Mật khẩu Wi-Fi', 'Wi-Fi password')}</label>
            <div class="secret">
              <input id="pass" class="input" enterkeyhint="next" type={shown ? 'text' : 'password'} bind:value={password} maxlength="63" autocomplete="off" autocapitalize="off" spellcheck="false" />
              <button type="button" class="icon-btn" onclick={() => (shown = !shown)} aria-label={shown ? L('Ẩn mật khẩu', 'Hide password') : L('Hiện mật khẩu', 'Show password')}>
                {#if shown}<EyeOff size={20} />{:else}<Eye size={20} />{/if}
              </button>
            </div>
            <span class="small {passOk ? 'muted' : 'err'}">
              {passOk ? L('Để trống nếu Wi-Fi không có mật khẩu.', 'Leave empty if the Wi-Fi has no password.') : L('Mật khẩu Wi-Fi có từ 8 đến 63 ký tự.', 'A Wi-Fi password has 8 to 63 characters.')}
            </span>
          </div>
          <button class="btn primary big block" disabled={!passOk}>{L('Tiếp tục', 'Continue')}</button>
        </form>
      {:else if step === 'name'}
        <h1>{L('Đặt tên máy in', 'Name the printer')}</h1>
        <p class="lead">{L('Điện thoại và máy tính sẽ thấy tên này khi tìm máy in.', 'Phones and computers show this name when they look for a printer.')}</p>
        <form
          onsubmit={(e) => {
            e.preventDefault();
            if (nameOk) void join();
          }}
        >
          <label class="field">
            <span class="label">{L('Tên máy in', 'Printer name')}</span>
            <input class="input" enterkeyhint="go" bind:value={name} placeholder={L('Ví dụ: Máy in quầy thu ngân', 'For example: Front desk printer')} autocomplete="off" />
            {#if name.trim() && !nameOk}<span class="small err">{L('Tên quá dài, hãy rút ngắn lại.', 'Too long, please shorten it.')}</span>{/if}
          </label>
          <button class="btn primary big block" disabled={!nameOk}>{L('Lưu và kết nối', 'Save and connect')}</button>
        </form>
      {:else if step === 'connect'}
        <h1>{phase === 'lost' ? L('Mất liên lạc với mạch', 'Lost touch with the board') : L('Đang kết nối', 'Connecting')}</h1>
        {#if phase === 'lost'}
          <p class="lead">{L('Thường là điện thoại đã tự rời Wi-Fi của mạch. Mạch vẫn đang tự kết nối.', 'Usually the phone left the board’s Wi-Fi by itself. The board keeps connecting.')}</p>
          <ol class="todo">
            <li>{L('Vào phần Wi-Fi của điện thoại.', 'Open the phone’s Wi-Fi settings.')}</li>
            <li>{L('Còn thấy', 'If you still see')} <b>{apName}</b> {L('thì chọn lại rồi quay về trang này để xem kết quả.', 'join it again and come back here for the result.')}</li>
            <li>
              {L('Không thấy nữa là mạch đã vào Wi-Fi. Chuyển điện thoại sang', 'If it is gone, the board has joined. Switch the phone to')} <b>{ssid}</b>{#if host}{L(' rồi mở', ' and open')} <a href={`http://${host}/`}>http://{host}/</a>{:else}{L(', bấm In trong ảnh hoặc tệp và chọn', ', tap Print on a photo or file and choose')} <b>{name.trim()}</b>{/if}.
            </li>
          </ol>
          <p class="wait small muted"><LoaderCircle class="spin" size={18} /> {L('Vẫn đang thử liên lạc lại…', 'Still trying to reach it…')}</p>
        {:else}
          <p class="lead">{L('Tối đa 30 giây. Giữ điện thoại ở trang này.', 'Up to 30 seconds. Keep the phone on this page.')}</p>
          <ul class="checks">
            <li class="yes"><Check size={18} /> {L('Đã lưu tên', 'Name saved')} <b>{name.trim()}</b></li>
            <li class:yes={phase === 'joining'}>
              {#if phase === 'sending'}<LoaderCircle class="spin" size={18} />{:else}<Check size={18} />{/if}
              {L('Gửi thông tin Wi-Fi tới mạch', 'Send the Wi-Fi details to the board')}
            </li>
            <li class:idle={phase === 'sending'}><LoaderCircle class={phase === 'joining' ? 'spin' : ''} size={18} /> {L('Mạch vào Wi-Fi', 'The board joins')} <b>{ssid}</b></li>
          </ul>
        {/if}
      {:else}
        <h1>{L('Máy in đã lên Wi-Fi', 'The printer is on Wi-Fi')}</h1>
        <p class="lead">
          {L('Wi-Fi của mạch sẽ tắt sau khoảng 30 giây. Chép địa chỉ dưới đây trước.', 'The board’s own Wi-Fi closes in about 30 seconds. Copy the address first.')}
        </p>
        {#each [status?.ip, host].filter(Boolean) as a (a)}
          {@const url = `http://${a}/`}
          <div class="addr">
            <a href={url} class="grow">{url}</a>
            <button class="btn" onclick={() => copy(url)}>
              {#if copied === url}<Check size={17} /> {L('Đã chép', 'Copied')}{:else}<Copy size={17} /> {L('Chép', 'Copy')}{/if}
            </button>
          </div>
        {/each}
        <ol class="todo">
          <li>{L('Chuyển điện thoại về Wi-Fi', 'Switch the phone back to')} <b>{ssid}</b>.</li>
          <li>{L('Mở địa chỉ trên để in và cài đặt. Thêm trang vào màn hình chính để lần sau mở nhanh.', 'Open the address above to print and change settings. Add the page to your home screen.')}</li>
          <li>{L('Cắm máy in vào cổng USB của mạch nếu chưa cắm.', 'Plug the printer into the board’s USB port if it is not yet.')}</li>
        </ol>
        <p class="note">
          {L(`Sau này đổi bộ phát Wi-Fi: giữ nút BOOT trên mạch 5 giây, vào Wi-Fi ${apName} rồi mở http://192.168.4.1/setup.`, `If the router changes: hold BOOT on the board for 5 seconds, join ${apName} and open http://192.168.4.1/setup.`)}
        </p>
        <p class="muted small">{L('Cần giúp', 'Need help')}: <a href={`tel:${SHOP_TEL}`}>{SHOP_TEL.replace(/(\d{4})(\d{3})(\d{3})/, '$1.$2.$3')}</a></p>
      {/if}
    </main>
  {/if}
</div>
{#if ui.ask}<AskDialog />{/if}

<style>
  summary {
    min-height: 44px;
    align-content: center;
    color: var(--muted);
    cursor: pointer;
  }
  details .foot {
    justify-content: flex-start;
  }
  .wizard {
    display: flex;
    flex-direction: column;
    min-height: 100vh;
    min-height: 100dvh;
  }
  /* the logo's own colours need white behind them, in the dark too */
  .plate {
    justify-self: start;
    padding: 12px 16px;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: #fff;
  }
  .plate.p {
    padding: 4px 6px;
    border-radius: 10px;
  }
  .plate img {
    display: block;
    max-width: 100%;
    height: auto;
  }
  header {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    max-width: 520px;
    min-height: 64px;
    margin: 0 auto;
    padding: env(safe-area-inset-top) 16px 0;
  }
  header .icon-btn {
    margin-left: -12px;
    color: var(--text);
  }
  .steps {
    display: flex;
    flex: 1;
    gap: 8px;
  }
  .steps span {
    flex: 1;
    height: 4px;
    border-radius: 2px;
    background: var(--surface-3);
  }
  .steps .past {
    background: var(--brand);
  }
  main {
    display: grid;
    gap: 16px;
    align-content: start;
    width: 100%;
    max-width: 520px;
    margin: 0 auto;
    padding: 16px 16px calc(32px + env(safe-area-inset-bottom));
  }
  [data-step='welcome'] main {
    padding-top: calc(32px + env(safe-area-inset-top));
  }
  h1 {
    font-size: 1.75rem;
  }
  .lead {
    margin-top: -8px;
    color: var(--muted);
  }
  .lead b {
    color: var(--text);
    overflow-wrap: anywhere;
  }
  form {
    display: grid;
    gap: 24px;
  }
  .secret {
    position: relative;
  }
  .secret .input {
    padding-right: 54px;
  }
  .secret .icon-btn {
    position: absolute;
    right: 3px;
    top: 3px;
  }
  .pair {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
  }
  .pair .btn {
    flex: 1;
  }
  .wait {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 0;
  }
  .checks,
  .todo {
    display: grid;
    gap: 16px;
    margin: 0;
    padding: 0;
  }
  .todo {
    padding-left: 1.3em;
  }
  .checks {
    list-style: none;
  }
  .checks li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
  }
  .checks b {
    overflow-wrap: anywhere;
  }
  .checks .yes :global(svg) {
    color: var(--ok);
  }
  .checks .idle {
    color: var(--muted);
  }
  .addr {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 8px 8px 16px;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface);
  }
  .addr a {
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 24px;
  }
  .foot a,
  .link {
    display: inline-grid;
    align-items: center;
    min-height: 44px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
  /* computers and tablets: a card in the middle */
  @media (min-width: 700px) {
    .wizard {
      width: 560px;
      min-height: 0;
      margin: 8vh auto 32px;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
      box-shadow: var(--shadow);
    }
    header,
    main {
      padding-inline: 32px;
    }
    main {
      max-width: none;
    }
    header {
      max-width: none;
      padding-top: 8px;
    }
  }
</style>
