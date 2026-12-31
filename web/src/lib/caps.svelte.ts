// What the attached printer can do, from what the firmware reports. Every view asks
// here, so a function shows only on models that have it.
import { device } from './device.svelte';
import { PAPERS, type PaperId } from './layout';
import type { PrintDpi } from './print-defaults';

const model = () => device.printer?.model ?? '';

export const caps = {
  get connected() {
    return Boolean(device.online && device.printer?.connected);
  },
  /** The model for customers: without the driver's name. The firmware reports a model even with no printer attached. */
  get model() {
    return device.printer?.connected ? model().replace(/ \((CAPT|XQX|ZjStream)\)$/, '') : '';
  },
  /** Canon LBP: bidirectional CAPT, so no RAW 9100; prints at 300 and 600 although the firmware lists 300 only. */
  get capt() {
    return /LBP\d{4}/i.test(model());
  },
  get raw9100() {
    return !this.capt;
  },
  /** Which drawing fits (components/PrinterArt.svelte): from what it can do, not from its name. */
  get kind(): 'none' | 'laser' | 'label' | 'inkjet' | 'multifunction' {
    const p = device.printer;
    if (!p?.connected) return 'none';
    if (p.papers?.length && p.papers.every((x) => /^o[em]_/.test(x))) return 'label';
    if (this.scanner) return 'multifunction';
    return p.supplies.length ? 'inkjet' : 'laser'; // only the inkjet drivers send ink tanks
  },
  /** Lines sold with a black case, for the drawing. */
  get dark() {
    return /P1102|HL-L2/i.test(model());
  },
  get scanner() {
    return Boolean(device.scan?.scanner);
  },
  /** HP models that lose their firmware when switched off and need the .dl file on the board. */
  get hpdl() {
    return /P100\d|P1505|M1005|M1120/i.test(model());
  },
  get papers(): PaperId[] {
    const listed = device.printer?.papers;
    return (Object.keys(PAPERS) as PaperId[]).filter((id) => (listed ? listed.includes(PAPERS[id].pwg) : id === 'a4' || id === 'letter'));
  },
  get dpis(): PrintDpi[] {
    const r = device.printer?.resolutions ?? [];
    if (r.includes(360)) return [360]; // Epson inkjets: their own dots, nothing to rescale
    if (this.capt) return [300, 600];
    return r.includes(300) ? (r.includes(600) ? [300, 600] : [300]) : [600];
  },
  get color() {
    return Boolean(device.printer?.color);
  },
  get maintenance() {
    return Boolean(device.printer?.maintenance);
  },
  /** Cassettes a job can choose between, 0 = no choice to show. */
  get trays() {
    return device.printer?.trays ?? 0;
  },
  /** Ink levels: only drivers that read them send any, and -2 means unknown. */
  get ink() {
    return device.printer?.connected ? device.printer.supplies.filter((s) => s.level >= 0) : [];
  },
};
