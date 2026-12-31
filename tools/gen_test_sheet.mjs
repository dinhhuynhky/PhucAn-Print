// Draws the test page (web/src/lib/test-sheet.ts) once, without its values, and
// packs it with the letters for the values into components/printers/test_sheet_data.c,
// so that the button on the board prints the same page as the web UI.
//
//   cd web && npm ci && node ../tools/gen_test_sheet.mjs [preview.png]
//
// Needs Playwright with Chromium and the font Inter (SIL Open Font License).
// The C file is committed: firmware builds do not run this.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const root = new URL('..', import.meta.url).pathname;
const require = createRequire(root + 'web/');
const { build } = await import(pathToFileURL(require.resolve('vite')).href);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = createRequire(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim() + '/')('playwright'));
}
const [bundle] = [
  await build({
    root: root + 'web',
    configFile: false,
    logLevel: 'error',
    build: { write: false, minify: false, lib: { entry: root + 'web/src/lib/test-sheet.ts', formats: ['iife'], name: 'sheet' } },
  }),
].flat();
const browser = await chromium.launch();
const page = await browser.newPage();
await page.addScriptTag({ content: bundle.output[0].code });

const W = 2480;
const H = 3507;
const LETTERS =
  ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~…' +
  'ÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐ' +
  'àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ';
const out = await page.evaluate(
  async ({ W, H, LETTERS }) => {
    const family = 'Inter';
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d', { willReadFrequently: true, alpha: false });
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, W, H);
    const none = { name: '', model: '', serial: '', pages: '', date: '', paper: '', address: '', firmware: '' };
    const { tones, fields } = sheet.drawSheet(ctx, W, H, none, family);
    const px = ctx.getImageData(0, 0, W, H);
    sheet.sharpen(px.data, W, 0, H, tones, false);
    ctx.putImageData(px, 0, 0);
    const grey = new Uint8Array(W * H);
    for (let i = 0; i < grey.length; i++) grey[i] = px.data[i * 4];

    // the letters of the values
    const size = fields.name.size;
    const up = Math.ceil(size * 1.12);
    const h = up + Math.ceil(size * 0.3);
    const g = document.createElement('canvas').getContext('2d', { willReadFrequently: true, alpha: false });
    const glyphs = [];
    for (const c of [...LETTERS].sort((a, b) => a.codePointAt(0) - b.codePointAt(0))) {
      g.font = `600 ${size}px ${family}`;
      const w = Math.max(1, Math.round(g.measureText(c).width));
      g.canvas.width = w;
      g.canvas.height = h;
      g.fillStyle = '#fff';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#000';
      g.font = `600 ${size}px ${family}`;
      g.fillText(c, 0, up);
      const d = g.getImageData(0, 0, w, h).data;
      const bytes = [];
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x += 8) {
          let b = 0;
          for (let k = 0; k < 8 && x + k < w; k++) if (d[(y * w + x + k) * 4] < 140) b |= 0x80 >> k;
          bytes.push(b);
        }
      glyphs.push({ code: c.codePointAt(0), w, bytes });
    }
    let s = '';
    for (let i = 0; i < grey.length; i += 32768) s += String.fromCharCode(...grey.subarray(i, i + 32768));
    return { grey: btoa(s), fields, glyphs, up, h, inter: document.fonts.check(`600 20px ${family}`), png: canvas.toDataURL() };
  },
  { W, H, LETTERS },
);
await browser.close();
if (process.argv[2]) writeFileSync(process.argv[2], Buffer.from(out.png.split(',')[1], 'base64'));

// Rows: a repeat count, then runs of one grey until the row is full. Lengths and
// counts are 1 byte, or 2 with the top bit of the first set (big endian). Most
// runs alternate black and white, so a run is one number, (length << 1 | other),
// where "other" is followed by the grey and everything else flips black/white.
const grey = Buffer.from(out.grey, 'base64');
const data = [];
const number = (n) => (n < 128 ? data.push(n) : data.push(0x80 | (n >> 8), n & 255));
for (let y = 0; y < H; ) {
  const row = grey.subarray(y * W, (y + 1) * W);
  let n = 1;
  while (y + n < H && row.equals(grey.subarray((y + n) * W, (y + n + 1) * W))) n++;
  number(n);
  let flip = 255; // what the next plain run is
  for (let x = 0; x < W; ) {
    let e = x + 1;
    while (e < W && row[e] === row[x]) e++;
    const other = row[x] !== flip;
    number(((e - x) << 1) | (other ? 1 : 0));
    if (other) data.push(row[x]);
    flip = row[x] === 255 ? 0 : 255;
    x = e;
  }
  y += n;
}

const bytes = (a) => {
  let s = '';
  for (let i = 0; i < a.length; i += 32) s += '    ' + a.slice(i, i + 32).join(',') + ',\n';
  return s;
};
const letters = out.glyphs.flatMap((g) => g.bytes);
let at = 0;
const table = out.glyphs.map((g) => {
  const s = `{0x${g.code.toString(16)},${g.w},${at}}`;
  at += g.bytes.length;
  return s;
});
const field = Object.entries(out.fields).map(
  ([k, f]) => `    {offsetof(printer_test_info_t, ${k}), ${Math.round(f.x)}, ${Math.round(f.y) - out.up}, ${Math.floor(f.w)}},`,
);
writeFileSync(
  root + 'components/printers/test_sheet_data.c',
  `// Generated by tools/gen_test_sheet.mjs from web/src/lib/test-sheet.ts. Do not edit.
// The lettering is the font Inter, (c) The Inter Project Authors, SIL Open Font License 1.1.
#include "test_sheet.h"

const test_sheet_field_t test_sheet_fields[TEST_SHEET_FIELDS] = {
${field.join('\n')}
};
const int test_sheet_glyph_height = ${out.h};
const int test_sheet_nglyphs = ${out.glyphs.length};
const test_sheet_glyph_t test_sheet_glyphs[] = {
${table.reduce((s, t, i) => s + (i % 8 ? '' : '    ') + t + (i % 8 === 7 || i === table.length - 1 ? ',\n' : ','), '')}};
const uint8_t test_sheet_glyph_bits[] = {
${bytes(letters)}};
const uint8_t test_sheet_rows[] = {
${bytes(data)}};
`,
);
console.log(`page ${data.length} bytes, letters ${letters.length} bytes, Inter: ${out.inter}`);
