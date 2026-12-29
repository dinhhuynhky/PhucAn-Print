import { device } from './device.svelte';
import { L, t } from './i18n.svelte';

export type Tone = 'ok' | 'busy' | 'warn' | 'err' | '';

/** Codes for technicians. The board's own screen will show the same ones: see docs/PHUCAN.md. */
export const ERROR_CODES: Record<string, string> = {
  'offline-report': 'E01',
  'media-empty-error': 'E02',
  'media-jam-error': 'E03',
  'cover-open-error': 'E04',
  'marker-supply-empty-error': 'E05',
  'other-error': 'E06',
  'marker-supply-low-warning': 'W01',
};

export interface Status {
  text: string;
  tone: Tone;
  code?: string;
  /** what the person can do about it */
  hint?: string;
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
  if (error) return errorStatus(error, p.message);
  if (p.pcInUse) return { text: t('stPcInUse'), tone: 'busy', hint: t('pcInUseHint') };
  if (!p.connected) return { text: t('stNoPrinter'), tone: 'warn', code: ERROR_CODES['offline-report'], hint: t('plugUsbHint') };
  if (p.state === 'processing') return { text: t('stPrinting'), tone: 'busy', printing: true };
  if (device.scan?.state === 'scanning') return { text: t('stScanning'), tone: 'busy' };
  return { text: t('stReadyPrint'), tone: 'ok' };
}

/** The short name of an error and what to do: reasonText is "name: what to do". */
function errorStatus(reason: string, message: string): Status {
  const [name, rest = ''] = reasonText(reason).split(': ');
  let hint = rest && rest[0].toUpperCase() + rest.slice(1) + '.';
  if (reason === 'cover-open-error') hint = L('Đóng nắp máy in lại.', 'Close the printer cover.');
  if (reason === 'marker-supply-empty-error') hint = L('Lắp lại hoặc thay hộp mực.', 'Refit or replace the cartridge.');
  const other = reason === 'other-error'; // here the firmware's own words say more
  return { text: other ? L('Máy in báo lỗi', 'Printer error') : name, tone: 'err', code: ERROR_CODES[reason], hint: (other && message) || hint, reason };
}

export function reasonText(r: string): string {
  switch (r) {
    case 'marker-supply-low-warning': return t('rLowInk');
    case 'marker-supply-empty-error': return t('rEmptyInk');
    case 'media-empty-error': return t('rNoPaper');
    case 'media-jam-error': return t('rJam');
    case 'cover-open-error': return t('rCover');
    case 'offline-report': return t('rOffline');
    case 'other-error': return t('rOther');
    default: return r.replace(/-(error|warning|report)$/, '').replace(/-/g, ' ');
  }
}
