import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// `npm run dev` proxies the device API to DEVICE (default: the host build of
// the server, host/airprint_host on port 8631).
// `npm run preview:ui` builds the same pages against preview/mock.ts, a pretend
// board in the browser, for looking at the design. It never goes into the firmware.
const device = process.env.DEVICE || 'http://localhost:8631';
const proxy = Object.fromEntries(
  ['/api', '/events', '/scan', '/ipp', '/eSCL', '/icon.png'].map((p) => [p, { target: device, changeOrigin: true }]),
);

const mock = {
  name: 'phucan-preview',
  transformIndexHtml: () => [{ tag: 'script', attrs: { type: 'module', src: '/preview/mock.ts' }, injectTo: 'head' as const }],
};

export default defineConfig(({ mode }) => {
  const preview = mode === 'preview';
  return {
    base: preview ? './' : '/',
    plugins: [svelte(), ...(preview ? [{ ...mock, transformIndexHtml: { order: 'pre' as const, handler: mock.transformIndexHtml } }] : [])],
    build: {
      outDir: preview ? 'preview/dist' : 'dist',
      rollupOptions: { input: { index: resolve(import.meta.dirname, 'index.html'), setup: resolve(import.meta.dirname, 'setup.html') } },
      target: ['es2020', 'safari14'],
      sourcemap: false,
      chunkSizeWarningLimit: 2500,
      modulePreload: { polyfill: false },
    },
    server: { proxy },
  };
});
