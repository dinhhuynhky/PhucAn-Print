// Files, combining, printing and scanning live in one chunk (src/documents.ts),
// fetched after the overview is up. pdf.js is apart from it and only comes with the first PDF.
type Documents = typeof import('../documents');

class Docs {
  mod = $state.raw<Documents | null>(null);
  failed = $state(false);
}
export const docs = new Docs();

let pending: Promise<Documents> | null = null;

export function loadDocs(): Promise<Documents> {
  return (pending ??= (async () => {
    docs.failed = false;
    for (let attempt = 0; ; attempt++) {
      try {
        docs.mod = await import('../documents');
        return docs.mod;
      } catch (e) {
        // the board refuses connections while it is busy printing
        if (attempt >= 2) {
          docs.failed = true;
          pending = null;
          throw e;
        }
        await new Promise((r) => setTimeout(r, 1200));
      }
    }
  })());
}
