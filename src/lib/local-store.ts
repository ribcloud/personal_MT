// Durable local storage for ops (source of truth while offline) and metadata.
// Financial records use a non-extractable Web Crypto key stored in IndexedDB.

import type { DataOp } from './ops';

export interface StoredOp {
  op: DataOp;
  synced: boolean;
}

export interface LocalStore {
  getAllOps(uid: string): Promise<StoredOp[]>;
  putOp(uid: string, op: DataOp, synced: boolean): Promise<void>;
  markSynced(uid: string, opIds: string[]): Promise<void>;
  deleteOps(uid: string, opIds: string[]): Promise<void>;
  clearOps(uid: string): Promise<void>;
  getMeta(uid: string, key: string): Promise<string | null>;
  setMeta(uid: string, key: string, value: string): Promise<void>;
}

const DB_NAME = 'financas-mt-local';
const DB_VERSION = 2;

function rowKey(uid: string, opId: string): string {
  return `${uid}::${opId}`;
}

function metaKey(uid: string, key: string): string {
  return `${uid}::${key}`;
}

interface OpRow {
  key: string;
  uid: string;
  opId: string;
  op?: DataOp; // Only present before migration.
  iv?: ArrayBuffer;
  encrypted?: ArrayBuffer;
  synced: boolean;
}

interface MetaRow {
  key: string;
  value: string;
}

class IndexedDbStore implements LocalStore {
  constructor(private readonly db: IDBDatabase, private readonly key: CryptoKey) {}

  private async seal(uid: string, op: DataOp, synced: boolean): Promise<OpRow> {
    const key = rowKey(uid, op.opId);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encoder = new TextEncoder();
    const encrypted = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: encoder.encode(key) },
      this.key, encoder.encode(JSON.stringify(op))
    );
    return { key, uid, opId: op.opId, synced, iv: iv.buffer, encrypted };
  }

  private async open(row: OpRow): Promise<StoredOp> {
    if (!row.encrypted || !row.iv || row.key !== rowKey(row.uid, row.opId)) {
      throw new Error('Registo local inválido.');
    }
    const bytes = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: row.iv, additionalData: new TextEncoder().encode(row.key) },
      this.key, row.encrypted
    );
    const op: DataOp = JSON.parse(new TextDecoder().decode(bytes));
    if (op.opId !== row.opId) throw new Error('Identificador local inválido.');
    return { op, synced: row.synced === true };
  }

  async migrate(): Promise<void> {
    const rows = await requestResult<OpRow[]>(this.db.transaction('ops').objectStore('ops').getAll());
    for (const row of rows) {
      if (!row.op) continue;
      const next = await this.seal(row.uid, row.op, row.synced);
      if (next.key !== row.key) throw new Error('Operação antiga inválida.');
      await this.save(next, true);
    }
    // Remove a legacy fallback only after all its records have been committed.
    if (typeof localStorage === 'undefined') return;
    for (const name of Object.keys(localStorage).filter(k => k.startsWith('financas_ops_v2_'))) {
      const uid = name.slice('financas_ops_v2_'.length);
      const raw = localStorage.getItem(name);
      if (!raw) continue;
      for (const entry of Object.values(JSON.parse(raw) as Record<string, StoredOp>)) {
        await this.save(await this.seal(uid, entry.op, entry.synced), true);
      }
      if (localStorage.getItem(name) === raw) localStorage.removeItem(name);
    }
  }

  async getAllOps(uid: string): Promise<StoredOp[]> {
    const index = this.db.transaction('ops').objectStore('ops').index('uid');
    const rows = await requestResult<OpRow[]>(index.getAll(uid));
    return Promise.all(rows.map(row => this.open(row)));
  }

  private save(row: OpRow, migrating = false): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction('ops', 'readwrite');
      const store = tx.objectStore('ops');
      const request = store.get(row.key);
      request.onsuccess = () => {
        const current: OpRow | undefined = request.result;
        if (migrating && current?.encrypted) return;
        if (current?.synced) row.synced = true;
        store.put(row);
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
  }

  async putOp(uid: string, op: DataOp, synced: boolean): Promise<void> {
    await this.save(await this.seal(uid, op, synced));
  }

  async markSynced(uid: string, opIds: string[]): Promise<void> {
    if (opIds.length === 0) return;
    await new Promise<void>((resolve, reject) => {
      const tx = this.db.transaction('ops', 'readwrite');
      const store = tx.objectStore('ops');
      for (const opId of opIds) {
        const request = store.get(rowKey(uid, opId));
        request.onsuccess = () => {
          const row = request.result as OpRow | undefined;
          if (row) {
            row.synced = true;
            store.put(row);
          }
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  async deleteOps(uid: string, opIds: string[]): Promise<void> {
    if (opIds.length === 0) return;
    await new Promise<void>((resolve, reject) => {
      const tx = this.db.transaction('ops', 'readwrite');
      const store = tx.objectStore('ops');
      for (const opId of opIds) store.delete(rowKey(uid, opId));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  clearOps(uid: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction('ops', 'readwrite');
      const store = tx.objectStore('ops');
      const request = store.index('uid').getAllKeys(uid);
      request.onsuccess = () => {
        for (const key of request.result) store.delete(key);
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  getMeta(uid: string, key: string): Promise<string | null> {
    return new Promise((resolve, reject) => {
      const request = this.db
        .transaction('meta', 'readonly')
        .objectStore('meta')
        .get(metaKey(uid, key));
      request.onsuccess = () => {
        const row = request.result as MetaRow | undefined;
        resolve(row ? String(row.value) : null);
      };
      request.onerror = () => reject(request.error);
    });
  }

  setMeta(uid: string, key: string, value: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const row: MetaRow = { key: metaKey(uid, key), value };
      const request = this.db.transaction('meta', 'readwrite').objectStore('meta').put(row);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }
}

function requestResult<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function localKey(db: IDBDatabase): Promise<CryptoKey> {
  const candidate = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return new Promise((resolve, reject) => {
    const tx = db.transaction('keys', 'readwrite');
    const store = tx.objectStore('keys');
    const request = store.get('ops');
    request.onsuccess = () => {
      if (!request.result) store.add(candidate, 'ops');
    };
    tx.oncomplete = () => resolve(request.result ?? candidate);
    tx.onabort = () => reject(tx.error);
  });
}

export async function createLocalStore(): Promise<LocalStore> {
  if (typeof indexedDB === 'undefined' || !globalThis.crypto?.subtle) {
    throw new Error('O armazenamento seguro requer HTTPS e IndexedDB.');
  }
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains('ops')) {
        const store = database.createObjectStore('ops', { keyPath: 'key' });
        store.createIndex('uid', 'uid', { unique: false });
      }
      if (!database.objectStoreNames.contains('meta')) database.createObjectStore('meta', { keyPath: 'key' });
      if (!database.objectStoreNames.contains('keys')) database.createObjectStore('keys');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Feche os outros separadores da aplicação e tente novamente.'));
  });
  db.onversionchange = () => db.close();
  const store = new IndexedDbStore(db, await localKey(db));
  await store.migrate();
  return store;
}
