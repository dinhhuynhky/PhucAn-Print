// What the shop's management server is for: this board's activation, the own
// identity it opens, and the report of pages printed (src/shop_brand.c, src/device_report.c).

export interface BrandState {
  id: string;
  available: boolean;
  active: boolean;
  own?: { name: string; address: string; phone: string };
  logo?: boolean;
  message?: string;
}
export interface ReportState {
  available: boolean;
  /** told: on, and nobody has answered the note about it yet */
  mode?: 'told' | 'on' | 'off';
  server?: string;
  failed?: boolean;
  sentAgo?: number;
  sends?: { id: string; version: string; profile: string; pages: number; ip?: string };
}

export const shop = $state({ brand: null as BrandState | null, report: null as ReportState | null });

/** Firmware without these routes, or built without a shop's key and server, shows nothing of it. */
async function read<T extends { available: boolean }>(url: string): Promise<T | null> {
  try {
    const r = await fetch(url, { cache: 'no-store' });
    const j = r.ok ? ((await r.json()) as T) : null;
    return j?.available ? j : null;
  } catch {
    return null;
  }
}
export const readBrand = async () => (shop.brand = await read<BrandState>('/api/brand'));
export const readReport = async () => (shop.report = await read<ReportState>('/api/report'));

export async function postBrand(what: string, body: BodyInit, json = true): Promise<BrandState> {
  const r = await fetch('/api/brand' + what, { method: 'POST', body, headers: { 'Content-Type': json ? 'application/json' : 'application/octet-stream' } });
  const j = (await r.json().catch(() => ({}))) as BrandState;
  if (!r.ok) throw new Error(j.message || `HTTP ${r.status}`);
  shop.brand = j;
  return j;
}
export async function setReport(enabled: boolean) {
  const r = await fetch('/api/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled }) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  shop.report = await r.json();
}

/** For the test page: the shop's own identity, null for Phúc An's. */
export async function ownIdentity() {
  const b = await readBrand();
  if (!b?.active || !b.own) return null;
  const logo = b.logo
    ? await fetch('/api/brand/logo.png', { cache: 'no-store' })
        .then((r) => (r.ok ? r.blob() : null))
        .then((x) => x && createImageBitmap(x))
        .catch(() => null)
    : null;
  return { ...b.own, logo };
}
