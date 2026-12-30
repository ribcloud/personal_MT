// Run from the repository root. Only the release step needs Android build-tools.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';

const apk = 'public/Financas-MT.apk';
const manifest = 'public/android-latest.json';
const packageName = 'mz.ribcloud.financasmt.staging';
const apkUrl = 'https://personal-mt.store/Financas-MT.apk';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function validate(info, bytes) {
  assert.equal(info.packageName, packageName);
  assert.equal(info.apkUrl, apkUrl);
  assert.ok(Number.isSafeInteger(info.versionCode) && info.versionCode > 0);
  assert.match(info.versionName, /^\d+\.\d+\.\d+$/);
  assert.ok(bytes.length > 0 && bytes.length <= 128 * 1024 * 1024);
  assert.equal(info.size, bytes.length);
  assert.equal(info.sha256, digest(bytes), 'O APK mudou. Gere o manifesto com npm run android:update.');
  assert.ok(typeof info.notes === 'string' && info.notes.length <= 600);
}

function readPackage(file) {
  const badging = execFileSync('aapt', ['dump', 'badging', file], { encoding: 'utf8' });
  const match = /^package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'/m.exec(badging);
  assert.equal(match?.[1], packageName, 'Este APK não pertence ao Finanças MT do site.');
  const certs = execFileSync('apksigner', ['verify', '--print-certs', file], { encoding: 'utf8' });
  const signers = [...certs.matchAll(/^Signer #\d+ certificate SHA-256 digest: ([a-f0-9]{64})$/gmi)];
  assert.equal(signers.length, 1);
  return { versionCode: Number(match[2]), versionName: match[3], signer: signers[0][1] };
}

const [, , file, notes = ''] = process.argv;
if (file === '--check') {
  validate(JSON.parse(readFileSync(manifest, 'utf8')), readFileSync(apk));
} else {
  assert.ok(file && notes.trim(), 'Use npm run android:update -- caminho.apk "Novidades"');
  const current = readPackage(apk);
  const next = readPackage(file);
  assert.equal(next.signer, current.signer, 'O certificado do APK mudou.');
  assert.ok(next.versionCode > current.versionCode, 'Aumente o versionCode para publicar a atualização.');
  if (existsSync(manifest)) {
    const previous = JSON.parse(readFileSync(manifest, 'utf8'));
    validate(previous, readFileSync(apk));
    assert.equal(previous.versionCode, current.versionCode);
  }
  const bytes = readFileSync(file);
  const info = {
    packageName, versionCode: next.versionCode, versionName: next.versionName,
    apkUrl, sha256: digest(bytes), size: bytes.length, notes: notes.trim(), mandatory: false
  };
  validate(info, bytes);
  writeFileSync(apk, bytes);
  writeFileSync(manifest, JSON.stringify(info, null, 2) + '\n');
  console.log('Atualização pronta', info.versionName, info.versionCode);
}
