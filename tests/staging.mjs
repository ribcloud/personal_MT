// Run explicitly with Node 22 and a signed-in Firebase CLI. Never use production.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { randomUUID } from 'node:crypto';

const project = 'financas-mt-staging';
const db = 'https://financas-mt-staging-default-rtdb.europe-west1.firebasedatabase.app';
const env = parseEnv(readFileSync('.env.staging.local', 'utf8'));
assert.equal(env.VITE_FIREBASE_PROJECT_ID, project);
assert.equal(env.VITE_FIREBASE_DATABASE_URL, db);
assert.ok(!process.env.FIREBASE_DATABASE_EMULATOR_HOST);
const cli = process.env.FIREBASE_CLI || 'firebase';
const users = [];
const cleanup = {};
const now = Date.now();
let checks = 0;
const endpoint = 'https://identitytoolkit.googleapis.com/v1/';
const key = encodeURIComponent(env.VITE_FIREBASE_API_KEY);
const config = await fetch(endpoint + 'projects?key=' + key);
assert.equal((await config.json()).projectId, '553408042854');

async function auth(action, body) {
  const res = await fetch(endpoint + 'accounts:' + action + '?key=' + key, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const result = await res.json();
  assert.ok(res.ok, result.error?.message);
  return result;
}

async function account() {
  const username = 'qa' + randomUUID().replaceAll('-', '').slice(0, 12);
  const credentials = { email: username + '@familia.financasmt.app', password: randomUUID(), returnSecureToken: true };
  const { localId: uid, idToken } = await auth('signUp', credentials);
  const user = { uid, idToken, username, profileId: randomUUID(), familyId: randomUUID() };
  users.push(user);
  user.idToken = (await auth('signInWithPassword', credentials)).idToken;
  return user;
}

async function check(user, path, status, data, method = data === undefined ? 'GET' : 'PUT') {
  const url = new URL(db + '/' + path + '.json');
  if (user) url.searchParams.set('auth', user.idToken);
  const res = await fetch(url, { method, body: JSON.stringify(data) });
  const result = await res.json();
  assert.equal(res.status, status, method + ' /' + path + ' expected ' + status + ', got ' + res.status);
  checks++;
  return result;
}

function records(user, role) {
  const { username, profileId, familyId } = user;
  const member = { username, profileId, active: true, role, createdAt: now };
  return {
    member, index: { ...member, familyId },
    profile: { username, name: 'QA', role, active: true, deleted: false, createdAt: now },
  };
}

async function bootstrap(user) {
  const { uid, profileId, familyId } = user;
  const { member, index, profile } = records(user, 'admin');
  const family = {
    meta: { name: 'QA', adminUid: uid, createdAt: now },
    profiles: { [profileId]: profile }, members: { [uid]: member },
  };
  const path = 'families/' + familyId;
  const entry = 'userIndex/' + uid;
  await check(user, entry, 401, index);
  await check(user, path, 401, family);
  await check(user, '', 200, { [path]: family, [entry]: index }, 'PATCH');
  cleanup[path] = cleanup[entry] = null;
  assert.equal((await check(user, entry, 200)).familyId, familyId);
  await check(user, path + '/profiles', 200);
  await check(user, path, 401, family);
}

try {
  for (let i = 0; i < 3; i++) await bootstrap(await account());
  for (const actor of users) {
    await check(actor, 'families', 401);
    for (const other of users.filter(u => u !== actor)) {
      const base = 'families/' + other.familyId;
      for (const child of ['meta', 'profiles', 'members', 'visibility', 'configOps', 'ops/' + other.profileId]) {
        await check(actor, base + '/' + child, 401);
      }
      await check(actor, base + '/meta/name', 401, 'QA');
      await check(actor, 'userIndex/' + other.uid, 401);
      await check(actor, 'userIndex/' + other.uid, 401, records(actor, 'admin').index);
    }
  }
  const [a, b] = users;
  const guest = await account();
  guest.familyId = a.familyId;
  const { member, index, profile } = records(guest, 'member');
  const base = 'families/' + a.familyId;
  const entry = 'userIndex/' + guest.uid;
  const visibility = base + '/visibility/' + guest.profileId;
  const memberPath = base + '/members/' + guest.uid;
  const profilePath = base + '/profiles/' + guest.profileId;
  await check(a, '', 200, { [memberPath]: member, [profilePath]: profile,
    [entry]: index, [visibility]: { mode: 'restricted' } }, 'PATCH');
  cleanup[entry] = null;
  await check(b, entry, 401);
  await check(guest, entry, 200);
  await check(guest, entry + '/role', 401, 'admin');
  await check(guest, base + '/members', 401);
  await check(guest, base + '/profiles', 200);
  await check(guest, visibility, 401, { mode: 'all' });
  await check(null, base + '/meta', 401);
  const ops = base + '/ops/' + a.profileId;
  const op = { opId: 'one', deviceId: 'qa', lamport: 1, clientTs: now, schemaVersion: 1,
    type: 'expense.create', payload: { amount: 1 }, actorProfileId: a.profileId, actorRole: 'admin' };
  await check(a, ops + '/one', 200, op);
  await check(a, ops + '/one', 401, op);
  await check(a, ops + '/one', 401, null);
  await check(guest, ops, 401);
  await check(a, visibility, 200, { mode: 'restricted', profileIds: { [a.profileId]: true } });
  await check(guest, ops, 200);
  const guestOps = base + '/ops/' + guest.profileId;
  const guestOp = { ...op, actorProfileId: guest.profileId, actorRole: 'member' };
  await check(guest, guestOps + '/one', 401, { ...guestOp, actorRole: 'admin', type: 'snapshot.merge' });
  await check(guest, guestOps + '/one', 200, guestOp);
  await check(guest, base + '/configOps/one', 401, { ...guestOp, type: 'wallet.create' });
  await check(a, base + '/configOps/one', 200, { ...op, type: 'wallet.create' });
  await check(guest, base + '/configOps/one', 200);
  await check(a, base + '/configOps/one', 401, { ...op, type: 'wallet.create' });
  await check(a, ops + '/import', 200, { ...op, type: 'snapshot.merge', opId: 'import' });
  await check(a, profilePath + '/name', 200, 'QA atualizado');
  for (const active of [false, true]) {
    await check(a, '', 200, { [memberPath + '/active']: active, [entry + '/active']: active,
      [profilePath + '/active']: active }, 'PATCH');
    await check(guest, base + '/profiles', active ? 200 : 401);
    await check(guest, ops, active ? 200 : 401);
  }
  const replacement = await account();
  replacement.familyId = a.familyId;
  replacement.profileId = guest.profileId;
  const next = records(replacement, 'member');
  const nextEntry = 'userIndex/' + replacement.uid;
  await check(a, '', 200, { [memberPath]: null, [entry]: null, [nextEntry]: next.index,
    [base + '/members/' + replacement.uid]: next.member, [profilePath]: next.profile }, 'PATCH');
  cleanup[nextEntry] = null;
  await check(guest, base + '/profiles', 401);
  await check(replacement, base + '/profiles', 200);
  await check(replacement, guestOps, 200);
  await check(replacement, ops, 200);
  await check(a, base + '/profiles/' + a.profileId + '/deleted', 200, true);
  await check(replacement, ops, 401);
  await check(a, base + '/profiles', 401);
  console.log(checks, 'verificações no staging com três famílias.');
} finally {
  try {
    if (Object.keys(cleanup).length) execFileSync(cli, ['database:update', '/', '--project', project,
      '--instance', project + '-default-rtdb', '--force', '--data', JSON.stringify(cleanup)], { stdio: 'inherit' });
  } finally {
    await Promise.all(users.map(u => auth('delete', { idToken: u.idToken })));
  }
}
