// node build.mjs            -> ../docs/index.html (GitHub Pages, tải firmware mới nhất từ repo)
// node build.mjs <file>     -> một file HTML chứa sẵn firmware, dùng không cần mạng
// node build.mjs <file> --from <thư mục> -> như trên, lấy firmware ở chỗ khác (bản thử chưa phát hành)
// node build.mjs <file> --no-firmware -> trang tải firmware từ repo, ghi ra <file> (bản xem trước)
import { build } from 'esbuild';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { resolve } from 'node:path';
import { EDITIONS } from './models.js';
const out = process.argv[2] && resolve(process.argv[2]);
const from = process.argv.includes('--from') ? resolve(process.argv[process.argv.indexOf('--from') + 1]) : '../firmware';
if (process.argv[2]?.startsWith('--')) throw new Error('Tham số đầu là tên tệp ra');
process.chdir(new URL('.', import.meta.url).pathname);
const r = await build({ absWorkingDir: process.cwd(), entryPoints: ['app.js'], bundle: true, minify: true, format: 'iife', write: false, target: 'chrome110' });
const js = r.outputFiles[0].text.replaceAll('</script', '<\\/script');
// Màu, chữ, nút lấy từ design system chung; font nhúng thẳng để bản một file chạy không cần mạng.
const SRC = '../web/src/';
const css = (readFileSync(SRC + 'fonts.css', 'utf8') + readFileSync(SRC + 'design.css', 'utf8')).replace(/url\('\.\/(fonts\/[^']+)'\)/g, (_, f) => `url(data:font/woff2;base64,${readFileSync(SRC + f).toString('base64')})`);
const logo = readFileSync(SRC + 'brand/phucan-logo-ngang-mau.svg', 'utf8').replace('<svg', '<svg role="img" aria-label="Cửa hàng máy tính Phúc An"');
let html = readFileSync('index.html', 'utf8').replace('/*DESIGN*/', () => css).replace('<!--LOGO-->', () => logo).replace('/*APP*/', () => js);
let fw = '';
if (out && !process.argv.includes('--no-firmware')) {
  const all = {};
  for (const [id, e] of Object.entries(EDITIONS)) {
    const dir = `${from}/${e.dir}/`;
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
