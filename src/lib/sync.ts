// Family offline-first sync runtime: durable local op log per (family, viewer
// profile) + append-only RTDB transport:
//   families/{familyId}/configOps/{opId}        (wallets, admin only, visible to all)
//   families/{familyId}/ops/{actorProfileId}/{opId}  (member-authored ops)
// The UI state is always the deterministic projection of the visible op set.

import { get, onChildAdded, onValue, ref, set } from 'firebase/database';
import { db } from './firebase';
import { createLocalStore, type LocalStore, type StoredOp } from './local-store';
import {
  OPS_SCHEMA_VERSION,
  compareOps,
  project,
  sortOps,
  type DataOp,
  type OpType,
  type ProjectionState,
} from './ops';
import {
  isAdminOnlyOpType,
  isConfigOpType,
  isMemberOpType,
  type FamilyRole,
  type TransactionOriginInfo,
} from './family-utils';

export interface SyncSession {
  uid: string;
  familyId: string;
  profileId: string;
  role: FamilyRole;
  allowedActorProfileIds: string[];
}

export interface SyncStatus {
  online: boolean;
  pending: number;
  syncing: boolean;
  lastSyncAt: number | null;
  deviceId: string | null;
}

export interface TransactionOrigin extends TransactionOriginInfo {
  opId: string;
  mirrorId?: string;
}

interface Runtime {
  uid: string;
  session: SyncSession;
  scopeKey: string;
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
  recomputeTimer: ReturnType<typeof setTimeout> | null;
  unsubs: Array<() => void>;
  actorUnsubs: Map<string, () => void>;
  attached: boolean;
}

const runtimes = new Map<string, Runtime>();
const sessions = new Map<string, SyncSession>();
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

function scopeKeyFor(familyId: string, profileId: string): string {
  return `${familyId}::${profileId}`;
}

function opsPath(rt: Runtime, op: DataOp): string {
  const familyId = rt.session.familyId;
  if (isConfigOpType(op.type)) {
    return `families/${familyId}/configOps/${op.opId}`;
  }
  const actor = op.actorProfileId || rt.session.profileId;
  return `families/${familyId}/ops/${actor}/${op.opId}`;
}

function isStoredOpAllowed(rt: Runtime, op: DataOp): boolean {
  if (isConfigOpType(op.type)) return true;
  const actor = op.actorProfileId ?? null;
  if (!actor) return false;
  return (
    actor === rt.session.profileId ||
    rt.session.allowedActorProfileIds.includes(actor)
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
    if (runtimes.get(rt.uid) !== rt) return;
    recompute(rt);
  }, 20);
}

function detachFirebase(rt: Runtime): void {
  for (const unsub of rt.unsubs) {
    try {
      unsub();
    } catch {
      /* ignore */
    }
  }
  rt.unsubs = [];
  for (const unsub of rt.actorUnsubs.values()) {
    try {
      unsub();
    } catch {
      /* ignore */
    }
  }
  rt.actorUnsubs.clear();
  rt.attached = false;
  if (rt.recomputeTimer) {
    clearTimeout(rt.recomputeTimer);
    rt.recomputeTimer = null;
  }
}

function disposeRuntime(uid: string): void {
  const rt = runtimes.get(uid);
  if (!rt) return;
  detachFirebase(rt);
  runtimes.delete(uid);
}

function findLatestReset(rt: Runtime): DataOp | null {
  let latest: DataOp | null = null;
  for (const entry of rt.ops.values()) {
    if (entry.op.type !== 'system.reset') continue;
    if (!latest || compareOps(entry.op, latest) > 0) latest = entry.op;
  }
  return latest;
}

function pruneBeforeReset(rt: Runtime, resetOp: DataOp): string[] {
  const removed: string[] = [];
  for (const [opId, entry] of [...rt.ops.entries()]) {
    if (opId === resetOp.opId) continue;
    if (compareOps(entry.op, resetOp) < 0) {
      rt.ops.delete(opId);
      removed.push(opId);
    }
  }
  return removed;
}

interface IngestResult {
  op: DataOp;
  pruned: string[];
}

function ingestRemoteOp(rt: Runtime, raw: unknown, actorFromPath?: string): IngestResult | null {
  if (!isValidOp(raw)) return null;
  const op: DataOp =
    actorFromPath && !raw.actorProfileId
      ? { ...raw, actorProfileId: actorFromPath }
      : raw;
  if (rt.ops.has(op.opId)) return null;

  const latestReset = findLatestReset(rt);
  if (latestReset) {
    if (op.type === 'system.reset') {
      if (compareOps(op, latestReset) < 0) return null;
    } else if (compareOps(op, latestReset) < 0) {
      return null;
    }
  }

  rt.ops.set(op.opId, { op, synced: true });
  if (typeof op.lamport === 'number' && op.lamport > rt.lamport) {
    rt.lamport = op.lamport;
    void rt.store
      .setMeta(rt.scopeKey, 'lamport', String(rt.lamport))
      .catch(() => undefined);
  }
  const pruned = op.type === 'system.reset' ? pruneBeforeReset(rt, op) : [];
  return { op, pruned };
}

function handleRemoteOp(rt: Runtime, raw: unknown, actorFromPath?: string): void {
  const result = ingestRemoteOp(rt, raw, actorFromPath);
  if (!result) return;
  const { op, pruned } = result;
  void rt.store
    .putOp(rt.scopeKey, op, true)
    .catch((err) => console.warn('Falha ao guardar operação remota:', err));
  if (pruned.length > 0) {
    void rt.store
      .deleteOps(rt.scopeKey, pruned)
      .catch((err) => console.warn('Falha ao remover operações anteriores ao reset:', err));
  }
  scheduleRecompute(rt);
}

function attachActorListener(rt: Runtime, actorProfileId: string): void {
  if (rt.actorUnsubs.has(actorProfileId)) return;
  if (rt.actorUnsubs.size >= 200 && !rt.actorUnsubs.has(actorProfileId)) {
    // No realistic family has hundreds of profiles; guard against accidental loops.
  }
  try {
    const unsub = onChildAdded(
      ref(db, `families/${rt.session.familyId}/ops/${actorProfileId}`),
      (snapshot) => {
        handleRemoteOp(rt, snapshot.val(), actorProfileId);
      },
      (error) => {
        console.warn(`Falha ao receber operações do perfil ${actorProfileId}:`, error);
      }
    );
    rt.actorUnsubs.set(actorProfileId, unsub);
  } catch (err) {
    console.warn('Falha ao subscrever operações do perfil:', err);
  }
}

function attachConfigListener(rt: Runtime): void {
  try {
    const unsub = onChildAdded(
      ref(db, `families/${rt.session.familyId}/configOps`),
      (snapshot) => {
        const raw = snapshot.val();
        // Legacy imports stored in configOps were readable by every member; ignore them.
        if (raw && typeof raw === 'object' && (raw as { type?: unknown }).type === 'snapshot.merge') return;
        handleRemoteOp(rt, raw);
      },
      (error) => {
        console.warn('Falha ao receber operações de configuração:', error);
      }
    );
    rt.unsubs.push(unsub);
  } catch (err) {
    console.warn('Falha ao subscrever operações de configuração:', err);
  }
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
        // Flush pending ops on reconnect (also on the first online signal).
        if (!wasOnline || [...rt.ops.values()].some((entry) => !entry.synced)) {
          void flush(rt);
        }
      }
    });
    rt.unsubs.push(unsubConnected);
  } catch (err) {
    console.warn('Falha ao observar o estado da ligação:', err);
  }

  attachConfigListener(rt);
  for (const actor of rt.session.allowedActorProfileIds) {
    attachActorListener(rt, actor);
  }
  attachActorListener(rt, rt.session.profileId);
}

async function initRuntime(rt: Runtime): Promise<void> {
  const store = rt.store;
  const scope = rt.scopeKey;

  let deviceId = await store.getMeta(scope, 'deviceId');
  if (!deviceId) {
    deviceId = generateUUID();
    await store.setMeta(scope, 'deviceId', deviceId);
  }
  rt.deviceId = deviceId;
  rt.lamport = Number(await store.getMeta(scope, 'lamport')) || 0;

  const storedOps = await store.getAllOps(scope);
  const dropIds = new Set<string>();
  for (const entry of storedOps) {
    if (!entry?.op?.opId) continue;
    if (!isStoredOpAllowed(rt, entry.op)) {
      dropIds.add(entry.op.opId);
      continue;
    }
    rt.ops.set(entry.op.opId, { op: entry.op, synced: entry.synced === true });
    if (typeof entry.op.lamport === 'number' && entry.op.lamport > rt.lamport) {
      rt.lamport = entry.op.lamport;
    }
  }
  const latestReset = findLatestReset(rt);
  if (latestReset) {
    for (const id of pruneBeforeReset(rt, latestReset)) dropIds.add(id);
  }
  if (dropIds.size > 0) {
    await store.deleteOps(scope, [...dropIds]).catch(() => undefined);
  }

  rt.state = project([...rt.ops.values()].map((entry) => entry.op));
  emitState(rt);
  emitStatus(rt);
  attachFirebase(rt);
}

function getOrCreateRuntime(uid: string): Runtime | null {
  const session = sessions.get(uid);
  if (!session) return null;
  const existing = runtimes.get(uid);
  if (existing) {
    if (
      existing.session.familyId === session.familyId &&
      existing.session.profileId === session.profileId
    ) {
      return existing;
    }
    disposeRuntime(uid);
  }

  const rt: Runtime = {
    uid,
    session,
    scopeKey: scopeKeyFor(session.familyId, session.profileId),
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
    recomputeTimer: null,
    unsubs: [],
    actorUnsubs: new Map(),
    attached: false,
  };
  rt.ready = (async () => {
    try {
      rt.store = await getStore();
      if (runtimes.get(uid) !== rt) return;
      await initRuntime(rt);
    } catch (err) {
      console.warn('Falha ao iniciar o runtime de sincronização:', err);
    }
  })();
  runtimes.set(uid, rt);
  return rt;
}

async function applySessionChange(rt: Runtime): Promise<void> {
  await rt.ready;
  if (runtimes.get(rt.uid) !== rt) return;

  const allowed = new Set(rt.session.allowedActorProfileIds);
  allowed.add(rt.session.profileId);

  const removeIds: string[] = [];
  for (const entry of rt.ops.values()) {
    if (!isStoredOpAllowed(rt, entry.op)) {
      removeIds.push(entry.op.opId);
    }
  }
  if (removeIds.length > 0) {
    for (const id of removeIds) rt.ops.delete(id);
    await rt.store.deleteOps(rt.scopeKey, removeIds).catch(() => undefined);
    recompute(rt);
  }

  for (const [actor, unsub] of [...rt.actorUnsubs.entries()]) {
    if (!allowed.has(actor)) {
      try {
        unsub();
      } catch {
        /* ignore */
      }
      rt.actorUnsubs.delete(actor);
    }
  }
  for (const actor of allowed) {
    attachActorListener(rt, actor);
  }
}

export function setSyncSession(input: SyncSession): void {
  const allowed = [...new Set([input.profileId, ...input.allowedActorProfileIds.filter(Boolean)])];
  const next: SyncSession = { ...input, allowedActorProfileIds: allowed };
  sessions.set(input.uid, next);
  const rt = runtimes.get(input.uid);
  if (!rt) return;
  if (
    rt.session.familyId !== next.familyId ||
    rt.session.profileId !== next.profileId
  ) {
    disposeRuntime(input.uid);
    return;
  }
  const prevKey = rt.session.allowedActorProfileIds.join('|');
  rt.session = next;
  if (prevKey !== allowed.join('|')) {
    void applySessionChange(rt);
  }
}

export function clearSyncSession(uid: string): void {
  sessions.delete(uid);
  disposeRuntime(uid);
}

export function getSyncSession(uid: string): SyncSession | null {
  return sessions.get(uid) ?? null;
}

async function opExistsAt(rt: Runtime, op: DataOp): Promise<boolean> {
  try {
    const snapshot = await get(ref(db, opsPath(rt, op)));
    return snapshot.exists();
  } catch {
    return false;
  }
}

function flush(rt: Runtime): Promise<void> {
  if (rt.flushing) return rt.flushing;
  if (!rt.online) return Promise.resolve();
  if (runtimes.get(rt.uid) !== rt) return Promise.resolve();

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
        .filter((entry) => isStoredOpAllowed(rt, entry.op))
        .sort((a, b) => compareOps(a.op, b.op));

      for (const entry of pending) {
        if (!rt.online || runtimes.get(rt.uid) !== rt) break;
        if (isAdminOnlyOpType(entry.op.type) && rt.session.role !== 'admin') {
          console.warn('Operação de administrador ignorada para membro:', entry.op.opId);
          continue;
        }
        const path = opsPath(rt, entry.op);
        try {
          await set(ref(db, path), entry.op);
        } catch (error) {
          const alreadyThere = await opExistsAt(rt, entry.op);
          if (!alreadyThere) {
            console.warn('Falha ao enviar operação; será repetida:', entry.op.opId, error);
            break;
          }
        }
        if (runtimes.get(rt.uid) !== rt) return;
        const current = rt.ops.get(entry.op.opId);
        if (current) current.synced = true;
        await rt.store.putOp(rt.scopeKey, entry.op, true).catch((err) => {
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
      if (
        runtimes.get(rt.uid) === rt &&
        rt.online &&
        [...rt.ops.values()].some((entry) => !entry.synced && isStoredOpAllowed(rt, entry.op))
      ) {
        setTimeout(() => {
          if (runtimes.get(rt.uid) === rt) void flush(rt);
        }, 5000);
      }
    }
  })();
  return task;
}

export async function appendOp(
  uid: string,
  type: OpType,
  payload: Record<string, any>,
  options: { lamport?: number; clientTs?: number; opId?: string } = {}
): Promise<DataOp> {
  const rt = getOrCreateRuntime(uid);
  if (!rt) throw new Error('Sessão não iniciada. Inicie sessão novamente.');
  await rt.ready;

  const session = sessions.get(uid);
  if (!session) throw new Error('Sessão não iniciada. Inicie sessão novamente.');

  const config = isConfigOpType(type);
  if (isAdminOnlyOpType(type) && session.role !== 'admin') {
    throw new Error('Apenas o administrador pode gerir carteiras, importar ou repor dados.');
  }
  if (!config && !isMemberOpType(type) && type !== 'snapshot.merge') {
    throw new Error('Operação não suportada.');
  }

  let lamport = options.lamport;
  if (lamport === undefined) {
    rt.lamport += 1;
    lamport = rt.lamport;
    await rt.store
      .setMeta(rt.scopeKey, 'lamport', String(rt.lamport))
      .catch(() => undefined);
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
    actorProfileId: session.profileId,
    actorRole: session.role,
  };

  const existing = rt.ops.get(op.opId);
  if (existing) return existing.op;

  await rt.store.putOp(rt.scopeKey, op, false);
  rt.ops.set(op.opId, { op, synced: false });
  recompute(rt);
  void flush(rt);
  return op;
}

function matchOrigin(op: DataOp, kind: 'expense' | 'income', entityId: string): boolean {
  const payload = isRecord(op.payload) ? op.payload : {};
  if (kind === 'expense') {
    if (op.type === 'expense.create') return payload.entity?.id === entityId;
    if (op.type === 'transfer') return payload.expense?.id === entityId;
    if (op.type === 'debt.amortize' || op.type === 'goal.deposit') {
      return payload.expenseId === entityId;
    }
    return false;
  }
  if (op.type === 'income.create') return payload.entity?.id === entityId;
  if (op.type === 'transfer') return payload.income?.id === entityId;
  if (op.type === 'debt.amortize') return payload.expenseId === entityId;
  return false;
}

function findOrigin(rt: Runtime, kind: 'expense' | 'income', entityId: string): TransactionOrigin | null {
  const matches: DataOp[] = [];
  for (const entry of rt.ops.values()) {
    if (matchOrigin(entry.op, kind, entityId)) matches.push(entry.op);
  }
  if (matches.length === 0) return null;
  const op = sortOps(matches)[0];
  return {
    opId: op.opId,
    mirrorId: op.type === 'transfer' ? op.payload[kind === 'expense' ? 'income' : 'expense']?.id : undefined,
    type: op.type,
    actorProfileId: op.actorProfileId ?? null,
    clientTs: op.clientTs,
  };
}

export function getTransactionOriginSync(
  uid: string,
  kind: 'expense' | 'income',
  entityId: string
): TransactionOrigin | null {
  const rt = runtimes.get(uid);
  if (!rt) return null;
  return findOrigin(rt, kind, entityId);
}

export async function getTransactionOrigin(
  uid: string,
  kind: 'expense' | 'income',
  entityId: string
): Promise<TransactionOrigin | null> {
  const rt = getOrCreateRuntime(uid);
  if (!rt) return null;
  await rt.ready;
  return findOrigin(rt, kind, entityId);
}

export function subscribeProjection(
  uid: string,
  callback: (state: ProjectionState) => void
): () => void {
  const rt = getOrCreateRuntime(uid);
  if (!rt) {
    callback(project([]));
    return () => {};
  }
  rt.listeners.add(callback);
  callback(rt.state);
  return () => {
    rt.listeners.delete(callback);
  };
}

export function subscribeToList<T>(
  uid: string,
  path: 'expenses' | 'incomes' | 'wallets' | 'debts' | 'goals' | 'recurrents' | 'budgets',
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
  const rt = getOrCreateRuntime(uid);
  if (!rt) {
    callback({
      online: false,
      pending: 0,
      syncing: false,
      lastSyncAt: null,
      deviceId: null,
    });
    return () => {};
  }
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
  const rt = getOrCreateRuntime(uid);
  if (!rt) return project([]);
  await rt.ready;

  if (options.refreshFromRemote) {
    try {
      let changed = false;
      const paths: Array<{ path: string; actor?: string }> = [
        { path: `families/${rt.session.familyId}/configOps` },
        ...rt.session.allowedActorProfileIds.map((actor) => ({
          path: `families/${rt.session.familyId}/ops/${actor}`,
          actor,
        })),
      ];
      const toStore: DataOp[] = [];
      const toDelete: string[] = [];
      for (const { path, actor } of paths) {
        const snapshot = await get(ref(db, path));
        const raw = snapshot.val();
        if (!raw || typeof raw !== 'object') continue;
        for (const item of Object.values(raw)) {
          if (actor === undefined && (item as { type?: unknown })?.type === 'snapshot.merge') continue;
          const result = ingestRemoteOp(rt, item, actor);
          if (!result) continue;
          toStore.push(result.op);
          toDelete.push(...result.pruned);
          changed = true;
        }
      }
      if (toDelete.length > 0) {
        await rt.store.deleteOps(rt.scopeKey, [...new Set(toDelete)]).catch(() => undefined);
      }
      for (const op of toStore) {
        if (!rt.ops.has(op.opId)) continue;
        await rt.store.putOp(rt.scopeKey, op, true).catch(() => undefined);
      }
      if (changed) recompute(rt);
    } catch {
      /* offline: local cache is the best available state */
    }
  }
  return rt.state;
}

export async function resetRemoteAccount(uid: string): Promise<void> {
  const rt = getOrCreateRuntime(uid);
  if (!rt) throw new Error('Sessão não iniciada.');
  await rt.ready;
  if (rt.session.role !== 'admin') {
    throw new Error('Apenas o administrador pode apagar os dados da família.');
  }

  const resetOp = await appendOp(uid, 'system.reset', { resetAt: Date.now() });

  const removeIds: string[] = [];
  for (const opId of [...rt.ops.keys()]) {
    if (opId !== resetOp.opId) {
      rt.ops.delete(opId);
      removeIds.push(opId);
    }
  }
  await rt.store.deleteOps(rt.scopeKey, removeIds).catch((err) => console.warn(err));
  recompute(rt);
  void flush(rt);
}
