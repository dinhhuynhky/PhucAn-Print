// Activation codes, made in the browser: the server that keeps this page only
// ever sees the secret key encrypted with the shop's passphrase.
// The firmware's side is components/activation/activation_code.c.
const ALG = { name: 'ECDSA', namedCurve: 'P-256' };
const SIGN = { name: 'ECDSA', hash: 'SHA-256' };
const ROUNDS = 600000;

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64url = (buf) => b64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

const message = (id) => new TextEncoder().encode(id.startsWith('firmware:') ? `PhucAn-Print:1:${id}` : `PhucAn-Print:1:brand:${id}`);
/** What is signed instead of a board's id when one edition's firmware is published. */
export const firmwareId = (profile, version, sha256) => `firmware:${profile}:${version}:${sha256}`;

/** What people type or paste, "3c:84:27-ab…", as 12 upper case hex digits; '' if it is not an id. */
export function cleanId(text) {
  const id = text.toUpperCase().replace(/[^0-9A-Z]/g, '');
  return /^[0-9A-F]{12}$/.test(id) ? id : '';
}
export const showId = (id) => id.replace(/(....)(....)(....)/, '$1-$2-$3');

async function wrapKey(passphrase, salt) {
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** A new key: { public, secret } where secret is encrypted and safe to store. */
export async function createKey(passphrase) {
  const pair = await crypto.subtle.generateKey(ALG, true, ['sign', 'verify']);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const pkcs8 = await crypto.subtle.exportKey('pkcs8', pair.privateKey);
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await wrapKey(passphrase, salt), pkcs8);
  return {
    kind: 'phucan-print-key-1',
    public: hex(await crypto.subtle.exportKey('raw', pair.publicKey)),
    secret: { salt: b64(salt), iv: b64(iv), data: b64(data) },
  };
}

/** The signing key for this visit; throws if the passphrase is wrong. */
export async function openKey(key, passphrase) {
  const s = key.secret;
  const pkcs8 = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(s.iv) }, await wrapKey(passphrase, unb64(s.salt)), unb64(s.data));
  const signer = await crypto.subtle.importKey('pkcs8', pkcs8, ALG, false, ['sign']);
  // a file whose two halves do not belong together would make codes no board takes
  if (!(await checkCode(key.public, '000000000000', await makeCode(signer, '000000000000')))) throw new Error('public and secret key differ');
  return signer;
}

export async function makeCode(signer, id) {
  return 'PA1.' + b64url(await crypto.subtle.sign(SIGN, signer, message(id)));
}

export async function checkCode(publicHex, id, code) {
  const raw = Uint8Array.from(publicHex.match(/../g), (h) => parseInt(h, 16));
  const key = await crypto.subtle.importKey('raw', raw, ALG, false, ['verify']);
  if (!/^PA1\.[A-Za-z0-9_-]{86}$/.test(code)) return false;
  return crypto.subtle.verify(SIGN, key, unb64(code.slice(4).replace(/-/g, '+').replace(/_/g, '/') + '=='), message(id));
}
