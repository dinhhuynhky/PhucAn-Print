// The test page, drawn in the browser and encoded as URF. The board's own
// button prints the same page: tools/gen_test_sheet.mjs draws this file once
// without the values and packs it into components/printers/test_sheet_data.c.
// Run that again after changing drawSheet().

import logoWide from '../brand/phucan-logo-ngang-mau.svg?raw';
import logoP from '../brand/phucan-logo-P.svg?raw';
import { BRAND, SHOP, SHOP_ADDR, SHOP_TEL } from './brand';
import { paperPixels, PAPERS, type PaperId } from './layout';
import { UrfLineEncoder, urfFileHeader, urfPageHeader } from './urf';

export interface SheetInfo {
  name: string;
  model: string;
  serial: string;
  pages: string;
  date: string;
  paper: string;
  address: string;
  firmware: string;
}

/** A shop's own identity in place of Phúc An's, on an activated board (src/shop_brand.c). */
export interface Identity {
  name: string;
  address: string;
  phone: string;
  logo?: ImageBitmap | HTMLCanvasElement | null;
}
export const LOGO_MM = { w: 80, h: 15 };

export const NOT_REPORTED = 'Máy in không báo';

/** Pages this board has printed; no printer it drives reports its own total. */
export const pageCount = (n: number | undefined) =>
  n === undefined ? NOT_REPORTED : `${n.toLocaleString('vi-VN')} (mạch đếm)`;

export async function renderTestSheet(opts: {
  printerName: string;
  model: string;
  serial?: string;
  pages?: number;
  firmware?: string;
  address?: string;
  paper?: PaperId;
  dpi?: 300 | 600;
  own?: Identity | null;
}): Promise<Blob> {
  const paper: PaperId = opts.paper ?? 'a4';
  const dpi: 300 | 600 = opts.dpi ?? 300;
  const { w: W, h: H } = paperPixels(paper, dpi);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true, alpha: false })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);

  const date = new Date().toLocaleString('vi-VN');
  if (PAPERS[paper].wIn < 5) {
    const lines = [opts.printerName, opts.model, `${PAPERS[paper].mm}, ${dpi} dpi`, date];
    if (opts.serial) lines.splice(2, 0, `SN: ${opts.serial}`);
    drawLabel(ctx, W, H, lines, opts.own?.name.toUpperCase());
    return encode(ctx, W, H, dpi);
  }

  const { tones } = drawSheet(ctx, W, H, {
    name: opts.printerName || BRAND,
    model: opts.model,
    serial: opts.serial || NOT_REPORTED,
    pages: pageCount(opts.pages),
    date,
    paper: `${PAPERS[paper].name}, ${dpi} dpi`,
    address: opts.address || location.host,
    firmware: opts.firmware || '',
  }, undefined, opts.own);
  return encode(ctx, W, H, dpi, tones);
}

export type Box = [x0: number, y0: number, x1: number, y1: number]; // px

/** Draws the A4 page. Coordinates are mm on A4, scaled down to fit other papers. */
export function drawSheet(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  info: SheetInfo,
  family = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  own?: Identity | null,
) {
  const u = Math.min(W / 210, H / 297); // px per mm
  const px = (mm: number) => Math.round(mm * u);
  const pt = (n: number) => (n * 25.4 * u) / 72;
  const tones: Box[] = []; // the parts with greys, see sharpen()
  const fields = {} as Record<keyof SheetInfo, { x: number; y: number; w: number; size: number }>;
  const L = 19;
  const R = 200;

  const box = (x: number, y: number, w: number, h: number) => ctx.fillRect(px(x), px(y), px(x + w) - px(x), px(y + h) - px(y));
  const dots = (mm: number) => Math.max(1, Math.round(mm * u));
  const hline = (x0: number, x1: number, y: number, t = 0.17) => ctx.fillRect(px(x0), px(y), px(x1) - px(x0), dots(t));
  const vline = (x: number, y0: number, y1: number, t = 0.17) => ctx.fillRect(px(x), px(y0), dots(t), px(y1) - px(y0));
  const frame = (x: number, y: number, w: number, h: number, t = 0.17) => {
    hline(x, x + w, y, t);
    ctx.fillRect(px(x), px(y + h) - dots(t), px(x + w) - px(x), dots(t));
    vline(x, y, y + h, t);
    ctx.fillRect(px(x + w) - dots(t), px(y), dots(t), px(y + h) - px(y));
  };
  const font = (size: number, weight = 400) => (ctx.font = `${weight} ${pt(size)}px ${family}`);
  const text = (s: string, x: number, y: number, size: number, weight = 400, align: CanvasTextAlign = 'left', max = 0) => {
    font(size, weight);
    ctx.textAlign = align;
    if (max && ctx.measureText(s).width > max * u) {
      const all = [...s];
      while (all.length && ctx.measureText(all.join('') + '…').width > max * u) all.pop();
      s = all.join('') + '…';
    }
    ctx.fillText(s, x * u, y * u);
    ctx.textAlign = 'left';
  };
  const title = (s: string, x: number, y: number) => text(s, x, y, 9, 700);
  const grey = (k: number) => {
    const v = Math.round(255 * (1 - k));
    return `rgb(${v},${v},${v})`;
  };
  const tone = (x: number, y: number, w: number, h: number) => tones.push([px(x), px(y), px(x + w), px(y + h)]);
  const logo = (svg: string, x: number, y: number, h: number) => {
    const [, , , vh] = svg.match(/viewBox="([^"]+)"/)![1].split(/[ ,]+/).map(Number);
    ctx.save();
    ctx.translate(x * u, y * u);
    ctx.scale((h * u) / vh, (h * u) / vh);
    // each path by its own rule: the letters are overlapping strokes, "evenodd" would cut holes in them
    for (const [tag, d] of svg.matchAll(/<path[^>]*?\sd="([^"]+)"[^>]*>/g))
      ctx.fill(new Path2D(d), tag.includes('fill-rule="evenodd"') ? 'evenodd' : 'nonzero');
    ctx.restore();
  };
  // a wheel of black spokes: they blur together where the printer stops resolving them
  const star = (cx: number, cy: number, r: number, spokes: number) => {
    for (let i = 0; i < spokes; i++) {
      const a = (i * 2 * Math.PI) / spokes;
      ctx.beginPath();
      ctx.moveTo(cx * u, cy * u);
      ctx.arc(cx * u, cy * u, r * u, a, a + Math.PI / spokes);
      ctx.fill();
    }
    ctx.lineWidth = dots(0.25);
    ctx.strokeStyle = '#000';
    ctx.beginPath();
    ctx.arc(cx * u, cy * u, r * u, 0, 2 * Math.PI);
    ctx.stroke();
  };

  ctx.fillStyle = '#000';
  ctx.textBaseline = 'alphabetic';

  // --- registration marks at the four corners
  for (const [x, y, dx, dy] of [[7, 7, 1, 1], [203, 7, -1, 1], [7, 290, 1, -1], [203, 290, -1, -1]]) {
    hline(Math.min(x, x + dx * 6), Math.max(x, x + dx * 6), y, 0.35);
    vline(x, Math.min(y, y + dy * 6), Math.max(y, y + dy * 6), 0.35);
  }

  // --- head
  if (!own) logo(logoWide, L - 1, 9.5, 15);
  else if (own.logo) {
    const k = Math.min(LOGO_MM.w / own.logo.width, LOGO_MM.h / own.logo.height);
    const [w, h] = [own.logo.width * k, own.logo.height * k];
    ctx.drawImage(own.logo, px(L), px(9.5 + (LOGO_MM.h - h) / 2), px(w), px(h));
    tone(L, 9, LOGO_MM.w + 0.5, LOGO_MM.h + 1); // its colours come out as greys
  } else text(own.name, L, 19.5, 17, 800, 'left', LOGO_MM.w);
  text('TRANG KIỂM TRA MÁY IN', R, 17, 17, 800, 'right');
  text('PRINTER TEST PAGE', R, 22.5, 8.5, 500, 'right');
  box(L, 27, R - L, 0.9);

  // --- what is being tested
  const rows: [keyof SheetInfo, string, keyof SheetInfo, string][] = [
    ['name', 'Tên máy in', 'date', 'Ngày in'],
    ['model', 'Dòng máy', 'paper', 'Khổ giấy'],
    ['serial', 'Số SN', 'address', 'Địa chỉ mạng'],
    ['pages', 'Số trang đã in', 'firmware', 'Phiên bản'],
  ];
  rows.forEach(([a, la, b, lb], i) => {
    const y = 33.2 + i * 6.4;
    for (const [key, name, x, vx, end] of [
      [a, la, L, L + 25, 118],
      [b, lb, 122, 145, R],
    ] as [keyof SheetInfo, string, number, number, number][]) {
      text(name, x, y, 8);
      fields[key] = { x: vx * u, y: y * u, w: (end - vx) * u, size: pt(9.5) };
      text(info[key], vx, y, 9.5, 600, 'left', end - vx);
      hline(x, end, y + 2);
    }
  });

  // --- 1 density: steps, then a continuous ramp
  title('1. Độ đậm nhạt', L, 64.5);
  const sw = (R - L) / 11;
  for (let i = 0; i <= 10; i++) {
    ctx.fillStyle = grey(i / 10);
    box(L + i * sw, 67, sw, 11);
    ctx.fillStyle = '#000';
    text(`${i * 10}%`, L + (i + 0.5) * sw, 81.6, 7, 500, 'center');
  }
  frame(L, 67, R - L, 11);
  tone(L, 67, R - L, 11);
  // by hand: a canvas gradient is dithered by the browser, and the printer dithers again
  for (let x = px(L); x < px(R); x++) {
    ctx.fillStyle = grey((x - px(L)) / (px(R) - px(L) - 1));
    ctx.fillRect(x, px(83.5), 1, px(89.5) - px(83.5));
  }
  ctx.fillStyle = '#000';
  frame(L, 83.5, R - L, 6);
  tone(L, 83.5, R - L, 6);

  // --- 3 the round target: 20 greys, 5% apart, dark to light clockwise
  title('3. Hình tròn và 20 mức xám', 68, 97);
  const cx = 110.5;
  const cy = 141.5;
  const inner = 10;
  const ring = 6.3;
  for (let q = 0; q < 4; q++)
    for (let r = 4; r >= 0; r--) {
      ctx.fillStyle = grey(1 - (q * 5 + r) * 0.05);
      ctx.beginPath();
      ctx.moveTo(cx * u, cy * u);
      ctx.arc(cx * u, cy * u, (inner + (r + 1) * ring) * u, (q - 1) * (Math.PI / 2), q * (Math.PI / 2));
      ctx.fill();
    }
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(cx * u, cy * u, inner * u, 0, 2 * Math.PI);
  ctx.fill();
  ctx.strokeStyle = '#000';
  ctx.lineWidth = dots(0.25);
  for (let r = 0; r <= 5; r++) {
    ctx.beginPath();
    ctx.arc(cx * u, cy * u, (inner + r * ring) * u, 0, 2 * Math.PI);
    ctx.stroke();
  }
  const rim = inner + 5 * ring;
  tone(cx - rim - 0.3, cy - rim - 0.3, 2 * rim + 0.6, 2 * rim + 0.6);
  for (let q = 0; q < 4; q++)
    for (let r = 0; r < 5; r++) {
      const k = 1 - (q * 5 + r) * 0.05;
      const a = (q - 0.5) * (Math.PI / 2);
      const d = inner + (r + 0.5) * ring;
      ctx.fillStyle = k > 0.45 ? '#fff' : '#000';
      text(`${Math.round(k * 100)}`, cx + Math.cos(a) * d, cy + Math.sin(a) * d + 1.1, 8, 700, 'center');
    }
  ctx.fillStyle = '#000';
  if (!own) logo(logoP, cx - 5.4, cy - 6, 12);
  hline(cx - rim - 2, cx - rim, cy, 0.25);
  hline(cx + rim, cx + rim + 2, cy, 0.25);

  // --- 2 left column: resolution wheels
  title('2. Độ phân giải', L, 97);
  star(39, 120, 20, 36);
  star(39, 163, 20, 60);

  // --- 4, 5 right column: grid and hairlines
  title('4. Lưới 5 mm', 160, 97);
  for (let i = 0; i <= 8; i++) {
    hline(160, 200, 100 + i * 5, i % 2 ? 0.09 : 0.25);
    vline(160 + i * 5, 100, 140, i % 2 ? 0.09 : 0.25);
  }
  title('5. Nét mảnh', 160, 148.5);
  for (let n = 1; n <= 4; n++) {
    const x = 160 + (n - 1) * 10.2;
    const dot = (n * u * 25.4) / 300;
    text(`${n}`, x + 4, 153.5, 7, 500, 'center');
    for (let i = 0; i < 5; i++) {
      const d = Math.max(1, Math.round(dot));
      ctx.fillRect(px(x) + 3 * i * d, px(155), d, px(12));
      ctx.fillRect(px(x), px(170) + 3 * i * d, px(8), d);
    }
  }

  // --- 6 type
  title('6. Chữ và dấu tiếng Việt', L, 191);
  const sample = `${own ? 'Bản' : 'Phúc An'} in rõ từng nét: ă â đ ê ô ơ ư, ắ ằ ẳ ẵ ặ, 0123`;
  let y = 198;
  for (const size of [14, 11, 9, 7, 5]) {
    text(`${size}`, L, y, 7, 500);
    text(sample, L + 7, y, size, 400, 'left', 135);
    y += size * 0.35 + 2.1;
  }
  box(162, 194, 38, 24);
  ctx.fillStyle = '#fff';
  text(own ? 'In thử' : 'Phúc An', 181, 201.5, 14, 700, 'center');
  text('Chữ trắng nền đen', 181, 207, 9, 500, 'center');
  text('Chữ trắng nền đen', 181, 211.2, 7, 400, 'center');
  text('Chữ trắng nền đen', 181, 214.8, 5, 400, 'center');
  ctx.fillStyle = '#000';

  // --- 7 reading the result
  title('7. Đọc kết quả (máy in laser)', L, 228);
  const hints: [string, string][] = [
    ['Sọc trắng dọc trang', 'Mực sắp hết hoặc đường tia laser bị che.'],
    ['Sọc đen dọc trang', 'Trống xước hoặc gạt mực mòn.'],
    ['Vết lặp lại đều', 'Đo khoảng lặp bằng thước bên trái, so với chu vi trống và các trục.'],
    ['Quệt tay ra mực', 'Cụm sấy chưa đủ nóng hoặc bao lụa hỏng.'],
    ['Nền giấy bị xám', 'Hộp mực, gạt mực hoặc trống đã cũ.'],
  ];
  hints.forEach(([what, why], i) => {
    const hy = 233.5 + i * 5;
    text(what, L, hy, 8, 600);
    text(why, L + 37, hy, 8);
    hline(L, R, hy + 1.5, 0.09);
  });

  // --- rulers: across the page, and down its left edge for repeating marks
  const num = (n: number, x: number, ry: number) => text(`${n}`, x, ry, 6, 500, 'center');
  title('8. Thước 180 mm', L, 264);
  hline(L, L + 180, 272);
  for (let i = 0; i <= 180; i++) {
    const len = i % 10 ? (i % 5 ? 1.5 : 2.3) : 3.5;
    vline(L + i, 272 - len, 272, i % 10 ? 0.09 : 0.17);
    if (i % 10 === 0) num(i / 10, L + i, 275);
  }
  vline(8, 27, 277);
  for (let i = 0; i <= 250; i++) {
    const len = i % 10 ? (i % 5 ? 1.3 : 2) : 3;
    hline(8, 8 + len, 27 + i, i % 10 ? 0.09 : 0.17);
    if (i % 10 === 0) num(i / 10, 12.8, 27.8 + i);
  }

  // --- foot
  box(L, 278.5, R - L, 0.5);
  text(own ? own.name : SHOP, L, 283.5, 9, 700, 'left', 130);
  text(own ? own.address : SHOP_ADDR, L, 287.7, 8, 400, 'left', own ? 180 : 0);
  text((own ? own.phone : SHOP_TEL).replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3'), R, 283.5, 9, 700, 'right');
  if (!own) text(BRAND, R, 287.7, 8, 400, 'right');
  return { tones, fields };
}

// 8 x 8 ordered dither, the same as in components/printers/test_sheet.c
const BAYER = Array.from({ length: 64 }, (_, i) => {
  const x = i & 7;
  const y = i >> 3;
  let v = 0;
  for (let b = 0; b < 3; b++) v = (v << 2) | (((((x ^ y) >> b) & 1) << 1) | ((y >> b) & 1));
  return v * 4 + 2;
});

/**
 * Makes every dot black or white: type by a plain threshold, so it stays sharp, the
 * grey parts by a fine dither. The drivers' own dither at 300 dpi drops light greys.
 * With dither = false the greys stay, for tools/gen_test_sheet.mjs.
 */
export function sharpen(data: Uint8ClampedArray, W: number, y0: number, rows: number, tones: Box[], dither = true) {
  for (let r = 0; r < rows; r++) {
    const y = y0 + r;
    const here = tones.filter((t) => y >= t[1] && y < t[3]);
    for (let x = 0; x < W; x++) {
      const grey = here.some((t) => x >= t[0] && x < t[2]);
      if (grey && !dither) continue;
      const i = (r * W + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = data[i] < (grey ? BAYER[(y & 7) * 8 + (x & 7)] : 140) ? 0 : 255;
    }
  }
}

/**
 * A page of greys as components/printers/test_sheet.c reads it. Rows: a repeat count,
 * then runs of one grey until the row is full. Lengths and counts are 1 byte, or 2 with
 * the top bit of the first set (big endian). Most runs alternate black and white, so a
 * run is one number, (length << 1 | other), where "other" is followed by the grey and
 * everything else flips black/white.
 */
export function packRows(grey: Uint8Array, W: number, H: number): Uint8Array {
  const data: number[] = [];
  const number = (n: number) => (n < 128 ? data.push(n) : data.push(0x80 | (n >> 8), n & 255));
  const same = (a: number, b: number) => {
    for (let x = 0; x < W; x++) if (grey[a * W + x] !== grey[b * W + x]) return false;
    return true;
  };
  for (let y = 0; y < H; ) {
    let n = 1;
    while (y + n < H && same(y, y + n)) n++;
    number(n);
    let flip = 255; // what the next plain run is
    const row = grey.subarray(y * W, (y + 1) * W);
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
  return Uint8Array.from(data);
}

/** The page without its values, packed for the board, whose own button then prints it. */
export function packSheet(own: Identity | null, most = Infinity, family?: string) {
  const [W, H] = [2480, 3507]; // TEST_SHEET_W, TEST_SHEET_H
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true, alpha: false })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  const none = { name: '', model: '', serial: '', pages: '', date: '', paper: '', address: '', firmware: '' };
  const { tones, fields } = drawSheet(ctx, W, H, none, family, own);
  let rows: Uint8Array;
  for (const greyLogo of own?.logo ? [true, false] : [true]) {
    const px = ctx.getImageData(0, 0, W, H);
    sharpen(px.data, W, 0, H, greyLogo ? tones : tones.slice(1), false);
    const grey = new Uint8Array(W * H);
    for (let i = 0; i < grey.length; i++) grey[i] = px.data[i * 4];
    if (own?.logo && greyLogo) {
      // 16 greys are enough for a logo and pack much better
      const [x0, y0, x1, y1] = tones[0];
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) grey[y * W + x] = Math.round(grey[y * W + x] / 17) * 17;
    }
    rows = packRows(grey, W, H);
    if (rows.length <= most) break; // else once more with the logo in plain black and white
  }
  return { rows: rows!, fields, canvas };
}

// Labels and receipts: a frame to check the edges, the details, a density ramp.
function drawLabel(ctx: CanvasRenderingContext2D, W: number, H: number, lines: string[], head = 'PHÚC AN PRINT') {
  const m = Math.round(W * 0.05);
  const h = Math.min(H, W * 1.5) - m * 2; // a receipt roll is long: keep to its top
  const size = Math.round(Math.min(W * 0.052, h * 0.085));
  ctx.fillStyle = ctx.strokeStyle = '#000';
  ctx.lineWidth = Math.max(2, Math.round(W * 0.005));
  ctx.strokeRect(m, m, W - m * 2, h);
  const x = m * 2;
  const w = W - x * 2;
  let y = m + size * 1.7;
  ctx.font = `700 ${Math.round(size * 1.25)}px system-ui, sans-serif`;
  ctx.fillText(head, x, y, w);
  ctx.font = `400 ${size}px system-ui, sans-serif`;
  for (const line of lines) ctx.fillText(line, x, (y += size * 1.45), w);
  y += size * 0.8;
  const ramp = Math.min(size * 3, m + h - y - m / 2);
  for (let i = 0; i < 6; i++) {
    const shade = Math.round(255 - (i / 5) * 255);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(x + (i * w) / 6, y, w / 6, ramp);
    ctx.strokeRect(x + (i * w) / 6, y, w / 6, ramp);
  }
}

// To URF line by line in bands so memory stays light
function encode(ctx: CanvasRenderingContext2D, W: number, H: number, dpi: 300 | 600, tones?: Box[]): Blob {
  const enc = new UrfLineEncoder(W, true);
  const parts: BlobPart[] = [
    urfFileHeader(1) as BlobPart,
    urfPageHeader({ width: W, height: H, dpi, gray: true }) as BlobPart,
  ];
  const band = 256;
  for (let y0 = 0; y0 < H; y0 += band) {
    const rows = Math.min(band, H - y0);
    const { data } = ctx.getImageData(0, y0, W, rows);
    if (tones) sharpen(data, W, y0, rows, tones);
    enc.addRows(data, rows);
    for (const c of enc.take()) parts.push(c as BlobPart);
  }
  for (const c of enc.finish()) parts.push(c as BlobPart);
  ctx.canvas.width = ctx.canvas.height = 1;
  return new Blob(parts);
}
