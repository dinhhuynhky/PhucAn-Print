// Things several views do to the printer.
import { addFile, isSupported } from './files.svelte';
import { cancelJob, statusOk, statusText } from './ipp';
import { sendJob } from './print';
import { renderTestSheet } from './test-sheet';
import { copyText } from './clipboard';
import { device } from './device.svelte';
import { openPrint, toast } from './ui.svelte';
import { t } from './i18n.svelte';

export async function openToPrint(file?: File) {
  if (!file) return;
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
    const doc = await renderTestSheet({
      printerName: p.name,
      model: p.model,
      paper: 'a4',
      dpi: p.resolutions?.includes(300) || p.model.includes('LBP2900') ? 300 : 600,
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
