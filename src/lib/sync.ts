// Offline-first sync runtime: durable local op log + append-only RTDB transport
// (`users/{uid}/ops/{opId}`). Remote and local ops are merged as a set (by
// opId) and the UI state is always the deterministic projection of that set.

import { get, onChildAdded, onValue, ref, set, update } from 'firebase/database';
import { db } from './firebase';
import { createLocalStore, type LocalStore, type StoredOp } from './local-store';
import {
  DATA_COLLECTIONS,
  OPS_SCHEMA_VERSION,
  buildSnapshotMergeOp,
  compareOps,
  project,
  toList,
  type DataCollection,
  type DataOp,
  type OpType,
  type ProjectionState,
} from './ops';

const LEGACY_CACHE_PREFIX = 'financas_local';

export interface SyncStatus {
  online: boolean;
  pending: number;
  syncing: boolean;
  lastSyncAt: number | null;
  deviceId: string | null;
}

interface Runtime {
  uid: string;
  store: LocalStore;
  deviceId: string;
  lamport: number;
  ops: Map<string, StoredOp>;
  state: ProjectionState;
  listeners: Set<(state: ProjectionState) => void>;
  statusListeners: Set<(status: SyncStatus) => void>;
  online: boolean;
  syncing: boolean;
  lastSyncAt: number | null;
  ready: Promise<void>;
  flushing: Promise<void> | null;
  migrating: Promise<void> | null;
  migrated: boolean;
  recomputeTimer: ReturnType<typeof setTimeout> | null;
  unsubs: Array<() => void>;
  attached: boolean;
  seededOpId: string | null;
}

const runtimes = new Map<string, Runtime>();
let storePromise: Promise<LocalStore> | null = null;

function getStore(): Promise<LocalStore> {
  if (!storePromise) storePromise = createLocalStore();
  return storePromise;
}

export function generateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidOp(op: unknown): op is DataOp {
  return (
    isRecord(op) &&
    typeof op.opId === 'string' &&
    op.opId.length > 0 &&
    typeof op.type === 'string' &&
    typeof op.lamport === 'number' &&
    typeof op.deviceId === 'string'
  );
}

function emitState(rt: Runtime): void {
  for (const listener of rt.listeners) {
    try {
      listener(rt.state);
    } catch (err) {
      console.warn('Erro num listener de projeção:', err);
    }
  }
}

function snapshotStatus(rt: Runtime): SyncStatus {
  let pending = 0;
  for (const entry of rt.ops.values()) if (!entry.synced) pending += 1;
  return {
    online: rt.online,
    pending,
    syncing: rt.syncing,
    lastSyncAt: rt.lastSyncAt,
    deviceId: rt.deviceId || null,
  };
}

function emitStatus(rt: Runtime): void {
  const status = snapshotStatus(rt);
  for (const listener of rt.statusListeners) {
    try {
      listener(status);
    } catch (err) {
      console.warn('Erro num listener de estado de sincronização:', err);
    }
  }
}

function recompute(rt: Runtime): void {
  rt.state = project([...rt.ops.values()].map((entry) => entry.op));
  emitState(rt);
  emitStatus(rt);
}

function scheduleRecompute(rt: Runtime): void {
  if (rt.recomputeTimer) return;
  rt.recomputeTimer = setTimeout(() => {
    rt.recomputeTimer = null;
    recompute(rt);
  }, 20);
}

function readLegacyLocalCollections(uid: string): Partial<Record<DataCollection, unknown[]>> {
  const result: Partial<Record<DataCollection, unknown[]>> = {};
  if (typeof localStorage === 'undefined') return result;
  for (const collection of DATA_COLLECTIONS) {
    try {
      const raw = localStorage.getItem(`${LEGACY_CACHE_PREFIX}_${uid}_${collection}`);
      if (!raw) continue;
      const list = toList(JSON.parse(raw));
      if (list.length > 0) result[collection] = list;
    } catch {
      /* ignore corrupt legacy cache */
    }
  }
  return result;
}

function clearLegacyLocalCache(uid: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const prefix = `${LEGACY_CACHE_PREFIX}_${uid}_`;
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith(prefix)) keys.push(key);
    }
    keys.forEach((key) => localStorage.removeItem(key));
  } catch {
    /* ignore */
  }
}

function ensureRuntime(uid: string): Runtime {
  const existing = runtimes.get(uid);
  if (existing) return existing;

  const rt: Runtime = {
    uid,
    store: null as unknown as LocalStore,
    deviceId: '',
    lamport: 0,
    ops: new Map(),
    state: project([]),
    listeners: new Set(),
    statusListeners: new Set(),
    online: false,
    syncing: false,
    lastSyncAt: null,
    ready: Promise.resolve(),
    flushing: null,
    migrating: null,
    migrated: false,
    recomputeTimer: null,
    unsubs: [],
    attached: false,
    seededOpId: null,
  };
  rt.ready = (async () => {
    try {
      rt.store = await getStore();
      await initRuntime(rt);
    } catch (err) {
      console.warn('Falha ao iniciar o runtime de sincronização:', err);
      attachFirebase(rt);
    }
  })();
  runtimes.set(uid, rt);
  return rt;
}

async function initRuntime(rt: Runtime): Promise<void> {
  const store = rt.store;
  let deviceId = await store.getMeta(rt.uid, 'deviceId');
  if (!deviceId) {
    deviceId = generateUUID();
    await store.setMeta(rt.uid, 'deviceId', deviceId);
  }
  rt.deviceId = deviceId;

  rt.lamport = Number(await store.getMeta(rt.uid, 'lamport')) || 0;

  const storedOps = await store.getAllOps(rt.uid);
  for (const entry of storedOps) {
    if (!entry?.op?.opId) continue;
    rt.ops.set(entry.op.opId, { op: entry.op, synced: entry.synced === true });
    if (typeof entry.op.lamport === 'number' && entry.op.lamport > rt.lamport) {
      rt.lamport = entry.op.lamport;
    }
  }
  rt.state = project([...rt.ops.values()].map((entry) => entry.op));
  emitState(rt);
  emitStatus(rt);

  // Offline-friendly first load: seed a baseline op from the legacy cache so
  // the UI still has data before the server is reachable. The remote migration
  // replaces this unsynced seed if the server has newer legacy data.
  const localFlag = await store.getMeta(rt.uid, 'migrated');
  if (localFlag !== '1' && rt.ops.size === 0) {
    const legacy = readLegacyLocalCollections(rt.uid);
    if (DATA_COLLECTIONS.some((collection) => (legacy[collection]?.length ?? 0) > 0)) {
      const op = buildSnapshotMergeOp({
        opId: generateUUID(),
        deviceId: rt.deviceId,
        clientTs: Date.now(),
        lamport: 0,
        collections: legacy,
        source: 'web',
      });
      rt.ops.set(op.opId, { op, synced: false });
      rt.seededOpId = op.opId;
      await store.putOp(rt.uid, op, false);
      await store.setMeta(rt.uid, 'migrated', '1');
      recompute(rt);
    }
  }

  attachFirebase(rt);
  void ensureRemoteMigration(rt);
}

function attachFirebase(rt: Runtime): void {
  if (rt.attached) return;
  rt.attached = true;

  try {
    const unsubConnected = onValue(ref(db, '.info/connected'), (snapshot) => {
      const online = snapshot.val() === true;
      const wasOnline = rt.online;
      rt.online = online;
      emitStatus(rt);
      if (online) {
        if (!wasOnline || !rt.migrated) {
          void ensureRemoteMigration(rt).finally(() => void flush(rt));
        } else {
          void flush(rt);
        }
      }
    });
    rt.unsubs.push(unsubConnected);
  } catch (err) {
    console.warn('Falha ao observar o estado da ligação:', err);
  }

  try {
    const unsubOps = onChildAdded(
      ref(db, `users/${rt.uid}/ops`),
      (snapshot) => {
        const op = snapshot.val() as DataOp | null;
        if (!isValidOp(op)) return;
        if (rt.ops.has(op.opId)) return;
        rt.ops.set(op.opId, { op, synced: true });
        if (typeof op.lamport === 'number' && op.lamport > rt.lamport) {
          rt.lamport = op.lamport;
          void rt.store.setMeta(rt.uid, 'lamport', String(rt.lamport)).catch(() => undefined);
        }
        void rt.store
          .putOp(rt.uid, op, true)
          .catch((err) => console.warn('Falha ao guardar operação remota:', err));
        scheduleRecompute(rt);
      },
      (error) => {
        console.warn('Falha ao receber operações remotas:', error);
      }
    );
    rt.unsubs.push(unsubOps);
  } catch (err) {
    console.warn('Falha ao subscrever as operações remotas:', err);
  }
}

async function opExistsRemotely(rt: Runtime, opId: string): Promise<boolean> {
  try {
    const snapshot = await get(ref(db, `users/${rt.uid}/ops/${opId}`));
    return snapshot.exists();
  } catch {
    return false;
  }
}

function flush(rt: Runtime): Promise<void> {
  if (rt.flushing) return rt.flushing;
  if (!rt.online) return Promise.resolve();

  // `rt.flushing` must be assigned to a pending promise BEFORE the async body
  // starts. If the queue is empty the body completes synchronously, and the old
  // pattern (`rt.flushing = (async () => { ... })()`) overwrote the `null` set
  // in `finally` with an already-resolved promise, blocking all later flushes.
  let finish!: () => void;
  const task = new Promise<void>((resolve) => {
    finish = resolve;
  });
  rt.flushing = task;
  rt.syncing = true;
  emitStatus(rt);

  void (async () => {
    try {
      const pending = [...rt.ops.values()]
        .filter((entry) => !entry.synced)
        // A cache-seeded baseline waits for the remote migration check so stale
        // local data never reaches the server ahead of the authoritative one.
        .filter((entry) => !(entry.op.opId === rt.seededOpId && !rt.migrated))
        .sort((a, b) => compareOps(a.op, b.op));

      for (const entry of pending) {
        if (!rt.online) break;
        try {
          await set(ref(db, `users/${rt.uid}/ops/${entry.op.opId}`), entry.op);
        } catch (error) {
          // A write-once rule rejects a retry if the op is already on the server:
          // that is a success, not a failure.
          const alreadyThere = await opExistsRemotely(rt, entry.op.opId);
          if (!alreadyThere) {
            console.warn('Falha ao enviar operação; será repetida:', entry.op.opId, error);
            break;
          }
        }
        const current = rt.ops.get(entry.op.opId);
        if (current) current.synced = true;
        await rt.store.putOp(rt.uid, entry.op, true).catch((err) => {
          console.warn('Falha ao marcar operação como sincronizada:', err);
        });
        emitStatus(rt);
      }
      rt.lastSyncAt = Date.now();
    } finally {
      rt.syncing = false;
      rt.flushing = null;
      emitStatus(rt);
      finish();
      // Sealguma operação ficou pendente (falha transitória), tenta de novo.
      if (rt.online && [...rt.ops.values()].some((entry) => !entry.synced)) {
        setTimeout(() => {
          void flush(rt);
        }, 5000);
      }
    }
  })();
  return task;
}

async function ensureRemoteMigration(rt: Runtime): Promise<void> {
  if (rt.migrated) return;
  if (rt.migrating) return rt.migrating;

  rt.migrating = (async () => {
    try {
      const marker = await get(ref(db, `users/${rt.uid}/meta/opsMigratedAt`));
      if (marker.exists()) {
        // Another device already migrated. Drop a cache-seeded baseline that
        // was never sent so stale local cache cannot resurrect old records.
        if (rt.ops.size === 1) {
          const only = [...rt.ops.values()][0];
          if (only.op.type === 'snapshot.merge' && !only.synced) {
            rt.ops.delete(only.op.opId);
            rt.seededOpId = null;
            await rt.store.deleteOps(rt.uid, [only.op.opId]).catch(() => undefined);
            recompute(rt);
          }
        }
        rt.migrated = true;
        await rt.store.setMeta(rt.uid, 'migrated', '1').catch(() => undefined);
        return;
      }

      const collections: Partial<Record<DataCollection, unknown[]>> = {};
      for (const collection of DATA_COLLECTIONS) {
        try {
          const snapshot = await get(ref(db, `users/${rt.uid}/${collection}`));
          const list = toList(snapshot.val());
          if (list.length > 0) collections[collection] = list;
        } catch (err) {
          console.warn(`Não foi possível ler a coleção legada ${collection}:`, err);
        }
      }

      const legacyLocal = readLegacyLocalCollections(rt.uid);
      for (const collection of DATA_COLLECTIONS) {
        if (!collections[collection]?.length && legacyLocal[collection]?.length) {
          collections[collection] = legacyLocal[collection];
        }
      }
      const hasLegacy = DATA_COLLECTIONS.some(
        (collection) => (collections[collection]?.length ?? 0) > 0
      );

      // Replace an unsynced cache-seeded baseline with the authoritative remote
      // legacy snapshot when one exists.
      if (hasLegacy && rt.ops.size === 1) {
        const only = [...rt.ops.values()][0];
        if (only.op.type === 'snapshot.merge' && !only.synced) {
          rt.ops.delete(only.op.opId);
          rt.seededOpId = null;
          await rt.store.deleteOps(rt.uid, [only.op.opId]).catch(() => undefined);
        }
      }

      if (hasLegacy && rt.ops.size === 0) {
        let remoteOpsExist = false;
        try {
          const remoteOps = await get(ref(db, `users/${rt.uid}/ops`));
          remoteOpsExist = remoteOps.exists();
        } catch {
          remoteOpsExist = false;
        }
        if (!remoteOpsExist) {
          const op = buildSnapshotMergeOp({
            opId: generateUUID(),
            deviceId: rt.deviceId,
            clientTs: Date.now(),
            lamport: 0,
            collections,
            source: 'web',
          });
          rt.ops.set(op.opId, { op, synced: false });
          await rt.store.putOp(rt.uid, op, false).catch(() => undefined);
          recompute(rt);
        }
      }

      await set(ref(db, `users/${rt.uid}/meta/opsMigratedAt`), Date.now());
      rt.migrated = true;
      await rt.store.setMeta(rt.uid, 'migrated', '1').catch(() => undefined);
      void flush(rt);
    } catch (error) {
      console.warn('Migração de dados legados adiada:', error);
    } finally {
      rt.migrating = null;
    }
  })();
  return rt.migrating;
}

export async function appendOp(
  uid: string,
  type: OpType,
  payload: Record<string, any>,
  options: { lamport?: number; clientTs?: number; opId?: string } = {}
): Promise<DataOp> {
  const rt = ensureRuntime(uid);
  await rt.ready;

  let lamport = options.lamport;
  if (lamport === undefined) {
    rt.lamport += 1;
    lamport = rt.lamport;
    await rt.store.setMeta(uid, 'lamport', String(rt.lamport)).catch(() => undefined);
  }

  const op: DataOp = {
    opId: options.opId ?? generateUUID(),
    deviceId: rt.deviceId || 'web-device',
    lamport,
    clientTs: options.clientTs ?? Date.now(),
    schemaVersion: OPS_SCHEMA_VERSION,
    type,
    payload: payload ?? {},
    source: 'web',
  };

  const existing = rt.ops.get(op.opId);
  if (existing) return existing.op;

  rt.ops.set(op.opId, { op, synced: false });
  await rt.store.putOp(uid, op, false).catch((err) => {
    console.warn('Falha ao persistir a operação local:', err);
  });
  recompute(rt);
  void flush(rt);
  return op;
}

export function subscribeProjection(
  uid: string,
  callback: (state: ProjectionState) => void
): () => void {
  const rt = ensureRuntime(uid);
  rt.listeners.add(callback);
  callback(rt.state);
  return () => {
    rt.listeners.delete(callback);
  };
}

export function subscribeToList<T>(
  uid: string,
  path: DataCollection,
  callback: (items: T[]) => void
): () => void {
  return subscribeProjection(uid, (state) => {
    const items = (state[path] as unknown as Array<T & { isDeleted?: boolean }>) ?? [];
    callback(items.filter((item) => !item?.isDeleted) as T[]);
  });
}

export function subscribeSyncStatus(
  uid: string,
  callback: (status: SyncStatus) => void
): () => void {
  const rt = ensureRuntime(uid);
  rt.statusListeners.add(callback);
  callback(snapshotStatus(rt));
  return () => {
    rt.statusListeners.delete(callback);
  };
}

export async function getProjectionState(
  uid: string,
  options: { refreshFromRemote?: boolean } = {}
): Promise<ProjectionState> {
  const rt = ensureRuntime(uid);
  await rt.ready;
  if (options.refreshFromRemote) {
    try {
      const snapshot = await get(ref(db, `users/${rt.uid}/ops`));
      const remoteOps = toList<DataOp>(snapshot.val());
      let added = false;
      for (const op of remoteOps) {
        if (!isValidOp(op) || rt.ops.has(op.opId)) continue;
        rt.ops.set(op.opId, { op, synced: true });
        await rt.store.putOp(uid, op, true).catch(() => undefined);
        added = true;
      }
      if (added) recompute(rt);
    } catch {
      /* offline: the local op log is the best available state */
    }
  }
  return rt.state;
}

export async function resetRemoteAccount(uid: string): Promise<void> {
  const rt = ensureRuntime(uid);
  await rt.ready;

  const resetOp = await appendOp(uid, 'system.reset', {});

  // The reset op supersedes all earlier local ops; drop them from the outbox.
  const removeIds: string[] = [];
  for (const opId of [...rt.ops.keys()]) {
    if (opId !== resetOp.opId) {
      rt.ops.delete(opId);
      removeIds.push(opId);
    }
  }
  await rt.store.deleteOps(uid, removeIds).catch((err) => console.warn(err));
  clearLegacyLocalCache(uid);
  recompute(rt);

  // Remove legacy nodes so old clients cannot keep writing to a second model.
  try {
    const updates: Record<string, null> = {};
    for (const collection of DATA_COLLECTIONS) updates[`users/${uid}/${collection}`] = null;
    updates[`users/${uid}/profiles`] = null;
    updates[`users/${uid}/remote_commands`] = null;
    await update(ref(db), updates);
    await set(ref(db, `users/${uid}/meta/opsMigratedAt`), Date.now());
    rt.migrated = true;
    await rt.store.setMeta(uid, 'migrated', '1').catch(() => undefined);
  } catch (error) {
    console.warn('Não foi possível limpar os nós legados agora:', error);
  }
  void flush(rt);
}
