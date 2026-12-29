import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TRANSACTION_EDIT_WINDOW_MS,
  checkTransactionMutable,
  isAdminOnlyOpType,
  isConfigOpType,
  isMemberOpType,
  normalizeUsername,
  normalizeVisibility,
  resolveAllowedActorIds,
  toFamilyProfiles,
  usernameToEmail,
  validatePassword,
  validateProfileName,
  validateUsername,
  visibilitySummary,
  type FamilyProfile,
} from '../src/lib/family-utils';

const profiles: FamilyProfile[] = [
  { id: 'admin', name: 'Admin', username: 'admin', role: 'admin', active: true, createdAt: 1 },
  { id: 'p1', name: 'Ana', username: 'ana', role: 'member', active: true, createdAt: 2 },
  { id: 'p2', name: 'Bruno', username: 'bruno', role: 'member', active: true, createdAt: 3 },
  { id: 'p3', name: 'Carla', username: 'carla', role: 'member', active: true, createdAt: 4 },
];

test('username normalization, validation and synthetic email', () => {
  assert.equal(normalizeUsername('  João.Silva '), 'joao.silva');
  assert.equal(usernameToEmail('João.Silva'), 'joao.silva@familia.financasmt.app');
  assert.equal(validateUsername('joao.silva'), null);
  assert.equal(validateUsername('ab'), 'O utilizador deve ter entre 3 e 24 caracteres.');
  assert.notEqual(validateUsername('joao@silva'), null);
  assert.notEqual(validateUsername('.joao'), null);
  assert.notEqual(validateUsername('joao..silva'), null);
  assert.equal(validatePassword('exemplo-de-teste'), null);
  assert.notEqual(validatePassword('12345678901234'), null);
  assert.equal(validateProfileName('Ana'), null);
  assert.notEqual(validateProfileName('A'), null);
});

test('toFamilyProfiles sorts admin first, skips malformed entries and keeps tombstones', () => {
  const list = toFamilyProfiles({
    p2: { name: 'Bruno', username: 'bruno', role: 'member', active: true, createdAt: 3 },
    p1: { name: 'Ana', username: 'ana', role: 'member', active: true, deleted: true, createdAt: 2 },
    admin: { name: 'Admin', username: 'admin', role: 'admin', active: true, createdAt: 1 },
    broken: { role: 'member' },
  });
  assert.deepEqual(list.map((item) => item.id), ['admin', 'p1', 'p2']);
  assert.equal(list[1].deleted, true);
});

test('visibility defaults to restricted and normalizes malformed values', () => {
  assert.deepEqual(normalizeVisibility(null), { mode: 'restricted', profileIds: {} });
  assert.deepEqual(normalizeVisibility({ mode: 'all', profileIds: [] }), {
    mode: 'all',
    profileIds: {},
  });
  assert.deepEqual(normalizeVisibility({ mode: 'restricted', profileIds: { p2: true, x: 'yes' } }), {
    mode: 'restricted',
    profileIds: { p2: true },
  });
});

test('resolveAllowedActorIds enforces admin, all and restricted visibility', () => {
  const allIds = profiles.map((p) => p.id);
  assert.deepEqual(
    resolveAllowedActorIds({
      role: 'admin',
      viewerProfileId: 'admin',
      visibility: { mode: 'restricted', profileIds: {} },
      allProfileIds: allIds,
    }),
    allIds
  );
  assert.deepEqual(
    resolveAllowedActorIds({
      role: 'member',
      viewerProfileId: 'p1',
      visibility: { mode: 'all', profileIds: {} },
      allProfileIds: allIds,
    }),
    allIds
  );
  assert.deepEqual(
    resolveAllowedActorIds({
      role: 'member',
      viewerProfileId: 'p1',
      visibility: { mode: 'restricted', profileIds: { p2: true, p3: false, ghost: true } },
      allProfileIds: allIds,
    }),
    ['p1', 'p2']
  );
});

test('visibilitySummary describes what a member sees', () => {
  assert.equal(
    visibilitySummary({ role: 'admin', viewerProfileId: 'admin', visibility: null, profiles }),
    'Toda a família'
  );
  assert.equal(
    visibilitySummary({
      role: 'member',
      viewerProfileId: 'p1',
      visibility: { mode: 'restricted', profileIds: {} },
      profiles,
    }),
    'Apenas os seus registos'
  );
  assert.equal(
    visibilitySummary({
      role: 'member',
      viewerProfileId: 'p1',
      visibility: { mode: 'restricted', profileIds: { p2: true } },
      profiles,
    }),
    'Os seus + Bruno'
  );
});

test('checkTransactionMutable gates ownership, 1h window and transfers', () => {
  const now = 2_000_000_000_000;
  const own = { type: 'expense.create', actorProfileId: 'p1', clientTs: now - 1000 };
  assert.equal(checkTransactionMutable('p1', own, now).allowed, true);
  assert.equal(checkTransactionMutable('p2', own, now).allowed, false);
  assert.equal(checkTransactionMutable('p1', null, now).allowed, false);
  assert.equal(
    checkTransactionMutable(
      'p1',
      { ...own, clientTs: now - TRANSACTION_EDIT_WINDOW_MS - 1 },
      now
    ).allowed,
    false
  );
  assert.equal(
    checkTransactionMutable(
      'p1',
      { ...own, clientTs: now - TRANSACTION_EDIT_WINDOW_MS },
      now
    ).allowed,
    true
  );
  assert.equal(
    checkTransactionMutable('p1', { ...own, type: 'transfer' }, now).allowed,
    false
  );
  assert.equal(
    checkTransactionMutable('p1', { ...own, type: 'transfer' }, now, 'admin').allowed,
    true
  );
  assert.equal(
    checkTransactionMutable('admin', { ...own, type: 'transfer' }, now, 'admin').allowed,
    true
  );
  // Admin exception only applies to transfers, not to other people's transactions.
  assert.equal(checkTransactionMutable('admin', own, now, 'admin').allowed, false);
  assert.equal(
    checkTransactionMutable(
      'admin',
      { ...own, actorProfileId: 'admin', clientTs: now - TRANSACTION_EDIT_WINDOW_MS - 1 },
      now,
      'admin'
    ).allowed,
    false
  );
});

test('snapshot.merge is admin-only and lives in actor ops, not configOps', () => {
  assert.equal(isConfigOpType('snapshot.merge'), false);
  assert.equal(isAdminOnlyOpType('snapshot.merge'), true);
  assert.equal(isMemberOpType('snapshot.merge'), false);
  assert.equal(isConfigOpType('wallet.create'), true);
  assert.equal(isAdminOnlyOpType('expense.create'), false);
});
