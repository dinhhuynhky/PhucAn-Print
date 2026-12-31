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
  return { text: other ? L('Máy in báo lỗi', 'Printer error') : name, tone: 'err', code: ERROR_CODES[reason], hint: ((other || (reason === 'media-empty-error' && device.printer?.trays)) && message) || hint, reason };
}

/** Everything wrong right now, the most serious first. Empty when all is well. */
export function troubles(): Status[] {
  const main = printerStatus();
  const list = main.tone === 'err' || main.tone === 'warn' || device.printer?.pcInUse ? [main] : [];
  for (const r of (device.online && device.printer?.reasons) || []) {
    if (r === main.reason || (r === 'offline-report' && main.code === 'E01')) continue;
    list.push(r.endsWith('-error') ? errorStatus(r, '') : { text: reasonText(r), tone: 'warn', code: ERROR_CODES[r], reason: r });
  }
  const fault = device.online ? device.printer?.fault : undefined;
  if (fault && !list.length) {
    const s = errorStatus(fault, '');
    list.push({ ...s, text: L(`Lần in vừa rồi bị lỗi: ${s.text}`, `The last print failed: ${s.text}`) });
  }
  return list;
}

/** The table of codes with what to do, in order, for each. */
export function errorGuide(): { code: string; name: string; steps: string[] }[] {
  const call = L('Vẫn lỗi thì gọi cửa hàng và đọc mã này.', 'If it stays, call the shop and read out this code.');
  return [
    { code: 'E01', name: L('Không thấy máy in', 'Printer not found'), steps: [L('Bật nguồn máy in.', 'Turn the printer on.'), L('Rút cáp USB giữa máy in và mạch rồi cắm lại, cắm chặt hai đầu.', 'Unplug the USB cable between printer and board, then push both ends in firmly.'), L('Thử cáp USB khác.', 'Try another USB cable.'), call] },
    { code: 'E02', name: L('Hết giấy', 'Out of paper'), steps: [L('Nạp giấy vào khay, đẩy thanh chặn sát mép giấy.', 'Load paper and set the guides against it.'), L('Bấm nút giấy trên máy in nếu máy có nút này.', 'Press the paper button if the printer has one.')] },
    { code: 'E03', name: L('Kẹt giấy', 'Paper jam'), steps: [L('Tắt máy in.', 'Turn the printer off.'), L('Mở nắp, kéo giấy kẹt ra từ từ theo chiều giấy chạy.', 'Open the cover and pull the paper out slowly, the way it travels.'), L('Đóng nắp, bật máy in rồi in lại.', 'Close the cover, turn it on and print again.'), call] },
    { code: 'E04', name: L('Nắp máy in đang mở', 'Cover open'), steps: [L('Đóng nắp máy in tới khi nghe tiếng khớp.', 'Close the cover until it clicks.')] },
    { code: 'E05', name: L('Hết mực hoặc chưa lắp hộp mực', 'Cartridge empty or missing'), steps: [L('Tháo hộp mực ra rồi lắp lại.', 'Take the cartridge out and fit it again.'), L('Thay hộp mực nếu vẫn báo.', 'Replace it if the message stays.')] },
    { code: 'E06', name: L('Máy in báo lỗi hoặc bị treo', 'Printer error or not responding'), steps: [L('Tắt máy in, chờ 10 giây rồi bật lại.', 'Turn the printer off, wait 10 seconds, turn it on.'), L('Rút cáp USB rồi cắm lại.', 'Unplug the USB cable and plug it back.'), L('In lại lệnh bị dừng.', 'Print the stopped job again.'), call] },
    { code: 'W01', name: L('Sắp hết mực', 'Ink or toner low'), steps: [L('Vẫn in được. Chuẩn bị hộp mực mới.', 'Printing still works. Have a new cartridge ready.')] },
  ];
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
