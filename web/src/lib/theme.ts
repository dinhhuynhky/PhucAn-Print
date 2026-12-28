// Light, dark, or as the phone says. The first paint is set by theme-boot.js, a line of
// script the build puts in every page's <head> (vite.config.ts, flasher/build.mjs).
export type Theme = 'auto' | 'light' | 'dark';
const KEY = 'theme';
const dark = matchMedia('(prefers-color-scheme: dark)');

export function savedTheme(): Theme {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'auto';
  } catch {
    return 'auto';
  }
}
function apply(v = savedTheme()) {
  const now = v === 'auto' ? (dark.matches ? 'dark' : 'light') : v;
  document.documentElement.dataset.theme = now;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', now === 'dark' ? '#1c2026' : '#ffffff');
}
export function setTheme(v: Theme) {
  try {
    if (v === 'auto') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, v);
  } catch {
    /* private browsing: follows the system */
  }
  apply(v);
}
export function followTheme() {
  apply();
  dark.addEventListener?.('change', () => apply());
}
