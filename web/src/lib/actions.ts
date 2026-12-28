// Things several views do to the printer.
import { cancelJob, statusOk, statusText } from './ipp';
import { loadDocs } from './docs.svelte';
import { caps } from './caps.svelte';
import { copyText } from './clipboard';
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
    const doc = await renderTestSheet({
      printerName: p.name,
      model: p.model,
      paper: papers.includes('a4') ? 'a4' : papers[0], // label printers have no A4
      dpi: caps.dpis[0],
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
