import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => JSON.parse(readFileSync(path, 'utf8'));
const previous = read('public/android-latest.json');
const request = read('android-publicacao.json');
const parse = version => {
  assert.equal(typeof version, 'string');
  assert.match(version, /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/);
  return version.split('.').map(Number);
};
const current = parse(previous.versionName);
const next = parse(request.versionName);
const change = next.findIndex((n, i) => n !== current[i]);
assert.equal(typeof request.publish, 'boolean');
assert.equal(typeof request.notes, 'string');
assert(request.notes.trim() && request.notes.length <= 600);
assert(Number.isSafeInteger(previous.versionCode) && previous.versionCode > 0);
if (request.publish) {
  assert(change >= 0 && next[change] > current[change], 'Escolha uma versão superior à publicada.');
} else {
  assert(change === -1, 'Use a versão atual para conferir a assinatura sem publicar.');
}
console.log('MT_VERSION=' + request.versionName);
console.log('MT_CODE=' + (previous.versionCode + Number(request.publish)));
console.log('MT_PUBLISH=' + request.publish);

