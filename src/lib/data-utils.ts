// Pure data helpers shared by the Firebase API layer and the test suite.

export function normalizeFirebaseList<T>(value: unknown): T[] {
  if (!value) return [];
  if (Array.isArray(value)) return value.filter(Boolean) as T[];
  return Object.values(value as Record<string, T>);
}

type Mergeable = {
  id: string;
  updatedAt?: number;
  isDeleted?: boolean;
};

/**
 * Merges local and remote lists using last-write-wins based on `updatedAt`.
 * Remote wins ties, matching the behaviour used by the Firebase sync layer.
 */
export function mergeLists<T extends Mergeable>(local: T[], remote: T[]): T[] {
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

/**
 * Filters collections by the legacy `profileId` field. `null` selects records
 * without a titular ("Geral"). Malformed entries are ignored.
 */
export function filterCollectionsByProfileId(
  collections: Record<string, unknown[] | undefined>,
  profileId: string | null
): Record<string, unknown[]> {
  const filtered: Record<string, unknown[]> = {};

  for (const [path, items] of Object.entries(collections)) {
    filtered[path] = (items ?? []).filter((item) => {
      if (!item || typeof item !== "object") return false;
      const value = (item as { profileId?: unknown }).profileId;
      return (value ?? null) === profileId;
    });
  }

  return filtered;
}

// Use the same rows for the list and its total. Count categories before applying
// the category filter so switching categories preserves the profile selection.
export function summarizeTransactions<T extends { category: string; amount: number; profileId: string | null }>(
  transactions: T[], profile: string, category: string | null,
) {
  const counts = new Map<string, number>();
  const rows: T[] = [];
  let cents = 0;
  for (const item of transactions) {
    if (profile !== 'all' && (profile === '__none__' ? !!item.profileId : item.profileId !== profile)) continue;
    counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
    if (category !== null && item.category !== category) continue;
    rows.push(item);
    cents += Math.round(item.amount * 100);
  }
  return { rows, counts, total: cents / 100 };
}
