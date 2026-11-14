import { ref, onValue, set, runTransaction } from "firebase/database";
import { db } from "./firebase";

const LOCAL_CACHE_PREFIX = "financas_local";

// Standard UUID Generator (crypto-backed when available)
export function generateUUID(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function localKey(uid: string, path: string): string {
  return `${LOCAL_CACHE_PREFIX}_${uid}_${path}`;
}

// Local cache helpers. They make the "offline-first" promise real: a write is
// persisted locally even when Firebase is unreachable, then merged on reconnect.
function getLocalList<T>(uid: string, path: string): T[] {
  try {
    const raw = localStorage.getItem(localKey(uid, path));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed.filter(Boolean) as T[]) : [];
  } catch (err) {
    console.warn("Could not read local cache:", err);
    return [];
  }
}

function saveLocalList<T>(uid: string, path: string, list: T[]): void {
  try {
    localStorage.setItem(localKey(uid, path), JSON.stringify(list));
  } catch (err) {
    console.warn("Could not persist local cache (storage full or unavailable):", err);
  }
}

export function clearLocalCache(uid: string): void {
  try {
    const prefix = `${LOCAL_CACHE_PREFIX}_${uid}`;
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(prefix)) keysToRemove.push(key);
    }
    keysToRemove.forEach((key) => localStorage.removeItem(key));
  } catch (err) {
    console.warn("Could not clear local cache:", err);
  }
}

// Normalizes Firebase input which can be null, an array, or an object (e.g., if index keys are sparse)
function normalizeFirebaseList<T>(val: unknown): T[] {
  if (!val) return [];
  if (Array.isArray(val)) return val.filter(Boolean) as T[];
  return Object.values(val as Record<string, T>);
}

// Resolution of conflicts: Merges Local and Remote lists based on updatedAt (Last-Write-Wins)
function mergeLists<T extends { id: string; updatedAt?: number; isDeleted?: boolean }>(
  local: T[],
  remote: T[]
): T[] {
  const map = new Map<string, T>();

  local.forEach((item) => {
    if (item && item.id) map.set(item.id, item);
  });

  remote.forEach((remoteItem) => {
    if (!remoteItem || !remoteItem.id) return;
    const localItem = map.get(remoteItem.id);
    if (!localItem) {
      map.set(remoteItem.id, remoteItem);
    } else {
      const localTime = localItem.updatedAt || 0;
      const remoteTime = remoteItem.updatedAt || 0;
      if (remoteTime >= localTime) map.set(remoteItem.id, remoteItem);
    }
  });

  return Array.from(map.values());
}

type Syncable = {
  id: string;
  updatedAt?: number;
  isDeleted?: boolean;
  profileId?: string | null;
};

/**
 * Atomically merges the locally-known list with the current remote list.
 * Using a transaction avoids the classic "read whole list, then set whole list"
 * race where two devices overwrite each other's newest records.
 */
async function syncList<T extends Syncable>(uid: string, path: string, localList: T[]): Promise<T[]> {
  const listRef = ref(db, `users/${uid}/${path}`);
  const result = await runTransaction(listRef, (current) => {
    const remoteList = normalizeFirebaseList<T>(current);
    return mergeLists<T>(localList, remoteList);
  });

  if (!result.committed) {
    throw new Error("A sincronização foi interrompida. Os dados ficaram guardados localmente.");
  }

  return normalizeFirebaseList<T>(result.snapshot.val());
}

// Realtime listener supporting offline-first and Last-Write-Wins merging
export function subscribeToList<T extends Syncable>(
  uid: string,
  path: string,
  callback: (data: T[]) => void
) {
  const dbRef = ref(db, `users/${uid}/${path}`);

  // Initial draw from local storage for instantaneous responsiveness (Offline-first)
  const initialLocal = getLocalList<T>(uid, path);
  callback(initialLocal.filter((item) => !item.isDeleted));

  return onValue(dbRef, (snapshot) => {
    const remoteList = normalizeFirebaseList<T>(snapshot.val());
    const cachedLocal = getLocalList<T>(uid, path);
    const merged = mergeLists<T>(cachedLocal, remoteList);
    saveLocalList<T>(uid, path, merged);

    const remoteMap = new Map(remoteList.map((item) => [item.id, item]));
    const needsPush = merged.some((item) => {
      const remoteItem = remoteMap.get(item.id);
      return !remoteItem || (item.updatedAt || 0) > (remoteItem.updatedAt || 0);
    });

    if (needsPush) {
      // Fire-and-forget: the local cache already has the data, so a temporary
      // failure only delays the next synchronization attempt.
      void syncList<T>(uid, path, merged).catch((err) => {
        console.warn("Could not push merged state to database (likely offline):", err);
      });
    }

    callback(merged.filter((item) => !item.isDeleted));
  });
}

// Add entity support (Offline-first write + Live Realtime Sync)
export async function addEntity<T extends Syncable>(uid: string, path: string, entity: T) {
  const preparedEntity = {
    ...entity,
    id: entity.id || generateUUID(),
    isDeleted: false,
    updatedAt: Date.now(),
    source: "web",
  } as T;

  const currentLocal = getLocalList<T>(uid, path);
  const nextLocal = [...currentLocal.filter((item) => item.id !== preparedEntity.id), preparedEntity];
  saveLocalList<T>(uid, path, nextLocal);

  try {
    await syncList<T>(uid, path, nextLocal);
  } catch (err) {
    console.warn("Failed background database synchronization. Data remains cached offline.", err);
  }
}

// Update entity support (Offline-first edit)
export async function updateEntity<T extends Syncable>(uid: string, path: string, entity: T) {
  const preparedEntity = {
    ...entity,
    updatedAt: Date.now(),
    source: "web",
  } as T;

  const currentLocal = getLocalList<T>(uid, path);
  const index = currentLocal.findIndex((item) => item && item.id === entity.id);
  const nextLocal = [...currentLocal];
  if (index !== -1) nextLocal[index] = preparedEntity;
  else nextLocal.push(preparedEntity);
  saveLocalList<T>(uid, path, nextLocal);

  try {
    await syncList<T>(uid, path, nextLocal);
  } catch (err) {
    console.warn("Failed background database update. Data remains cached offline.", err);
  }
}

// Strict Soft Delete operation (Never Hard Delete)
export async function deleteEntity<T extends Syncable>(uid: string, path: string, id: string) {
  const currentLocal = getLocalList<T>(uid, path);
  const index = currentLocal.findIndex((item) => item && item.id === id);
  const nextLocal = [...currentLocal];

  if (index !== -1) {
    nextLocal[index] = {
      ...nextLocal[index],
      isDeleted: true,
      updatedAt: Date.now(),
      source: "web",
    } as T;
  } else {
    nextLocal.push({
      id,
      isDeleted: true,
      updatedAt: Date.now(),
      source: "web",
    } as unknown as T);
  }
  saveLocalList<T>(uid, path, nextLocal);

  try {
    await syncList<T>(uid, path, nextLocal);
  } catch (err) {
    console.warn("Failed background database soft deletion. Soft delete remains cached offline.", err);
  }
}

// remote_commands in users/{uid}/remote_commands for text ingestion processing
export async function sendRemoteCommand(uid: string, command: string) {
  const randomKey = generateUUID();
  const commandRef = ref(db, `users/${uid}/remote_commands/${randomKey}`);
  await set(commandRef, command);
}

// Reset Database completely for a user
export async function resetDatabase(uid: string) {
  try {
    const userRef = ref(db, `users/${uid}`);
    await set(userRef, null);
    clearLocalCache(uid);
    try {
      localStorage.removeItem("activeProfileId");
    } catch {
      // localStorage may be unavailable; not fatal.
    }
  } catch (err) {
    console.error("Erro ao resetar o banco de dados remoto:", err);
    throw err;
  }
}
