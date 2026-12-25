// node build.mjs            -> ../docs/index.html (GitHub Pages, tải firmware mới nhất từ repo)
// node build.mjs <file>     -> một file HTML chứa sẵn firmware, dùng không cần mạng
import { build } from 'esbuild';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { EDITIONS } from './models.js';
process.chdir(new URL('.', import.meta.url).pathname);
const r = await build({ entryPoints: ['app.js'], bundle: true, minify: true, format: 'iife', write: false, target: 'chrome110' });
const js = r.outputFiles[0].text.replaceAll('</script', '<\\/script');
let html = readFileSync('index.html', 'utf8').replace('/*APP*/', () => js);
const out = process.argv[2];
let fw = '';
if (out) {
  const all = {};
  for (const [id, e] of Object.entries(EDITIONS)) {
    const dir = `../firmware/${e.dir}/`;
    if (!existsSync(dir + 'version.json')) throw new Error('Chưa build bản ' + id);
    const info = JSON.parse(readFileSync(dir + 'version.json'));
    if (info.profile !== id || createHash('sha256').update(readFileSync(dir + 'firmware.bin')).digest('hex') !== info.sha256) throw new Error('Sai firmware ' + id);
    const files = {};
    for (const f of ['bootloader.bin', 'partitions.bin', 'ota_data_initial.bin', 'firmware.bin']) files[f] = gzipSync(readFileSync(dir + f), { level: 9 }).toString('base64');
    all[id] = { version: info.version, files };
  }
  fw = `<script>globalThis.PHUCAN_FIRMWARE=${JSON.stringify(all)}</script>`;
}
html = html.replace('<!--FIRMWARE-->', () => fw);
writeFileSync(out || '../docs/index.html', html);
console.log(out || 'docs/index.html', Math.round(html.length / 1024), 'KB');
