import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// `npm run dev` proxies the device API to DEVICE (default: the host build of
// the server, host/airprint_host on port 8631).
// `npm run build` makes the device UI, then the setup page (--mode setup).
// `npm run preview:ui` builds the same pages against preview/mock.ts, a pretend
// board in the browser, for looking at the design. It never goes into the firmware.
const device = process.env.DEVICE || 'http://localhost:8631';
const proxy = Object.fromEntries(
  ['/api', '/events', '/scan', '/ipp', '/eSCL', '/icon.png'].map((p) => [p, { target: device, changeOrigin: true }]),
);

const mock: Plugin = {
  name: 'phucan-preview',
  transformIndexHtml: {
    order: 'pre',
    handler: () => [{ tag: 'script', attrs: { type: 'module', src: '/preview/mock.ts' }, injectTo: 'head' as const }],
  },
};

// The board closes connections it has no room for (three at a time, fewer while
// printing). A page whose script was refused stays blank, so it loads itself again.
const retry: Plugin = {
  name: 'phucan-retry',
  transformIndexHtml: () => [
    {
      tag: 'script',
      children:
        "addEventListener('error',function(e){var t=e.target.tagName;if((t=='SCRIPT'||t=='LINK'&&e.target.rel=='stylesheet')&&!self.phucanRetry){self.phucanRetry=1;document.body&&(document.body.textContent='Mạch đang bận, trang tự mở lại…');setTimeout(function(){location.reload()},2000)}},true)",
      injectTo: 'head-prepend' as const,
    },
  ],
};

// What GPL-3.0 and MIT ask to come with the firmware, on the board itself.
const licenses: Plugin = {
  name: 'phucan-licenses',
  apply: 'build',
  generateBundle() {
    const read = (name: string) => readFileSync(resolve(import.meta.dirname, '..', name), 'utf8').trim();
    const offer = 'Phúc An Print là phần mềm tự do theo GPL-3.0-or-later. Bạn có quyền nhận mã nguồn đúng phiên bản đang dùng: gọi Phúc An, 0947.353.622, 173 Lý Thái Tổ, P. Long Xuyên, An Giang.';
    this.emitFile({ type: 'asset', fileName: 'giay-phep.txt', source: [offer, read('NOTICE.md'), read('LICENSE.upstream-MIT'), read('LICENSE')].join('\n\n' + '='.repeat(72) + '\n\n') + '\n' });
  },
};

// Dark or light before the first paint.
const theme: Plugin = {
  name: 'phucan-theme',
  transformIndexHtml: () => [
    { tag: 'script', children: readFileSync(resolve(import.meta.dirname, 'src/theme-boot.js'), 'utf8').trim(), injectTo: 'head-prepend' as const },
  ],
};

// The setup page over the board's own Wi-Fi: script, style and logos inside the
// HTML, so a captive portal needs one request to show it.
const inline: Plugin = {
  name: 'phucan-inline',
  enforce: 'post',
  generateBundle(_, bundle) {
    const html = bundle['setup.html'];
    if (html?.type !== 'asset') return;
    let page = String(html.source);
    for (const [name, f] of Object.entries(bundle)) {
      if (f.type === 'chunk') {
        page = page.replace(/<script type="module"[^>]*><\/script>/, '');
        page = page.replace('</body>', () => `<script type="module">${f.code.replaceAll('</script', '<\\/script')}</script></body>`);
      } else if (name.endsWith('.css')) {
        page = page.replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${f.source}</style>`);
      } else continue;
      delete bundle[name];
    }
    html.source = page;
  },
};

export default defineConfig(({ mode }) => {
  const preview = mode === 'preview';
  const setup = mode === 'setup';
  const page = (name: string) => resolve(import.meta.dirname, `${name}.html`);
  return {
    base: preview ? './' : '/',
    plugins: [svelte(), theme, ...(preview ? [mock] : setup ? [inline] : [retry, licenses])],
    build: {
      outDir: preview ? 'preview/dist' : 'dist',
      emptyOutDir: !setup,
      rollupOptions: { input: preview ? { index: page('index'), setup: page('setup') } : { [setup ? 'setup' : 'index']: page(setup ? 'setup' : 'index') } },
      // logos on the first screen need no request
      assetsInlineLimit: (file: string) => (setup ? file.endsWith('.svg') : file.endsWith('logo-P.svg')),
      target: ['es2020', 'safari14'],
      sourcemap: false,
      chunkSizeWarningLimit: 2500,
      modulePreload: { polyfill: false },
    },
    server: { proxy },
  };
});
