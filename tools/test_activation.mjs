// Codes made by the management page (manage/static/sign.js) against the firmware's
// own check (components/activation). Needs libmbedtls-dev: make -C host activation_host
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { checkCode, cleanId, createKey, firmwareId, makeCode, openKey } from '../manage/static/sign.js';

const host = new URL('../host/activation_host', import.meta.url).pathname;
const board = (key, id, code) => execFileSync(host, [key, id, code], { encoding: 'utf8' }).trim();

const key = await createKey('mật khẩu thử 123');
const signer = await openKey(JSON.parse(JSON.stringify(key)), 'mật khẩu thử 123');
await assert.rejects(openKey(key, 'sai mật khẩu'));
const other = await createKey('x');
await assert.rejects(openKey({ ...key, public: other.public }, 'mật khẩu thử 123'));
assert.equal(cleanId(' 3c84-27ab-01ff '), '3C8427AB01FF');
assert.equal(cleanId('3c84-27ab-01f'), '');

for (let i = 0; i < 20; i++) {
  const id = [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  const code = await makeCode(signer, id);
  assert.equal(code.length, 90);
  assert(await checkCode(key.public, id, code));
  assert.equal(board(key.public, id, code), 'ok');
  assert.equal(board(key.public, id, ` ${code.slice(0, 40)}\r\n${code.slice(40)}\n`), 'ok');
  const next = id.slice(0, 11) + (id[11] === '0' ? '1' : '0');
  assert.equal(board(key.public, next, code), 'no', 'another board');
  assert.equal(board(other.public, id, code), 'no', "another shop's key");
  const at = 4 + i * 4;
  assert.equal(board(key.public, id, code.slice(0, at) + (code[at] === 'A' ? 'B' : 'A') + code.slice(at + 1)), 'no', 'one character off');
}
const good = await makeCode(signer, '3C8427AB01FF');
for (const bad of ['', 'PA1.', good.slice(0, -1), good + 'A', 'PA2.' + good.slice(4), 'PA1.' + 'A'.repeat(86), 'x'.repeat(5000), good.replace(/.$/, '%')])
  assert.equal(board(key.public, '3C8427AB01FF', bad), 'no', bad.slice(0, 20));
assert.equal(board('', '3C8427AB01FF', good), 'no', 'a build without a key');
assert.equal(board('04' + '11'.repeat(64), '3C8427AB01FF', good), 'no', 'a key that is not on the curve');
// firmware of one edition
const sum = 'ab'.repeat(32);
const release = await makeCode(signer, firmwareId('canon', '3.0.0-RC6', sum));
assert(await checkCode(key.public, firmwareId('canon', '3.0.0-RC6', sum), release));
const update = (...a) => execFileSync(host, a, { encoding: 'utf8' }).trim();
assert.equal(update(key.public, 'canon', '3.0.0-RC6', sum, release), 'ok');
assert.equal(update(key.public, 'hp', '3.0.0-RC6', sum, release), 'no', 'another edition');
assert.equal(update(key.public, 'canon', '3.0.0-RC7', sum, release), 'no', 'another version');
assert.equal(update(key.public, 'canon', '3.0.0-RC6', 'ac' + sum.slice(2), release), 'no', 'another file');
assert.equal(update(other.public, 'canon', '3.0.0-RC6', sum, release), 'no', "another shop's key");
assert.equal(update(key.public, 'canon', '3.0.0-RC6', sum, good), 'no', "a board's code is not a release");
assert.equal(update(key.public, 'canon', '3.0.0-RC6', sum, ''), 'no', 'not signed');
console.log('Activation codes: 20 boards, wrong boards, keys and damaged codes, firmware signatures passed');
