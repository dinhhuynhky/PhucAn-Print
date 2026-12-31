import { device } from './device.svelte';
import { L, t } from './i18n.svelte';
import table from '../../../components/airprint/error_codes.json';

export type Tone = 'ok' | 'busy' | 'warn' | 'err' | '';

/** The one table of codes, shared with the firmware and its screen: see docs/PHUCAN.md. */
interface ErrorCode {
  code: string;
  /** the IPP printer-state-reasons keyword, for conditions that have one */
  reason?: string;
  name: { vi: string; en: string };
  steps: { vi: string; en: string }[];
}
const CODES: ErrorCode[] = table;
const byCode = (code?: string) => CODES.find((e) => e.code === code);
const byReason = (reason: string) => CODES.find((e) => e.reason === reason);
/** The short name of a code in the page's language, '' for one this page does not know. */
export const codeName = (code: string) => {
  const e = byCode(code);
  return e ? L(e.name.vi, e.name.en) : '';
};

export interface Status {
  text: string;
  tone: Tone;
  code?: string;
  /** what the person can do about it */
  hint?: string;
  /** raw values from the printer, for a technician */
  detail?: string;
  printing?: boolean;
  /** the firmware's reason behind this status */
  reason?: string;
}

/** One sentence and a tone for the printer as it is now. Reads reactive state. */
export function printerStatus(): Status {
  const p = device.printer;
  if (!device.loaded) return { text: t('stConnecting'), tone: '' };
  if (!device.online) return { text: t('stOffline'), tone: 'err', hint: t('offlineHint') };
  if (!p) return { text: t('stNotReady'), tone: 'err' };
  const error = p.reasons.find((r) => r.endsWith('-error'));
  if (error) return reasonStatus(error, p.message);
  if (p.pcInUse) return { text: t('stPcInUse'), tone: 'busy', hint: t('pcInUseHint') };
  if (!p.connected && p.code && p.code !== 'E01') return codeStatus(p.code);
  if (!p.connected) return { text: t('stNoPrinter'), tone: 'warn', code: 'E01', hint: t('plugUsbHint') };
  if (p.state === 'processing') return { text: t('stPrinting'), tone: 'busy', printing: true };
  if (device.scan?.state === 'scanning') return { text: t('stScanning'), tone: 'busy' };
  return { text: t('stReadyPrint'), tone: 'ok' };
}

/** An error by its code: the name and the first thing to do. */
function codeStatus(code: string): Status {
  const e = byCode(code);
  return {
    text: codeName(code) || L('Máy in báo lỗi', 'Printer error'),
    tone: code.startsWith('W') ? 'warn' : 'err',
    code,
    hint: e && L(e.steps[0].vi, e.steps[0].en),
  };
}

/** The same for a reason the firmware reports now; its own words when they say more. */
function reasonStatus(reason: string, message = ''): Status {
  const e = byReason(reason);
  const tone: Tone = reason.endsWith('-error') ? 'err' : 'warn';
  if (!e) return { text: reason.replace(/-(error|warning|report)$/, '').replace(/-/g, ' '), tone, reason };
  const s = { ...codeStatus(e.code), tone, reason };
  const more = e.code === 'E06' || (e.code === 'E02' && device.printer?.trays);
  return more && message ? { ...s, hint: message } : s;
}

/** Everything wrong right now, the most serious first. Empty when all is well. */
export function troubles(): Status[] {
  const main = printerStatus();
  const list = main.tone === 'err' || main.tone === 'warn' || device.printer?.pcInUse ? [main] : [];
  for (const r of (device.online && device.printer?.reasons) || []) {
    if (r === main.reason || (r === 'offline-report' && main.code === 'E01')) continue;
    list.push(reasonStatus(r));
  }
  const fault = device.online ? device.printer?.fault : undefined;
  if (fault && !list.some((s) => s.code === fault) && device.printer?.state !== 'processing') {
    const s = codeStatus(fault);
    list.push({ ...s, text: L(`Lần in vừa rồi bị lỗi: ${s.text}`, `The last print failed: ${s.text}`), detail: device.printer?.faultDetail });
  }
  return list;
}

/** What went wrong since the board started, newest first (GET /api/errors). */
export interface PastError {
  code: string;
  detail: string;
  count: number;
  ago: number; // seconds
}
export async function readErrors(): Promise<PastError[]> {
  try {
    const r = await fetch('/api/errors', { cache: 'no-store' });
    return r.ok ? ((await r.json()).errors ?? []) : [];
  } catch {
    return [];
  }
}

/** The table of codes with what to do, in order, for each. */
export function errorGuide(): { code: string; name: string; steps: string[] }[] {
  return CODES.map((e) => ({ code: e.code, name: L(e.name.vi, e.name.en), steps: e.steps.map((s) => L(s.vi, s.en)) }));
}
