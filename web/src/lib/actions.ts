// Things several views do to the printer.
import { cancelJob, statusOk, statusText } from './ipp';
import { loadDocs } from './docs.svelte';
import { caps } from './caps.svelte';
import { copyText } from './clipboard';
import { ownIdentity } from './shop.svelte';
import { device } from './device.svelte';
import { openPrint, toast } from './ui.svelte';
import { t } from './i18n.svelte';

/** The documents chunk, or a message the user can act on. */
async function documents() {
  try {
    return await loadDocs();
  } catch {
    toast(t('docsFail'), 'error');
    throw new Error('documents chunk not loaded');
  }
}

export async function openToPrint(file?: File) {
  if (!file) return;
  const { addFile, isSupported } = await documents();
  if (!isSupported(file.type, file.name)) return void toast(t('errOnlyPdfImg'), 'error');
  try {
    openPrint(await addFile({ name: file.name, blob: file, source: 'upload' }));
  } catch (e) {
    toast(t('errOpenFile', { name: file.name, err: (e as Error).message }), 'error');
  }
}

export async function cancelPrint(id: number) {
  try {
    const r = await cancelJob(id);
    if (!statusOk(r.status)) throw new Error(statusText(r));
    toast(t('cancelSent'));
  } catch (e) {
    toast(t('cancelFail', { err: (e as Error).message }), 'error');
  }
}

export async function printTestPage() {
  const p = device.printer;
  if (!p) return;
  try {
    const { renderTestSheet, sendJob } = await loadDocs();
    const papers = caps.papers;
    // the printer's serial number and page count; without them the page still prints
    const info: { serial?: string; pages?: number; firmware?: string; ip?: string } = await fetch('/api/printer-info', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({}));
    const doc = await renderTestSheet({
      own: await ownIdentity(),
      serial: info.serial,
      pages: info.pages,
      firmware: info.firmware,
      address: info.ip,
      printerName: p.name,
      model: p.model,
      paper: papers.includes('a4') ? 'a4' : papers[0], // label printers have no A4
      dpi: caps.dpis[0] === 600 ? 600 : 300, // the sheet is drawn in 300 dpi dots
    });
    const r = await sendJob(doc, 'Phuc An Print Test Page', () => {}, new AbortController().signal);
    toast(r.queued ? t('testQueued', { id: r.jobId }) : t('testSent'), 'ok');
  } catch (e) {
    toast(t('testFail', { err: (e as Error).message }), 'error');
  }
}

export async function copyAddress(text: string) {
  const ok = await copyText(text);
  toast(ok ? t('copiedAddr') : t('copyFail'), ok ? 'ok' : 'error');
}
