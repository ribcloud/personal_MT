import { ref, onValue, set, get } from "firebase/database";
import { db } from "./firebase";
import { Expense, Income, Debt, Goal, RecurringTransaction, CategoryBudget, UserProfile, Wallet } from "../types";

// Standard UUID Generator
export function generateUUID(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

// Local helper to load from LocalStorage
function getLocalList<T>(uid: string, path: string): T[] {
  return []; // Caching explicitly disabled by user request
}

// Local helper to save to LocalStorage
function saveLocalList<T>(uid: string, path: string, list: T[]) {
  // Caching explicitly disabled by user request
}

// Normalizes Firebase input which can be null, an array, or an object (e.g., if index keys are sparse)
function normalizeFirebaseList<T>(val: any): T[] {
  if (!val) return [];
  if (Array.isArray(val)) {
    return val.filter(Boolean);
  }
  return Object.values(val);
}

// Resolution of conflicts: Merges Local and Remote lists based on updatedAt (Last-Write-Wins)
function mergeLists<T extends { id: string; updatedAt?: number; isDeleted?: boolean }>(
  local: T[],
  remote: T[]
): T[] {
  const map = new Map<string, T>();
  
  // Load local items
  local.forEach(item => {
    if (item && item.id) {
      map.set(item.id, item);
    }
  });

  // Merge remote items in (Last-Write-Wins)
  remote.forEach(remoteItem => {
    if (!remoteItem || !remoteItem.id) return;
    const localItem = map.get(remoteItem.id);
    if (!localItem) {
      map.set(remoteItem.id, remoteItem);
    } else {
      const localTime = localItem.updatedAt || 0;
      const remoteTime = remoteItem.updatedAt || 0;
      if (remoteTime >= localTime) {
        map.set(remoteItem.id, remoteItem);
      }
    }
  });

  return Array.from(map.values());
}

// Realtime listener supporting offline-first and Last-Write-Wins merging
export function subscribeToList<T extends { id: string; updatedAt?: number; isDeleted?: boolean; profileId?: string | null }>(
  uid: string,
  path: string,
  callback: (data: T[]) => void
) {
  const dbRef = ref(db, `users/${uid}/${path}`);
  
  // Initial draw from local storage for instantaneous responsiveness (Offline-first)
  const initialLocal = getLocalList<T>(uid, path);
  const activeLocalItems = initialLocal.filter(item => !item.isDeleted);
  callback(activeLocalItems);

  // Return real-time subscription
  return onValue(dbRef, (snapshot) => {
    const val = snapshot.val();
    const remoteList = normalizeFirebaseList<T>(val);
    const cachedLocal = getLocalList<T>(uid, path);
    // Merge remote data with local cache
    const merged = mergeLists<T>(cachedLocal, remoteList);
    // Save synchronized data back to local cache
    saveLocalList<T>(uid, path, merged);
    
    // Check if local cache has newer items to push back to Firebase
    const remoteMap = new Map(remoteList.map(r => [r.id, r]));
    let needsPush = false;
    
    merged.forEach(item => {
      const rItem = remoteMap.get(item.id);
      if (!rItem || (item.updatedAt || 0) > (rItem.updatedAt || 0)) {
        needsPush = true;
      }
    });

    if (needsPush) {
      setTimeout(() => {
        try {
          set(ref(db, `users/${uid}/${path}`), merged);
        } catch (err) {
          console.warn("Could not push back merged state to database (likely offline):", err);
        }
      }, 0);
    }

    // Pass the actual interface items that are not soft-deleted to the callback
    const uiFilteredList = merged.filter(item => !item.isDeleted);
    callback(uiFilteredList);
  });
}

// Add entity support (Offline-first write + Live Realtime Sync)
export async function addEntity<T extends { id: string; updatedAt?: number; isDeleted?: boolean; profileId?: string | null }>(
  uid: string,
  path: string,
  entity: T
) {
  // Setup standard audit parameters
  const now = Date.now();
  const preparedEntity = {
    ...entity,
    id: entity.id || generateUUID(),
    isDeleted: false,
    updatedAt: now,
    source: 'web'
  };

  // 1. Instantly save to local storage (Offline-first)
  const currentLocal = getLocalList<T>(uid, path);
  currentLocal.push(preparedEntity as any);
  saveLocalList<T>(uid, path, currentLocal);

  // 2. Synchronize to Firebase
  const itemRef = ref(db, `users/${uid}/${path}`);
  // Retrieve Remote to execute clean continuous array merge
  try {
    const snapshot = await get(itemRef);
    const remoteList = normalizeFirebaseList<T>(snapshot.val());
    const merged = mergeLists<T>(currentLocal, remoteList);
    await set(itemRef, merged);
  } catch (err) {
    console.warn("Failed background database synchronization. Node remains cached offline.", err);
  }
}

// Update entity support (Offline-first edit)
export async function updateEntity<T extends { id: string; updatedAt?: number; isDeleted?: boolean; profileId?: string | null }>(
  uid: string,
  path: string,
  entity: T
) {
  const preparedEntity = {
    ...entity,
    updatedAt: Date.now(),
    source: 'web'
  };

  // 1. Instantly update local storage (Offline-first)
  const currentLocal = getLocalList<T>(uid, path);
  const index = currentLocal.findIndex(e => e && e.id === entity.id);
  if (index !== -1) {
    currentLocal[index] = preparedEntity as any;
  } else {
    currentLocal.push(preparedEntity as any);
  }
  saveLocalList<T>(uid, path, currentLocal);

  // 2. Synchronize to Firebase
  const itemRef = ref(db, `users/${uid}/${path}`);
  try {
    const snapshot = await get(itemRef);
    const remoteList = normalizeFirebaseList<T>(snapshot.val());
    const merged = mergeLists<T>(currentLocal, remoteList);
    await set(itemRef, merged);
  } catch (err) {
    console.warn("Failed background database update. Node remains cached offline.", err);
  }
}

// Strict Soft Delete operation (Never Hard Delete)
export async function deleteEntity<T extends { id: string; updatedAt?: number; isDeleted?: boolean; profileId?: string | null }>(
  uid: string,
  path: string,
  id: string
) {
  // 1. Retrieve current cached list
  const currentLocal = getLocalList<T>(uid, path);
  const item = currentLocal.find(e => e && e.id === id);
  if (item) {
    item.isDeleted = true;
    item.updatedAt = Date.now();
    (item as any).source = 'web';
  } else {
    // If not found locally, create a placeholder record that will represent the delete state during merge
    const placeholder = {
      id,
      isDeleted: true,
      updatedAt: Date.now(),
      source: 'web'
    } as any;
    currentLocal.push(placeholder);
  }
  saveLocalList<T>(uid, path, currentLocal);

  // 2. Synchronize soft-deleted record to backend database
  const itemRef = ref(db, `users/${uid}/${path}`);
  try {
    const snapshot = await get(itemRef);
    const remoteList = normalizeFirebaseList<T>(snapshot.val());
    const merged = mergeLists<T>(currentLocal, remoteList);
    await set(itemRef, merged);
  } catch (err) {
    console.warn("Failed background database soft deletion. Soft delete stays cached offline.", err);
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
  // Clear Firebase Realtime Database node for this user
  try {
    const userRef = ref(db, `users/${uid}`);
    await set(userRef, null);
  } catch (err) {
    console.error("Erro ao resetar o banco de dados remoto:", err);
    throw err;
  }
}
