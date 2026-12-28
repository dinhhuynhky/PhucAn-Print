// The pages the firmware serves besides the web UI: the setup page must work
// alone from the setup hotspot (one file, no other request, no Internet), and
// the addresses of the older built-in pages must lead to a page that exists.
//   python3 tools/gen_web.py && node tools/test_device_pages.mjs
import { existsSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

const c = read('src/airprint_esp.c');
const moved = [...c.matchAll(/\{"(\/[\w-]+)", "\/#\/([\w-]+)"\}/g)].map((m) => [m[1], m[2]]);
assert.deepEqual(moved.map((m) => m[0]).sort(), ['/diagnostics', '/hp-firmware', '/network', '/update']);
const app = read('web/src/App.svelte');
const routes = [...app.match(/const SETTINGS = \[([\s\S]*?)\]/)[1].matchAll(/'([\w-]+)'/g)].map((m) => m[1]);
for (const [from, to] of moved) assert.ok(routes.includes(to), `${from} leads to #/${to}, which the web UI does not have`);
for (const handler of ['dev_http', 'http_handler'])
  assert.match(c.slice(c.indexOf(`static bool ${handler}(`)), /return moved_http\(h,\s*method,\s*path\) \|\| wifi_setup_http/);

const portal = read('src/setup_portal.c');
assert.match(portal, /webui_http\(h, "GET", "\/setup\.html"\)/);
assert.match(portal, /mdns_hostname_get\(host\)[\s\S]{0,120}"hostname", host/);

const dist = new URL('../web/dist/setup.html', import.meta.url);
assert.ok(existsSync(dist), 'web/dist/setup.html is missing: run python3 tools/gen_web.py');
const page = readFileSync(dist, 'utf8');
assert.doesNotMatch(page, /<script[^>]*\ssrc=/i, 'setup page needs another file for its script');
assert.doesNotMatch(page, /<link[^>]*rel=["']?(stylesheet|modulepreload)/i, 'setup page needs another file for its styles');
for (const api of ['/api/setup/status', '/api/setup/scan', '/api/setup/handover', '/api/printer-name'])
  assert.ok(page.includes(api), `setup page does not use ${api}`);
assert.ok(page.includes('PhucAn-Print'), 'setup hotspot name');
assert.doesNotMatch(page, /AirPrint ESP|marion001/i);
console.log('Device pages: setup page self-contained, old addresses lead to the web UI');
