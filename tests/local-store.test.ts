import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLocalStore } from '../src/lib/local-store';
import type { DataOp } from '../src/lib/ops';

function fakeLocalStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key: string) => data.get(key) ?? null,
    key: (index: number) => [...data.keys()][index] ?? null,
    removeItem: (key: string) => void data.delete(key),
    setItem: (key: string, value: string) => void data.set(key, value),
  } as Storage;
}

function makeOp(opId: string, lamport: number): DataOp {
  return {
    opId,
    deviceId: 'device-1',
    lamport,
    clientTs: 1,
    schemaVersion: 2,
    type: 'wallet.delete',
    payload: { id: 'w1' },
    source: 'web',
  };
}

test('local store persists ops, metadata and sync flags (IndexedDB)', async () => {
  const original = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = fakeLocalStorage();

  try {
    const store = await createLocalStore();

    await store.putOp('uid1', makeOp('op-1', 1), false);
    await store.putOp('uid1', makeOp('op-2', 2), false);
    await store.setMeta('uid1', 'deviceId', 'device-1');

    let ops = await store.getAllOps('uid1');
    assert.equal(ops.length, 2);
    assert.deepEqual(
      ops.map((entry) => [entry.op.opId, entry.synced]).sort(),
      [
        ['op-1', false],
        ['op-2', false],
      ]
    );
    assert.equal(await store.getMeta('uid1', 'deviceId'), 'device-1');

    await store.markSynced('uid1', ['op-1']);
    ops = await store.getAllOps('uid1');
    assert.equal(ops.find((entry) => entry.op.opId === 'op-1')?.synced, true);
    assert.equal(ops.find((entry) => entry.op.opId === 'op-2')?.synced, false);

    await store.deleteOps('uid1', ['op-1']);
    ops = await store.getAllOps('uid1');
    assert.deepEqual(
      ops.map((entry) => entry.op.opId),
      ['op-2']
    );

    // Data from another uid is isolated.
    await store.putOp('uid2', makeOp('op-9', 1), true);
    assert.equal((await store.getAllOps('uid1')).length, 1);
    assert.equal((await store.getAllOps('uid2')).length, 1);

    await store.clearOps('uid1');
    assert.equal((await store.getAllOps('uid1')).length, 0);
    assert.equal((await store.getAllOps('uid2')).length, 1);
  } finally {
    if (original === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = original;
    }
  }
});

test('encrypted records survive reopening and reject modified ciphertext', async () => {
  const store = await createLocalStore();
  await store.putOp('family::profile', makeOp('one', 1), false);
  const reopened = await createLocalStore();
  assert.equal((await reopened.getAllOps('family::profile'))[0].op.opId, 'one');
  const req = indexedDB.open('financas-mt-local');
  await new Promise<void>((resolve, reject) => {
    req.onsuccess = () => {
      const tx = req.result.transaction('ops', 'readwrite');
      const ops = tx.objectStore('ops');
      const read = ops.get('family::profile::one');
      read.onsuccess = () => {
        const row = read.result;
        assert.equal(row.op, undefined);
        new Uint8Array(row.encrypted)[0] ^= 1;
        ops.put(row);
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    };
    req.onerror = () => reject(req.error);
  });
  await assert.rejects(reopened.getAllOps('family::profile'));
  req.result.close();
});
