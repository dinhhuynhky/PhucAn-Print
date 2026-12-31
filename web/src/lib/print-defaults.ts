// Starting values of the print dialog. The board has no print settings of its
// own: these stay in this browser, under the key the dialog has always used.
import type { PaperId } from './layout';
import type { MarginMode } from './print-options';

export type PrintDpi = 300 | 360 | 600;

export interface PrintDefaults {
  paper?: PaperId;
  /** on colour printers */
  color?: boolean;
  marginMode?: MarginMode;
  darkness?: number;
  contrast?: number;
  dpi?: PrintDpi;
}

export function loadPrintDefaults(): PrintDefaults {
  try {
    return JSON.parse(localStorage.getItem('printSettings.v3') || localStorage.getItem('printSettings.v2') || '{}');
  } catch {
    return {};
  }
}

export function savePrintDefaults(d: PrintDefaults) {
  try {
    localStorage.setItem('printSettings.v3', JSON.stringify(d));
  } catch {
    /* private mode */
  }
}
