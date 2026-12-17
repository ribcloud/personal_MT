// Durable local storage for ops (source of truth while offline) and metadata.
// Uses IndexedDB when available and falls back to localStorage.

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
const DB_VERSION = 1;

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
  op: DataOp;
  synced: boolean;
}

interface MetaRow {
  key: string;
  value: string;
}

class IndexedDbStore implements LocalStore {
  constructor(private readonly db: IDBDatabase) {}

  getAllOps(uid: string): Promise<StoredOp[]> {
    return new Promise((resolve, reject) => {
      const request = this.db
        .transaction('ops', 'readonly')
        .objectStore('ops')
        .index('uid')
        .getAll(uid);
      request.onsuccess = () => {
        const rows = (request.result ?? []) as OpRow[];
        resolve(
          rows
            .filter((row) => row && row.op && row.op.opId)
            .map((row) => ({ op: row.op, synced: row.synced === true }))
        );
      };
      request.onerror = () => reject(request.error);
    });
  }

  putOp(uid: string, op: DataOp, synced: boolean): Promise<void> {
    return new Promise((resolve, reject) => {
      const row: OpRow = { key: rowKey(uid, op.opId), uid, opId: op.opId, op, synced };
      const request = this.db.transaction('ops', 'readwrite').objectStore('ops').put(row);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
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

class LocalStorageStore implements LocalStore {
  private read<T>(key: string, fallback: T): T {
    try {
      if (typeof localStorage === 'undefined') return fallback;
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  }

  private write(key: string, value: unknown): void {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(key, JSON.stringify(value));
    } catch (err) {
      console.warn('Armazenamento local indisponível:', err);
    }
  }

  private opsKey(uid: string): string {
    return `financas_ops_v2_${uid}`;
  }

  private metaKey(uid: string): string {
    return `financas_meta_v2_${uid}`;
  }

  async getAllOps(uid: string): Promise<StoredOp[]> {
    const map = this.read<Record<string, StoredOp>>(this.opsKey(uid), {});
    return Object.values(map)
      .filter((entry) => entry && entry.op && entry.op.opId)
      .map((entry) => ({ op: entry.op, synced: entry.synced === true }));
  }

  async putOp(uid: string, op: DataOp, synced: boolean): Promise<void> {
    const map = this.read<Record<string, StoredOp>>(this.opsKey(uid), {});
    map[op.opId] = { op, synced };
    this.write(this.opsKey(uid), map);
  }

  async markSynced(uid: string, opIds: string[]): Promise<void> {
    if (opIds.length === 0) return;
    const map = this.read<Record<string, StoredOp>>(this.opsKey(uid), {});
    for (const opId of opIds) {
      if (map[opId]) map[opId].synced = true;
    }
    this.write(this.opsKey(uid), map);
  }

  async deleteOps(uid: string, opIds: string[]): Promise<void> {
    if (opIds.length === 0) return;
    const map = this.read<Record<string, StoredOp>>(this.opsKey(uid), {});
    for (const opId of opIds) delete map[opId];
    this.write(this.opsKey(uid), map);
  }

  async clearOps(uid: string): Promise<void> {
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(this.opsKey(uid));
    } catch {
      /* ignore */
    }
  }

  async getMeta(uid: string, key: string): Promise<string | null> {
    const map = this.read<Record<string, string>>(this.metaKey(uid), {});
    return map[key] ?? null;
  }

  async setMeta(uid: string, key: string, value: string): Promise<void> {
    const map = this.read<Record<string, string>>(this.metaKey(uid), {});
    map[key] = value;
    this.write(this.metaKey(uid), map);
  }
}

export async function createLocalStore(): Promise<LocalStore> {
  if (typeof indexedDB !== 'undefined') {
    try {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
          const database = request.result;
          if (!database.objectStoreNames.contains('ops')) {
            const store = database.createObjectStore('ops', { keyPath: 'key' });
            store.createIndex('uid', 'uid', { unique: false });
          }
          if (!database.objectStoreNames.contains('meta')) {
            database.createObjectStore('meta', { keyPath: 'key' });
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error('IndexedDB bloqueado'));
      });
      return new IndexedDbStore(db);
    } catch (err) {
      console.warn('IndexedDB indisponível, a usar localStorage:', err);
    }
  }
  return new LocalStorageStore();
}
