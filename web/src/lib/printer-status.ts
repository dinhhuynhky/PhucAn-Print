import { device } from './device.svelte';
import { t } from './i18n.svelte';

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

/** One sentence and a tone for the printer as it is now. Reads reactive state. */
export function printerStatus(): { text: string; tone: Tone; code?: string } {
  const p = device.printer;
  if (!device.loaded) return { text: t('stConnecting'), tone: '' };
  if (!device.online) return { text: t('stOffline'), tone: 'err' };
  if (!p) return { text: t('stNotReady'), tone: 'err' };
  const error = p.reasons.find((r) => r.endsWith('-error'));
  if (error) return { text: reasonText(error), tone: 'err', code: ERROR_CODES[error] };
  if (!p.connected) return { text: t('stNoPrinter'), tone: 'warn', code: ERROR_CODES['offline-report'] };
  if (p.state === 'processing') return { text: t('stPrinting'), tone: 'busy' };
  if (device.scan?.state === 'scanning') return { text: t('stScanning'), tone: 'busy' };
  return { text: t('stReadyPrint'), tone: 'ok' };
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
