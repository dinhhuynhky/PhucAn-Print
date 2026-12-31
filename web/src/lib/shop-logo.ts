// A shop's logo and identity, made ready for the board. Part of the documents chunk.
import { postBrand } from './shop.svelte';
import { LOGO_MM, packSheet, type Identity } from './test-sheet';

const LOGO_BYTES = 128 * 1024; // MAX_LOGO in src/shop_brand.c
const SHEET_BYTES = 0x80000 - 24 - 1024 - LOGO_BYTES; // what is left of a slot there

const png = (c: HTMLCanvasElement) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('PNG'))), 'image/png'));

function scaled(src: HTMLCanvasElement | HTMLImageElement, w: number, h: number, from = { x: 0, y: 0, w: src.width, h: src.height }) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff'; // paper behind a transparent logo
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, from.x, from.y, from.w, from.h, 0, 0, c.width, c.height);
  return c;
}

/** The part that is not white. */
function inked(c: HTMLCanvasElement) {
  const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
  let [x0, y0, x1, y1] = [c.width, c.height, -1, -1];
  for (let y = 0; y < c.height; y++)
    for (let x = 0; x < c.width; x++) {
      const i = (y * c.width + x) * 4;
      if (Math.min(data[i], data[i + 1], data[i + 2]) > 244) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = y;
    }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Any picture the browser opens, without its white border, at the size it prints: 300 dpi. */
export async function readLogo(file: Blob): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    // an SVG may have no size of its own
    const [iw, ih] = [img.naturalWidth || 1200, img.naturalHeight || 400];
    img.width = iw;
    img.height = ih;
    const k = Math.min(1, 2000 / Math.max(iw, ih));
    const whole = scaled(img, iw * k, ih * k, { x: 0, y: 0, w: iw, h: ih });
    const ink = inked(whole);
    if (!ink) throw new Error('blank');
    const fit = Math.min(1, ((LOGO_MM.w / 25.4) * 300) / ink.w, ((LOGO_MM.h / 25.4) * 300) / ink.h);
    return scaled(whole, ink.w * fit, ink.h * fit, ink);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function saveIdentity(own: Identity) {
  let logo = new Uint8Array();
  if (own.logo) {
    let c = scaled(own.logo as HTMLCanvasElement, own.logo.width, own.logo.height);
    for (;;) {
      logo = new Uint8Array(await (await png(c)).arrayBuffer());
      if (logo.length <= LOGO_BYTES) break;
      c = scaled(c, c.width * 0.8, c.height * 0.8); // a photo
    }
    own = { ...own, logo: c };
  }
  const text = new TextEncoder().encode(JSON.stringify({ name: own.name, address: own.address, phone: own.phone }));
  const { rows } = packSheet(own, SHEET_BYTES);
  const lengths = new DataView(new ArrayBuffer(12));
  [text, logo, rows].forEach((p, i) => lengths.setUint32(i * 4, p.length, true));
  return postBrand('', new Blob([lengths, text, logo, rows] as BlobPart[]), false);
}
