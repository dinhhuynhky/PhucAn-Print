// Generates a crisp 1-page diagnostic & calibration sheet directly in the
// browser and encodes it as URF so users can trigger a test print wirelessly.

import { paperPixels, PAPERS, type PaperId } from './layout';
import { UrfLineEncoder, urfFileHeader, urfPageHeader } from './urf';

export async function renderTestSheet(opts: {
  printerName: string;
  model: string;
  paper?: PaperId;
  dpi?: 300 | 600;
}): Promise<Blob> {
  const paper: PaperId = opts.paper ?? 'a4';
  const dpi: 300 | 600 = opts.dpi ?? 300;
  const { w: W, h: H } = paperPixels(paper, dpi);
  const s = dpi / 300; // scale relative to 300 dpi
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true, alpha: false })!;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  if (PAPERS[paper].wIn < 5) {
    drawLabel(ctx, W, H, [opts.printerName, opts.model, `${PAPERS[paper].mm}, ${dpi} dpi`, new Date().toLocaleString('vi-VN')]);
    return encode(ctx, W, H, dpi);
  }

  const m = Math.round(90 * s);
  const innerW = W - m * 2;
  const innerH = H - m * 2;

  // Outer alignment frame + corner crosshairs
  ctx.strokeStyle = '#111111';
  ctx.lineWidth = Math.max(2, Math.round(3 * s));
  ctx.strokeRect(m, m, innerW, innerH);

  const tick = Math.round(36 * s);
  ctx.lineWidth = Math.max(2, Math.round(2 * s));
  for (const [cx, cy] of [
    [m, m],
    [W - m, m],
    [m, H - m],
    [W - m, H - m],
  ]) {
    ctx.beginPath();
    ctx.moveTo(cx - tick, cy);
    ctx.lineTo(cx + tick, cy);
    ctx.moveTo(cx, cy - tick);
    ctx.lineTo(cx, cy + tick);
    ctx.stroke();
  }

  // Top header block
  const pad = Math.round(64 * s);
  const bx = m + pad;
  let y = m + pad;
  const bw = innerW - pad * 2;

  ctx.fillStyle = '#111111';
  ctx.fillRect(bx, y, bw, Math.round(130 * s));
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${Math.round(52 * s)}px system-ui, -apple-system, sans-serif`;
  ctx.fillText('PHÚC AN PRINT · TRANG KIỂM TRA', bx + Math.round(34 * s), y + Math.round(82 * s));
  y += Math.round(175 * s);

  // Printer metadata table
  ctx.fillStyle = '#111111';
  const rows: [string, string][] = [
    ['Thiết bị in', opts.printerName || 'Phúc An Print'],
    ['Dòng máy / Driver', opts.model || 'Canon LBP2900 (CAPT)'],
    ['Khổ giấy & Độ phân giải', `${PAPERS[paper].name} (${PAPERS[paper].mm}) · ${dpi} DPI · Đen trắng`],
    ['Thời gian in', new Date().toLocaleString('vi-VN')],
    ['Địa chỉ máy chủ', location.origin],
  ];
  for (const [k, v] of rows) {
    ctx.font = `700 ${Math.round(30 * s)}px system-ui, sans-serif`;
    ctx.fillText(k, bx, y);
    ctx.font = `400 ${Math.round(30 * s)}px ui-monospace, Consolas, monospace`;
    ctx.fillText(v, bx + Math.round(520 * s), y);
    y += Math.round(16 * s);
    ctx.strokeStyle = '#cccccc';
    ctx.lineWidth = Math.max(1, Math.round(1.5 * s));
    ctx.beginPath();
    ctx.moveTo(bx, y);
    ctx.lineTo(bx + bw, y);
    ctx.stroke();
    y += Math.round(48 * s);
  }

  y += Math.round(36 * s);

  // 8-step monochrome density ramp
  ctx.fillStyle = '#111111';
  ctx.font = `700 ${Math.round(30 * s)}px system-ui, sans-serif`;
  ctx.fillText('Thang kiểm tra mật độ mực & nửa tông (0% → 100%)', bx, y);
  y += Math.round(28 * s);

  const steps = 8;
  const sw = bw / steps;
  const sh = Math.round(120 * s);
  for (let i = 0; i < steps; i++) {
    const shade = Math.round(255 - (i / (steps - 1)) * 255);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(bx + i * sw, y, sw, sh);
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = Math.max(1, Math.round(2 * s));
    ctx.strokeRect(bx + i * sw, y, sw, sh);
    ctx.fillStyle = i >= 4 ? '#ffffff' : '#111111';
    ctx.font = `700 ${Math.round(24 * s)}px ui-monospace, monospace`;
    ctx.fillText(`${Math.round((i / (steps - 1)) * 100)}%`, bx + i * sw + Math.round(16 * s), y + Math.round(70 * s));
  }
  y += sh + Math.round(80 * s);

  // Typography & Vietnamese sharpness check
  ctx.fillStyle = '#111111';
  ctx.font = `700 ${Math.round(30 * s)}px system-ui, sans-serif`;
  ctx.fillText('Kiểm tra độ nét chữ & dấu tiếng Việt', bx, y);
  y += Math.round(54 * s);

  const sample = 'Tiếng Việt rõ nét: Ă Â Đ Ê Ô Ơ Ư · á à ả ã ạ · 0123456789 · Phúc An Computer';
  for (const pt of [18, 14, 11, 9, 7]) {
    const px = Math.round((pt / 72) * dpi);
    ctx.font = `400 ${px}px system-ui, sans-serif`;
    ctx.fillText(`${pt}pt — ${sample}`, bx, y);
    y += Math.round(px * 1.65);
  }

  y += Math.round(48 * s);
  // Fine horizontal & vertical line sharpness pattern
  ctx.fillStyle = '#111111';
  ctx.font = `700 ${Math.round(28 * s)}px system-ui, sans-serif`;
  ctx.fillText('Kiểm tra đường kẻ mảnh & canh lề', bx, y);
  y += Math.round(32 * s);
  const boxH = Math.round(200 * s);
  ctx.strokeStyle = '#111111';
  for (let i = 0; i < 16; i++) {
    ctx.lineWidth = Math.max(1, Math.round((1 + (i % 4)) * s));
    const lx = bx + Math.round((i / 16) * (bw * 0.45));
    ctx.beginPath();
    ctx.moveTo(lx, y);
    ctx.lineTo(lx, y + boxH);
    ctx.stroke();
  }
  for (let i = 0; i < 12; i++) {
    ctx.lineWidth = Math.max(1, Math.round((1 + (i % 3)) * s));
    const ly = y + Math.round((i / 11) * boxH);
    ctx.beginPath();
    ctx.moveTo(bx + bw * 0.52, ly);
    ctx.lineTo(bx + bw, ly);
    ctx.stroke();
  }

  return encode(ctx, W, H, dpi);
}

// Labels and receipts: a frame to check the edges, the details, a density ramp.
function drawLabel(ctx: CanvasRenderingContext2D, W: number, H: number, lines: string[]) {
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
  ctx.fillText('PHÚC AN PRINT', x, y, w);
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
function encode(ctx: CanvasRenderingContext2D, W: number, H: number, dpi: 300 | 600): Blob {
  const enc = new UrfLineEncoder(W, true);
  const parts: BlobPart[] = [
    urfFileHeader(1) as BlobPart,
    urfPageHeader({ width: W, height: H, dpi, gray: true }) as BlobPart,
  ];
  const band = 256;
  for (let y0 = 0; y0 < H; y0 += band) {
    const rows = Math.min(band, H - y0);
    enc.addRows(ctx.getImageData(0, y0, W, rows).data, rows);
    for (const c of enc.take()) parts.push(c as BlobPart);
  }
  for (const c of enc.finish()) parts.push(c as BlobPart);
  ctx.canvas.width = ctx.canvas.height = 1;
  return new Blob(parts);
}
